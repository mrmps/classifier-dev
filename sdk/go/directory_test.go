package classifier

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// A paid, opt-in check against the public example files. Run from a source checkout.
func TestDirectoryLive(t *testing.T) {
	key := os.Getenv("CLASSIFY_LIVE_TEST_KEY")
	if key == "" {
		t.Skip("set CLASSIFY_LIVE_TEST_KEY to make three paid requests")
	}
	root := t.TempDir()
	for _, path := range []string{"photos/237.webp", "voicemails/vm-0412.m4a", "recordings/export-fails.mp4"} {
		data, err := os.ReadFile(filepath.Join("../../public/site/assets/ex", path))
		if err != nil {
			t.Fatal(err)
		}
		dest := filepath.Join(root, path)
		if err = os.MkdirAll(filepath.Dir(dest), 0700); err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(dest, data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	for _, name := range []string{"empty.png", ".hidden.jpg", "ignore.txt"} {
		if err := os.WriteFile(filepath.Join(root, name), nil, 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink(root, filepath.Join(root, "loop")); err != nil {
		t.Fatal(err)
	}
	c := &Client{APIKey: key}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	rows, err := c.ClassifyDirectory(ctx, root, DirectoryRequest{Labels: []string{"dog", "refund", "export failure", "other"}, Concurrency: 2})
	if err != nil {
		t.Fatal(err)
	}
	report, err := json.Marshal(rows)
	if err != nil {
		t.Fatal(err)
	}
	t.Log(string(report))
	want := map[string]string{"photos/237.webp": "dog", "voicemails/vm-0412.m4a": "refund", "recordings/export-fails.mp4": "export failure"}
	if len(rows) != 4 || rows[0].Path != "empty.png" || rows[0].Error == "" {
		t.Fatal("bad discovery or missing per-file failure")
	}
	for _, r := range rows[1:] {
		if r.Error != "" || r.Label == "" || r.Label != want[r.Path] || r.Confidence == nil || r.Usage == nil || r.Usage.InputTokens <= 0 {
			t.Fatalf("invalid result: %+v", r)
		}
		delete(want, r.Path)
	}
}
