# classifier-dev (Python)

The official [classifier.dev](https://classifier.dev) client for zero-shot text, image,
audio and video classification. Fast text works without an API key.
The SDK uses the standard library.

    pip install "classifier-dev @ git+https://github.com/mrmps/classifier-dev.git@python-v0.4.0#subdirectory=sdk/python"

Requires Git. Installs the tagged Python release from GitHub; the SDK has no
runtime dependencies.

## Classify text

`classifier-auto` chooses a route from the input. Only Fast text is free
without a key. Use a funded workspace key for traces, long inputs, media
and optional Smart review.

```python
from classifier_dev import Client

response = Client().classify(input="The app crashes on startup", labels=["bug", "praise"])
print(response.results[0].label)
```

## Classify an agent trace

Pass messages in chronological order to get one answer per question for
the whole session. Ask up to ten questions. Sharing is off for traces.

```python
import os
from classifier_dev import Client

client = Client(api_key=os.environ["CLASSIFY_API_KEY"])
messages = [
    {"role": "user", "content": "Run the tests."},
    {"role": "assistant", "content": "All 18 tests passed."},
]
result = client.trace(messages, {
    "outcome": {
        "type": "choice", "instructions": "Did the agent finish the task?",
        "criteria": {"done": None, "partial": None, "failed": None},
    },
})
answer = result["answers"]["outcome"]
print(answer["choice"], answer["evidence"])
```

## Media and routing

`client.models()` lists supported inputs, access and pricing.
The `classifier` dictionary reports `requested`, `resolved`, `version`,
`provider_model`, `cost_usd` and `latency_ms`.

```python
import os
from classifier_dev import Client

client = Client(api_key=os.environ["CLASSIFY_API_KEY"])
with open("recording.mp4", "rb") as clip:
    response = client.classify(
        input=clip,
        labels=["demo", "bug report", "other"],
    )
print(response.results[0].label, response.classifier["provider_model"])
```

Open files in binary mode. A plain filename string is treated as text.
Single-file requests also accept a base64 data URL. To pin a provider, set
`provider_model` on `client.classify` or `client.classify_directory`. Use
`d1.3` for eligible images and audio, `gemini-decision-2` for media including
video and PDFs, or `jev-1.13.0` for Fast text.

On explicit `classifier-long` calls, read source excerpts in
`response.results[0].evidence`.

## Classify a folder

Set `CLASSIFY_API_KEY` or `CLASSIFIER_API_KEY`, or call the same method on
`Client(api_key=...)`. Each supported file is uploaded in a separate billable
media request. File paths stay local.

```python
from classifier_dev import classify_directory

for row in classify_directory(
    "./inbox", ["refund", "bug", "praise", "other"],
    instructions="What does this customer need?", concurrency=4,
):
    if row.error:
        print(row.path, row.error.code, str(row.error))
        continue
    print(row.path, row.label, row.confidence, row.usage)
```

Results arrive in completion order with relative POSIX paths. Use 2–255 distinct
labels, 1–32 concurrent workers (default 4), and `recursive=False` to limit the
scan to the top directory. Dotfiles, dot directories, symlinks and unsupported
extensions are skipped. A failed file returns an error so the rest can finish.

On POSIX systems the scanner opens files relative to pinned directory handles.
On Windows, it checks directory links and file identity around each open, but
these checks are not atomic. Only scan trusted directories on Windows.
Conversion uses a private temporary copy, so allow disk space for each
concurrent input and its converted output.

PDF, JPEG, PNG, WebP, GIF, WAV, MP3, M4A, AAC, OGG, Opus, FLAC, MP4 and WebM
files up to 665,000 bytes are sent unchanged. Install `ffmpeg` and `ffprobe` on
your PATH for larger inputs or BMP, AIFF, MOV, MKV and AVI. When `row.converted`
is true, the SDK made a temporary JPEG, mono AAC or 4 fps MP4 with optional
mono audio. Conversion reduces detail and preserves the clip duration.
Split clips that cannot fit into shorter files. Originals are never modified.

## Classify text

```python
from classifier_dev import classify

for r in classify(["the checkout button does nothing", "love the new dark mode"], ["bug", "praise", "feature"]):
    print(r.label, r.confidence)      # bug 0.99 / praise 0.97
```

For Smart, pass a paid workspace API key to `Client(api_key=...)` and call
`client.classify(..., tier="smart", instructions="...")`.
For multi-label output, use `multi=True` or set `max_labels`. An unavailable
API score remains `None`. HTTP, transport and malformed-response failures raise
`ClassifierError`: the API's message and stable `.code`
with `.status`, `.retry_after` on 429, and `code == "network"` or `"timeout"` (status 0)
when no answer came at all. Up to 1,000 texts per call. Docs: https://classifier.dev/developers

The install also puts a tiny `classify-py labels < lines` on the path, one
`label<TAB>confidence<TAB>text` line per input; the full CLI is `npm i -g classifier-dev`.
