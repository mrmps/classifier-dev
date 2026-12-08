# classifier-dev (Python)

The official [classifier.dev](https://classifier.dev) client for zero-shot text
classification with calibrated confidence. Fast works without an API key.
The SDK uses the standard library.

    pip install "classifier-dev @ git+https://github.com/mrmps/classifier-dev.git@python-v0.1.0#subdirectory=sdk/python"

Requires Git. Installs the tagged Python release from GitHub; the SDK has no
runtime dependencies.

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
