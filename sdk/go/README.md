# classifier.dev Go client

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
