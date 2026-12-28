package classifier

import (
	"context"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// Never allow a playlist or a network input masquerading as a media file.
var inputFlags = []string{"-v", "error", "-protocol_whitelist", "file", "-format_whitelist",
	"mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mp3,wav,aac,aiff,flac,ogg,png_pipe,jpeg_pipe,bmp_pipe,webp_pipe,gif,apng"}

func duration(ctx context.Context, path string) (float64, error) {
	args := append(inputFlags, "-show_entries", "format=duration", "-of", "csv=p=0", path)
	raw, err := exec.CommandContext(ctx, "ffprobe", args...).Output()
	if err != nil {
		return 0, fmt.Errorf("probe media duration: %w", err)
	}
	seconds, err := strconv.ParseFloat(strings.TrimSpace(string(raw)), 64)
	if err != nil || math.IsNaN(seconds) || math.IsInf(seconds, 0) || seconds <= 0 {
		return 0, errors.New("cannot determine media duration")
	}
	return seconds, nil
}

type stagingReader struct {
	ctx    context.Context
	source io.Reader
}

func (r stagingReader) Read(p []byte) (int, error) {
	if err := r.ctx.Err(); err != nil {
		return 0, err
	}
	return r.source.Read(p)
}

func convertMedia(ctx context.Context, dir string, source *os.File, size int64, ext, mime string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	if err := ctx.Err(); err != nil {
		return "", err
	}
	// FFmpeg and ffprobe reopen filenames. Give both the same private snapshot
	// of the verified handle so a later rename cannot redirect either read.
	path := filepath.Join(dir, "input"+ext)
	snapshot, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return "", err
	}
	n, err := io.Copy(snapshot, stagingReader{ctx, io.LimitReader(source, size+1)})
	closeErr := snapshot.Close()
	if err != nil {
		return "", err
	}
	if closeErr != nil {
		return "", closeErr
	}
	if n != size {
		return "", errors.New("file size changed during conversion")
	}
	args := append([]string{"-nostdin", "-xerror"}, inputFlags...)
	switch mime {
	case "image/gif":
		args = append(args, "-f", "gif")
	case "image/jpeg", "image/bmp", "image/webp":
		args = append(args, "-f", strings.TrimPrefix(mime, "image/")+"_pipe")
	}
	args = append(args, "-i", path, "-threads", "1", "-map_metadata", "-1")
	target := filepath.Join(dir, "%d.jpg")
	seconds := 0.0
	if strings.HasPrefix(mime, "image/") {
		// A second decoded frame identifies animation; never send only its first frame.
		args = append(args, "-frames:v", "2", "-fps_mode", "passthrough", "-vf", "scale=w='min(iw,1280)':h='min(ih,1280)':force_original_aspect_ratio=decrease", "-q:v", "4")
	} else {
		var err error
		seconds, err = duration(ctx, path)
		if err != nil {
			return "", err
		}
		kbps := int(4600 / seconds)
		audio := strings.HasPrefix(mime, "audio/")
		if kbps < 24 || (!audio && kbps < 112) {
			return "", errors.New("too long for one request; split this file into shorter clips")
		}
		if audio {
			target = filepath.Join(dir, "clip.mp3")
			args = append(args, "-map", "0:a:0", "-ac", "1", "-c:a", "libmp3lame", "-b:a", fmt.Sprintf("%dk", min(96, kbps)))
		} else {
			target = filepath.Join(dir, "clip.mp4")
			args = append(args, "-map", "0:v:0", "-map", "0:a:0?", "-vf", "fps=4,scale='trunc(min(iw,640)/2)*2':-2",
				"-pix_fmt", "yuv420p", "-c:v", "libx264", "-b:v", fmt.Sprintf("%dk", min(1200, kbps-32)), "-ac", "1", "-c:a", "aac", "-b:a", "32k")
		}
	}
	if err := exec.CommandContext(ctx, "ffmpeg", append(args, target)...).Run(); err != nil {
		return "", fmt.Errorf("convert media: %w", err)
	}
	if seconds == 0 {
		if _, err := os.Stat(filepath.Join(dir, "2.jpg")); !os.IsNotExist(err) {
			return "", errors.New("animated image exceeds the size limit")
		}
		return filepath.Join(dir, "1.jpg"), nil
	}
	actual, err := duration(ctx, target)
	if err != nil {
		return "", err
	}
	if actual < seconds-.5 {
		return "", errors.New("converted clip is incomplete")
	}
	return target, nil
}
