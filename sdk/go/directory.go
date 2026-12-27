package classifier

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// DirectoryRequest specifies one choice question for all supported media files.
type DirectoryRequest struct {
	Labels       []string
	Instructions string
	Concurrency  int // 1–32, defaults to 4
}

// MediaUsage reports token counts for one media request.
type MediaUsage struct {
	InputTokens  int `json:"input_tokens"`
	OutputTokens int `json:"output_tokens"`
}

// FileResult includes the slash-separated path relative to the input directory.
// Check Error before using Label. Converted indicates a local FFmpeg conversion.
type FileResult struct {
	Path       string      `json:"path"`
	Label      string      `json:"label,omitempty"`
	Confidence *float64    `json:"confidence,omitempty"`
	Usage      *MediaUsage `json:"usage,omitempty"`
	Converted  bool        `json:"converted"`
	Error      string      `json:"error,omitempty"`
}

// ClassifyDirectory recursively classifies nonhidden regular media files in
// lexical walk order. It skips symlinks. Configuration, traversal and cancellation
// errors abort the run. Cancellation returns rows for files already dispatched.
// An individual file failure is recorded in FileResult.Error.
func (c *Client) ClassifyDirectory(ctx context.Context, root string, req DirectoryRequest) ([]FileResult, error) {
	if root == "" {
		return nil, errors.New("classifier.dev: a directory path is required")
	}
	if strings.TrimSpace(c.APIKey) == "" {
		return nil, errors.New("classifier.dev: media requires a workspace API key")
	}
	if req.Concurrency == 0 {
		req.Concurrency = 4
	}
	if req.Concurrency < 1 || req.Concurrency > 32 {
		return nil, errors.New("classifier.dev: concurrency must be 1 to 32")
	}
	if len(req.Labels) < 2 || len(req.Labels) > 255 {
		return nil, errors.New("classifier.dev: media requires 2 to 255 labels")
	}
	criteria := map[string]string{}
	for _, s := range req.Labels {
		if strings.TrimSpace(s) == "" || criteria[s] != "" {
			return nil, errors.New("classifier.dev: labels must be distinct and nonempty")
		}
		criteria[s] = s
	}
	if strings.TrimSpace(req.Instructions) == "" {
		req.Instructions = "Which label best describes this file?"
	}
	root, err := filepath.Abs(root)
	if err != nil {
		return nil, err
	}
	rows := []FileResult{}
	err = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if path == root {
			if !d.IsDir() {
				return errors.New("classifier.dev: expected a directory, not a file or symlink")
			}
			return nil
		}
		if strings.HasPrefix(d.Name(), ".") {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if !d.Type().IsRegular() || mediaTypes[strings.ToLower(filepath.Ext(path))] == "" {
			return nil
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		rows = append(rows, FileResult{Path: filepath.ToSlash(rel)})
		return nil
	})
	if err != nil {
		return nil, err
	}

	var wg sync.WaitGroup
	jobs := make(chan *FileResult)
	for range min(req.Concurrency, len(rows)) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for row := range jobs {
				if err := c.classifyFile(ctx, filepath.Join(root, row.Path), req.Instructions, criteria, row); err != nil {
					row.Error = err.Error()
				}
			}
		}()
	}
dispatch:
	for i := range rows {
		select {
		case <-ctx.Done():
			rows = rows[:i]
			break dispatch
		case jobs <- &rows[i]:
		}
	}
	close(jobs)
	wg.Wait()
	return rows, ctx.Err()
}

const maxFileBytes = 665_000 // Leaves room for the data URL prefix and JSON envelope.
const mediaModel = "gemini-decision-2"

var mediaTypes = map[string]string{
	".jpg":  "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".png":  "image/png",
	".gif":  "image/gif",
	".bmp":  "image/bmp",
	".wav":  "audio/wav",
	".mp3":  "audio/mpeg",
	".m4a":  "audio/mp4",
	".aac":  "audio/aac",
	".ogg":  "audio/ogg",
	".opus": "audio/opus",
	".flac": "audio/flac",
	".aif":  "audio/aiff",
	".aiff": "audio/aiff",
	".mp4":  "video/mp4",
	".webm": "video/webm",
	".mov":  "video/quicktime",
	".mkv":  "video/x-matroska",
	".avi":  "video/x-msvideo",
}

func (c *Client) classifyFile(ctx context.Context, path, instructions string, criteria map[string]string, row *FileResult) error {
	info, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() || info.Size() == 0 {
		return errors.New("expected a nonempty regular file")
	}
	ext := strings.ToLower(filepath.Ext(path))
	needsConversion := false
	switch ext {
	case ".mov", ".mkv", ".avi", ".aif", ".aiff", ".bmp":
		needsConversion = true
	}
	mime := mediaTypes[ext]
	if info.Size() > maxFileBytes || needsConversion {
		dir, err := os.MkdirTemp("", "classifier-media-")
		if err != nil {
			return err
		}
		defer os.RemoveAll(dir)
		path, err = convertMedia(ctx, dir, path, mime)
		if err != nil {
			return err
		}
		mime = mediaTypes[filepath.Ext(path)]
		row.Converted = true
	}
	file, err := os.Open(path)
	if err != nil {
		return err
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxFileBytes+1))
	if err != nil {
		return err
	}
	if len(data) == 0 || len(data) > maxFileBytes {
		return errors.New("media could not fit in one request; resize or split the file")
	}
	field := "media"
	if strings.HasPrefix(mime, "image/") {
		field = "images"
	}
	question := map[string]any{"type": "choice", "instructions": instructions, "criteria": criteria}
	body := map[string]any{
		"model":     mediaModel,
		"state":     "",
		"questions": map[string]any{"label": question},
		field:       []string{"data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(data)},
	}
	ctx, cancel := context.WithTimeout(ctx, time.Minute)
	defer cancel()
	raw, err := c.post(ctx, "/v1/systemone", body)
	if err != nil {
		return err
	}
	var result struct {
		Model   string `json:"model"`
		Answers struct {
			Label struct {
				Type       string   `json:"type"`
				Choice     string   `json:"choice"`
				Confidence *float64 `json:"confidence"`
			} `json:"label"`
		} `json:"answers"`
		Usage *MediaUsage `json:"usage"`
	}
	if err := json.Unmarshal(raw, &result); err != nil {
		return fmt.Errorf("classifier.dev: bad media response: %w", err)
	}
	a := result.Answers.Label
	if result.Model != mediaModel || a.Type != "choice" || criteria[a.Choice] == "" ||
		a.Confidence == nil || *a.Confidence < 0 || *a.Confidence > 1 ||
		result.Usage == nil || result.Usage.InputTokens <= 0 || result.Usage.OutputTokens != 0 {
		return errors.New("classifier.dev: invalid media response")
	}
	row.Label, row.Confidence, row.Usage = a.Choice, a.Confidence, result.Usage
	return nil
}
