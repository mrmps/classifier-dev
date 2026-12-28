# classify

The [classifier.dev](https://classifier.dev) CLI. Sort text, agent traces, images, audio and video into
your own labels from the shell or Node.js. Text classification with Fast works without an API key and accepts up to 1,000 lines per
request. Single-label answers include calibrated confidence when available.
Multi-label answers carry a score per label.

    npm i -g classifier-dev        # installs `classify`
    npx classifier-dev --help      # or run it without installing

## Use

    classify spam,"not spam" "Win a free iPhone now"
    spam

    classify bug,feature,praise < feedback.txt
    bug       0.99    the checkout button does nothing
    praise    0.97    love the new dark mode
    feature   0.61    would be nice to export as CSV

One line per input, in input order: `label`, `confidence`, `text`, tab-separated
(`--id` adds the id between confidence and text). `--json` gives NDJSON with
everything the API returns; `--quiet` gives labels only; `--count` gives a
histogram.

## Choose the input

`classifier-auto` handles routing. Only ordinary Fast text is free without
a key. For media, traces, long documents and optional Smart review, set
`CLASSIFY_API_KEY` to a funded workspace key.

    classify billing,technical "I was charged twice"
    classify dog,cat --file photo.jpg
    classify renewal,cancellation --document contract.txt

In Node.js, pass text or an inline media data URL.

```js
import { classify } from "classifier-dev";

const { results } = await classify("I was charged twice", ["billing", "technical"]);
console.log(results[0].label);
```

## Classify one agent trace

Supply an ordered array of messages or one JSON message per line. The CLI
makes one decision for the whole session. Use `--trace -` for stdin.
Choose 2 to 32 labels. Add `--json` for confidence and supporting evidence.

    classify done,partial,failed --trace run.jsonl -i "Did the agent finish the task?" --json

In Node.js, ask up to ten named questions in one call. Trace requests
disable training data sharing.

```js
import { trace } from "classifier-dev";

const messages = [
  { role: "user", content: "Run the tests." },
  { role: "assistant", content: "All 18 tests passed." },
];
const { answers } = await trace(messages, {
  outcome: {
    type: "choice", instructions: "Did the agent finish the task?",
    criteria: { done: null, partial: null, failed: null },
  },
});
console.log(answers.outcome.choice, answers.outcome.evidence);
```

## Routing details

Run `classify models --json` or call `listModels()` to inspect supported
inputs and pricing. Leave `--model` and `--provider-model` unset for automatic
routing. Use `--smart` to request additional review of uncertain text.

`classify(input, labels, options)` accepts a text string or a supported
inline media data URL. It returns the API response. The `classifier` field
reports the requested and resolved models, version, provider, cost and
latency. CLI JSON includes it for single decisions. Use `classifyFile`
for local media or `--document` for streaming large text files.

## Classify a directory

Set `CLASSIFY_API_KEY` to your funded workspace key. Give the classifier between
2 and 255 labels and, optionally, a question.

    classify wolf,bear,bison,bird,other --dir recordings -i "Which animal can you see or hear?" --json > labels.jsonl
    classify speech,music,silence --file interview.mp4 --segment-seconds 15 --json

The CLI recursively uploads one supported file per request, with four requests
in flight by default. It skips hidden entries, symlinks and unrelated extensions.
Files on disk are unchanged. Each JSON line has a relative `path`, `label`,
`confidence`, `scores`, token `usage`, `cost_usd` (null if unavailable) and
`converted`. File, directory and clip errors produce a row with `path` and `error`.
The CLI continues in directory order and exits 1 if any item failed.
Authentication, billing and daily quota errors stop new uploads.
The client retries transport failures up to twice with the same idempotency
key. If the service already admitted the upload, a duplicate request error
can occur instead of a second charge.

- PDF, JPEG, PNG, WebP, GIF, WAV, MP3, M4A, AAC, OGG, Opus, FLAC, MP4 and WebM
  up to 665,000 bytes upload as-is, including any embedded metadata.
- Install FFmpeg with ffprobe for BMP, MOV, MKV, AVI, AIF/AIFF, larger files
  and segmentation. Allow temporary disk space for a private copy of each
  input being converted. Conversion is lossy. Images become JPEG, audio becomes
  mono AAC, and video becomes MP4 at 4 fps with the first audio track if
  present. Oversized GIF and WebP require manual conversion.
- `--segment-seconds 15` splits audio and video into consecutive 15-second
  requests, including the final partial clip. Each decision includes
  `start_seconds` and `end_seconds`. Images still produce one result. Each
  clip is billed separately. Files that cannot fit return errors.

### Node.js

Install with `npm install classifier-dev`. Node.js 18+ and ESM required.

```js
import { classifyDirectory } from "classifier-dev";

const labels = ["speech", "music", "silence"];
for await (const row of classifyDirectory("recordings", labels, { segmentSeconds: 15 })) {
  if ("error" in row) console.error(row.path, row.error);
  else console.log(row.path, row.start_seconds, row.label, row.confidence);
}
```

`await classifyFile(path, labels, options)` returns a single decision or throws.
`classifySegments(path, labels, { segmentSeconds: 15 })` streams clips of one
file. All three accept `model`, `providerModel`,
`apiKey`, `endpoint`, `instructions` and `timeoutMs`.
Use `concurrency` to tune directory or clip processing.

## Training-data sharing

Synchronous text requests are retained for training and operator review by default,
with doubled classification quotas. Use `--no-share-data` on every invocation
to opt out and use standard quotas:

    classify spam,"not spam" --no-share-data "A private example"

`--share-data` explicitly enables sharing. Contribute only content you have
permission to share. Redaction is best effort, records are retained until
deleted, and billing is unchanged. Read the [privacy policy](https://classifier.dev/privacy).
Media and background `--document` jobs do not participate.

## One whole document

With a funded workspace key in `CLASSIFY_API_KEY`, upload a UTF-8 document of
up to 10 million tokens (100 MB):

    classify renewal,cancellation --document agreement.txt --json

The CLI streams the file once and waits for the result. This job uses the
whole-document service and cannot pin a model version. The server handles
chunking, screening, retries and final judgment. The price is $0.084 per
million original tokens; 10M tokens costs $0.84. Failed jobs are refunded.
`CLASSIFY_JOB_TIMEOUT` controls how long to poll (seconds, default 86400).
Interrupting the CLI does not cancel accepted work; stderr includes its job ID.

## Built for agents

Text confidence is calibrated (on a six-way emotion set, answers at ≥ 0.9 were
right 82% of the time; below 0.5, 29%), so the useful move is to trust the sure
ones and look at the rest yourself:

    classify relevant,"not relevant" -i "relevant means about GPU pricing" --review 0.7 < snippets.txt

prints the inputs the model was unsure about. With a paid workspace API key in
`CLASSIFY_API_KEY`, use `--smart` to re-ask uncertain answers with a reasoning model.

Input can be plain lines, a JSON array, or NDJSON; `--field` picks the text
field and `--id` carries an id through:

    cat issues.jsonl | classify bug,question,feature --field title --id number --json

10,000 Fast lines are batched 1,000 per request, four at a time. A minute rate
limit pauses and resumes. A daily quota stops the run. Errors go to stderr with
exit code 1.

## Options

    -m, --multi                every label that applies, plus a score per label
    -k, --max <n>              at most n labels (implies --multi)
    -s, --smart                re-ask uncertain answers with a reasoning model (paid API key required)
        --no-share-data       opt out of training-data retention
        --share-data          explicitly enable sharing (default)
    -i, --instructions <text>  extra criteria
        --dir <path>           upload a directory of media recursively
        --file <path>          upload one media file
        --segment-seconds <n>  classify consecutive audio/video clips
        --concurrency <n>      simultaneous media requests, 1–32 (default 4)
        --document <file>      one whole UTF-8 document (funded workspace)
    -r, --review <t>           print only inputs with confidence below t
    -c, --count                label histogram instead of rows
    -j, --json                 NDJSON output
    -q, --quiet                labels only
        --field <name>         text field for JSON / NDJSON input (default: text)
        --id <name>            id field to carry through
        --endpoint <url>       API base (env CLASSIFY_ENDPOINT)
        --api-key <key>        workspace or partner API key (env CLASSIFY_API_KEY)

`classify --help` has examples. Environment: `CLASSIFY_BATCH` (a whole number
from 1 to 1,000), `CLASSIFY_TIMEOUT` (seconds per
request, default 180), `CLASSIFY_NO_PROGRESS`, and
`CLASSIFY_NO_UPDATE_CHECK=1` to skip the once-a-day version check.

## What it refuses to do quietly

For text, an answer from the API that is short, empty, or in the wrong shape stops the
run with exit 1 rather than printing fewer rows. Every retry — rate limit,
upstream error, network — is announced on stderr, and a timed-out request is
retried once, not five times. With `--smart`, answers the reasoning model could
not re-ask are counted on stderr, so a degraded smart tier never looks like a
normal one.

## Versioning

Semver. `classify --version` prints it; the CLI mentions a newer release on
stderr once a day. Changes are in [CHANGELOG.md](./CHANGELOG.md); releases are
cut with `npm run release` (see `release.js`) and published from the
`cli-v*` tag.
