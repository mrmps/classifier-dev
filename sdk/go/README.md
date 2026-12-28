# classifier.dev Go client

Requires Go 1.24 or newer.

    go get github.com/mrmps/classifier-dev/sdk/go

```go
import classifier "github.com/mrmps/classifier-dev/sdk/go"

results, err := classifier.Classify(ctx,
    []string{"the checkout button does nothing", "love the new dark mode"},
    []string{"bug", "praise", "feature"})
// results[0].Label == "bug"; *results[0].Confidence is a calibrated 0-1
```

Fast works without an API key and accepts up to 1,000 texts per call. For
Smart, set `Client.APIKey` to a paid workspace API key.

```go
import "os"

c := &classifier.Client{APIKey: os.Getenv("CLASSIFY_API_KEY")}
res, err := c.Classify(ctx, classifier.Request{
    Inputs:       texts,
    Labels:       []string{"databases", "ml", "frontend"},
    Tier:         "smart",
    Instructions: "judge the main topic only",
})
// res.Results[i].Label, res.Usage.Escalated
```

`Multi` returns every label that applies and a score per label. `MaxLabels`
implies multi-label output and rejects negative values. Malformed
successful response shapes return errors. HTTP errors are `*classifier.Error` with the API's message, a stable `Code`, the HTTP
`Status` and, on 429, `RetryAfter`. A request that never got an answer returns the
`net/http` error as is. Docs: https://classifier.dev/developers

## Classify a directory of images, audio and video

Use a funded workspace key. The SDK sends one paid Decision 2 request per
prepared file. It uploads the media and your question, without the file path.
Original files stay in place. Conversion uses a temporary local copy of each
source, deleted after processing. Allow disk space for one copy per worker.

```go
client := &classifier.Client{APIKey: os.Getenv("CLASSIFY_API_KEY")}
rows, err := client.ClassifyDirectory(ctx, "./media", classifier.DirectoryRequest{
    Labels:       []string{"wolf", "bird", "bison", "bear", "other"},
    Instructions: "Which animal is visible or audible?",
    Concurrency:  4,
})
for _, row := range rows {
    if row.Error != "" {
        log.Printf("%s failed to classify: %s", row.Path, row.Error)
        continue
    }
    fmt.Printf("%s %s %.2f (%d input tokens)\n",
        row.Path, row.Label, *row.Confidence, row.Usage.InputTokens)
}
if err != nil {
    log.Fatal(err)
}
```

Only `Labels` is required in the request. Supply 2–255 distinct choices.
The default question is “Which label best describes this file?” and the default
concurrency is 4 (range 1–32). The SDK walks subdirectories in lexical order,
skipping dot files, dot directories, symlinks and unknown extensions. Results
use slash-separated relative paths. File errors leave other files running.
Configuration and traversal errors stop the batch before any uploads.
Cancellation returns the rows already dispatched along with the context error.

PDF, JPG, JPEG, PNG, WebP, GIF, WAV, MP3, M4A, AAC, OGG, Opus, FLAC, MP4 and WebM
files up to 665,000 bytes go directly to the API. Install FFmpeg and ffprobe
on your PATH for larger files and for BMP, AIF, AIFF, MOV, MKV and AVI.
Local conversion uses JPEG up to 1280 pixels, mono AAC, or H.264 at 4 fps up to
640 pixels wide. Check `row.Converted` to identify these inputs. Clips that
cannot fit at full duration return an error so you can split them yourself.

From a repository checkout, set `CLASSIFY_LIVE_TEST_KEY` and run
`go test -v -count=1 -run TestDirectoryLive` in `sdk/go` to make three paid
requests against public sample files and print the result JSON.
