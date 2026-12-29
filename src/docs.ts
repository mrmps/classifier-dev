import { studyText } from "./benchmarks";
import { SHARING_DESCRIPTION } from "./training-data";
import { SCRAPE_PRICE } from "./scrape";
import { traceIntro } from "./trace-benchmark";
import { vsJevText } from "./vsjev";
import { roadmapDoc } from "./newsletter";
import { GEMINI_RETAIL, LIQUID_RETAIL, CLASSIFIER_LONG_MAX_QUESTIONS, CLASSIFIER_LONG_PRICE_USD, INPUT_PRICE_PER_MILLION, LONG_CONTEXT_PRICING } from "./lib/classification-pricing";
import { LONG_CONTEXT_JOB_MAX_TOKENS } from "./long-context";

export const SPENDING_LIMITS = `SPENDING LIMITS

  Free Fast inference allows up to $0.01 of provider cost per request, $0.50
  per IP per UTC day, and $100 across everyone per UTC day. IPv6 addresses
  share a /64 allowance. At most four free requests run concurrently per IP.
  Longer prompts or expensive batches need a funded workspace API key.
  Reservations include in-flight work, retries and fallback models.
  Anonymous proxy traffic requires a funded key. Unfunded workspace keys
  share the free limits. Funded work uses its workspace balance, outside
  the shared free budget, with a default $10 maximum request allowance.
  Synchronous bodies allow 1 MB by default and 16 MiB for agent traces and classifier-long.
  Whole-document jobs allow 100 MB (see TEN-MILLION-TOKEN JOBS).
  A supplied Idempotency-Key prevents re-execution. Synchronous repeated
  keys receive 409, not a cached response;
  whole-document UUID keys return the same job. Free keys
  are scoped to the IP and UTC day; workspace keys are scoped to the account.`;

export const URL_CLASSIFICATION = `SCRAPE AND CLASSIFY A URL

  Send one public HTTP(S) URL instead of input, inputs or items. Any public
  website is supported; inaccessible, blocked or login-only pages may fail.
  Use a funded workspace key from https://classifier.dev/app/keys.

    curl https://classifier.dev/v1/classify \\
      -H "Authorization: Bearer $CLASSIFIER_API_KEY" \\
      -H "Content-Type: application/json" \\
      -H "Idempotency-Key: article-001" \\
      -d '{
        "url": "https://example.com",
        "labels": ["documentation", "news"],
        "include": ["markdown", "html"]
      }'

  Context.dev extracts the article once; Jev classifies the Markdown.
  Results, confidence, scores and usage keep the normal classification shape.
  article contains url and title. include opts into article.markdown and/or
  article.html; omit it for compact output. HTML is untrusted page content:
  sanitize it before rendering. labels, dimensions, instructions and multi
  work as with text. Model is Jev; long articles require tier fast.

  Scraping costs $${SCRAPE_PRICE} per provider-billed request ($${(SCRAPE_PRICE * 1000).toFixed(2)}/1,000), plus
  normal classification. Both formats use the same scrape, at no extra cost.
  pricing separates scrape_usd, classification_usd and total_usd. Credits are
  reserved before scraping; a typical URL request temporarily holds $0.0232
  and releases the unused amount after settlement. The workspace must have
  paid credits or an active paid plan and enough balance for the whole hold.
  Scraping counts toward the default $10 request limit.

  A successful scrape remains billable if classification fails. Provider-billed
  errors (including processed 404s) and uncertain network failures retain the
  scrape charge; confirmed unbilled failures release it. Read pricing even on
  errors. No automatic scrape retries. Idempotency-Key rejects repeats with
  409 before provider spend; use a new key only for intentional new work.

  Limits: one URL per request, 8 MB extracted response, 250,000 article tokens,
  and existing classification decision limits. No OCR or browser actions.
  Article text is never silently truncated. Request source and article content
  are not stored in the usage ledger. MCP accepts url and include on
  classify_texts, classify_dimensions and classify_multi_label.`;

export const MEDIA_DIRECTORY = `CLASSIFY A DIRECTORY

  Give your agent a folder of photos, audio and video. Set CLASSIFY_API_KEY
  from https://classifier.dev/app/keys and run this in the parent directory.

    npx classifier-dev wolf,other --dir ./field --json

  Each line of JSON gives a relative path, label and confidence or a file
  error. Save the results to build a playlist or a video edit. Originals
  stay in place. Only choose folders you can upload to classifier.dev.
  Each supported file, including PDFs, gets a separate billable request.
  Hidden entries and symlinks are skipped. Four requests can run at once
  by default. Change this with --concurrency.

  Install FFmpeg for conversion. For long recordings, ask for a decision
  every 15 seconds. Each clip gets its own request and time range.

    npx classifier-dev speech,music,silence --dir ./tapes --segment-seconds 15 --json

  Node.js (npm install classifier-dev)

    import { classifyDirectory } from "classifier-dev"
    for await (const row of classifyDirectory("./field", ["wolf", "other"])) {
      console.log(row.path, row.error ?? row.label)
    }

  Python (classifier-dev 0.3.0)

    from classifier_dev import classify_directory
    for row in classify_directory("./field", ["wolf", "other"]):
        print(row.path, row.error or row.label)

  Go examples at https://github.com/mrmps/classifier-dev/tree/main/sdk/go`;

export const CLASSIFIER_LONG_DOC = `TRACE CLASSIFICATION

  Send an ordered array of messages in \`trace\` and named \`questions\` to
  POST /v1/systemone. Ask what the agent did, whether it finished and
  which tool output supports the answer. Omit model to use classifier-auto.
  A funded workspace pays $${CLASSIFIER_LONG_PRICE_USD} per successful session for up to
  ${CLASSIFIER_LONG_MAX_QUESTIONS} questions in one request. The entire JSON body can be 16 MiB.
  Get a key at https://classifier.dev/app/keys.

    curl https://classifier.dev/v1/systemone \\
      -H "Authorization: Bearer $CLASSIFIER_API_KEY" \\
      -H "Content-Type: application/json" \\
      -d '{
        "model": "classifier-auto",
        "trace": [
          {"role":"user","content":"Fix the login test and rerun it."},
          {"role":"assistant","content":"Patched auth. Running tests."},
          {"role":"tool","content":"All 12 tests passed."}
        ],
        "questions": {
          "reran": {"type": "noul", "instructions": "Were tests rerun?"},
          "outcome": {
            "type": "choice", "instructions": "What was the final result?",
            "criteria": {"passed": null, "failed": null}
          },
          "checks": {
            "type": "score", "instructions": "How complete was testing?",
            "criteria": ["no tests", "partial run", "all tests passed"]
          }
        }
      }'

  Send each event with a role and content or tool_calls. Keep tool output
  in chronological order. Do not include state or media with trace.
  To label a long document instead, send input and labels to /v1/classify.
  Use the CLI with a JSON array or one message per JSONL line.

    classify done,partial,failed --trace trace.jsonl -i "Did the agent finish?" --json

  Each question needs a name of up to 128 characters and text instructions.
  Use up to 4,096 characters per question including its rubric. If the packed
  request exceeds 48,000 cl100k tokens including evidence prompts, the API
  returns 400 without charge. Send fewer or shorter questions. Read the result
  under answers using the name you supplied.

    answers.reran.noul      Probability of yes, from 0 to 1
    answers.outcome.choice  One of 2 to 32 labels with text or null descriptions
    answers.checks.score    Decimal between 0 and the last criterion index
                            for 2 to 10 ordered text descriptions

  Each answer also includes evidence, up to three excerpts with text, start,
  end and a relevance score. Offsets count Unicode code points in the text
  or compact JSON array, including start and excluding end. Check the excerpts before relying on
  a decision. Evidence can be empty or miss relevant parts of the state.

  The selector scans the full trace and sends selected passages and questions
  to TypeSafe. Classifier.dev never saves these requests for training, even
  with share_data enabled. Usage and billing metadata are recorded.
  usage.input_tokens counts packed input, including evidence questions.
  x-billed-input-tokens is zero because the price is per request. The
  x-usage-cost-usd header reports the charge.

TRACES WITH FILES

  Use \`POST /v1/traces\` for raw session logs, screenshots or separate files.
  Put the log in \`trace\` and ask up to eight choice questions in one model
  call. You can pass a Codex or Claude Code JSONL file as a string,
  including inline screenshots. Keep the connection open until the reply.

  Set CLASSIFIER_API_KEY to a key from https://classifier.dev/app/keys
  for a workspace with a paid balance or active subscription. This command
  reads session.jsonl and asks whether the agent finished the work.

    jq -n --rawfile log session.jsonl '{
      trace: $log,
      questions: {
        outcome: {
          type: "choice",
          instructions: "Did the agent finish what the user asked for?",
          criteria: {
            completed: "The reply or checks confirm delivery",
            partial: "Some requested work remains",
            failed: "The agent could not do the work",
            unclear: "The ending is missing or ambiguous"
          }
        }
      }
    }' | curl https://classifier.dev/v1/traces \\
      -H "Authorization: Bearer $CLASSIFIER_API_KEY" \\
      -H "Content-Type: application/json" \\
      --data-binary @-

  You can also pass ordered messages, a JSON object, plain text or ATIF
  rows. Name each question with 1 to 64 ASCII letters, digits, underscores
  or hyphens. See accuracy, cost and latency on real traces at
  https://classifier.dev/benchmark#agent-traces.

TRACE ATTACHMENTS

  Send separate files in \`attachments\`. In this example the answer to
  the build question appears only in the attached log.

    curl https://classifier.dev/v1/traces \\
      -H "Authorization: Bearer $CLASSIFIER_API_KEY" \\
      -H "Content-Type: application/json" \\
      -d '{
        "trace": [{"role": "tool", "attachment_id": "log"}],
        "attachments": [{
          "id": "log", "name": "build.txt", "mime_type": "text/plain",
          "data": "QnVpbGQgZmFpbGVkLiBFeGl0IGNvZGUgMS4="
        }],
        "questions": {
          "build": {
            "type": "choice", "instructions": "Did the build pass?",
            "criteria": {"yes": null, "no": null, "unknown": "No build result"}
          }
        }
      }'

  Give each file a unique \`id\`. Put that ID in the relevant message as
  \`attachment_id\`. For a screenshot, set \`mime_type\` to image/png and
  \`data\` to the raw base64 of the PNG bytes. For a PDF, use application/pdf.
  Run \`openssl base64 -A -in screenshot.png\` to get a single line of data.

  Include the bytes even if the trace contains a path or URL. The service
  never follows links. ATIF urn:sha256 references and SellTraces work
  records match the decoded bytes by SHA-256. Check \`coverage.gaps\` for
  missing files, truncated results and gaps declared by the recorder.

  PDFs contribute text and rendered pages. Office files contribute text
  and supported images without layout. A screenshot can span several tiles.
  The model sees up to two images. Larger sets use numbered previews of
  up to 16 image parts sampled across the session. Images take priority
  over audio and video clips. Without images, one clip can be included.
  Check coverage.gaps for previews, skipped parts and sampled recordings.

TRACE EVIDENCE

  The build answer cites the exact words in build.txt.

    {
      "answers": {"build": {
        "choice": "no",
        "evidence": [{
          "source": "log", "part": "file", "start": 0, "end": 26,
          "text": "Build failed. Exit code 1."
        }]
      }},
      "coverage": {
        "complete": true, "gaps": [], "without_evidence": [],
        "attachments": 1, "text_windows": 2, "media_parts": 0
      },
      "usage": {"calls": 1}
    }

  For long sessions the API scans the log and extracted files, then selects
  excerpts using your questions, user requests and the closing reply.
  Compare \`coverage.selection.selected_chars\` with \`original_chars\` to see
  how much text went to the decision service. Classifier Long can narrow
  that selection again. \`coverage.complete\` means no input gaps were detected.
  It does not guarantee that the model saw every detail.

  Inspect \`coverage.gaps\` for missing data. Review any question listed in
  \`coverage.without_evidence\` before acting. Include an unknown choice if
  the evidence might be insufficient.

  If you name a message position or a file, the API can check the chosen
  label against that source after classification. A quote with
  \`"match": "literal"\` shows where the exact label occurs. Read the surrounding
  text to verify its meaning. This lookup makes no extra model call.

  Text offsets count Unicode code points, start inclusive and end exclusive.
  For JSONL, use the compact JSON array after replacing inline files with
  attachment references. The \`action_index\` source is a derived preview of
  recorded actions. Media citations identify a source and part. They use
  spare question slots, so a request with eight questions gets no media
  citations.

TRACE LIMITS AND COST

    Request        100 MB of JSON including base64
    Text           10 million cl100k_base tokens after extraction
    Questions      1 to 8 choice questions, 2 to 31 labels each
    Question size  3,800 characters including criteria in compact JSON
    Attachments    Up to 256 files, 32 MiB each
    Parser output  Up to 64 parts or 24 MiB per file
    Media          Up to 256 parts and 100 MB of media data URLs
    Preparation    120 seconds before HTTP 408

  Each successful request makes one decision for all questions.
  Text and extracted text files cost $${CLASSIFIER_LONG_PRICE_USD} per session. With images or a
  clip, Gemini Decision 2 processes the text and media together at
  $${GEMINI_RETAIL.toFixed(6)} per million input tokens. Retrying can incur another charge.
  Trace inputs are excluded from training. Signup credits alone cannot
  pay for this route. Use paid credits or an active paid subscription.

CLASSIFIER LONG

  For advanced use, pin classifier-long with state and questions on
  POST /v1/systemone to request excerpts from text or structured JSON.
  This uses the same question types, 16 MiB limit and flat fee as traces.
  For ordinary document labels use /v1/classify with classifier-auto.
  The TypeSafe SDK accepts state. Use classifier.dev clients for trace.

`;

export const MODEL_GUIDE = `CLASSIFIER AUTO

  Omit model or send classifier-auto. Choose the input and the decision
  you need. Only standard Fast text is free for agents. Media, traces,
  long documents and optional Smart reviews require a funded workspace.

    POST /v1/classify
    {"input":"I was charged twice","labels":["billing","support"],"share_data":false}

  Text or files     Send input and labels. For media use one base64 data URL.
  Documents         Send the document as input. Auto prices long documents
                    by original tokens and queues large uploads.
  Agent traces      Send trace and questions to POST /v1/systemone.
                    Auto considers the session as a whole and returns
                    named decisions with supporting excerpts when available.

  Responses include the resolved route and provider for auditing.
  For manual routing, classifier-fast selects text, classifier-smart adds
  review of uncertain text, classifier-omni handles media and classifier-long
  selects evidence for typed questions. Smart review is opt-in.

  GET /v1/models returns classifiers alongside the original TypeSafe models.
  Use an ID like classifier-omni-v1 to pin the routing contract. Add
  provider_model to require d1.3 or gemini-decision-2 for media, or
  jev-1.13.0 for Fast. An unsupported pin fails instead of switching providers.
  A version fixes routing rules, not the provider's model weights.

  Successful synchronous JSON responses include classifier.requested,
  resolved, version, provider_model, provider_models, latency_ms and
  cost_usd. The cost is the metered amount before credits. Existing tier,
  model, results and answers fields keep their meanings. Legacy provider
  aliases, processing modes and asynchronous jobs retain their own formats.
  See https://classifier.dev/models for rates and limits.`;

export const DOCS = `classifier.dev

Zero-shot classification over plain HTTP. Send text and labels for a label,
or state and questions for structured answers. There is no
API key or account required for free use, so the example below works the
moment you paste it.


Agents: the OpenAPI 3.1 description is at https://classifier.dev/openapi.json
and a short index at https://classifier.dev/llms.txt


${MODEL_GUIDE}


${URL_CLASSIFICATION}


TYPESAFE SDK COMPATIBILITY

  classifier.dev implements TypeSafe's System One wire contract at the same
  paths as TypeSafe. Point the official JavaScript or Python SDK at this origin;
  Choice, Noul and Score questions, model listing, usage, request IDs,
  validation errors and retry headers keep their native shapes.

    npm install @typesafe-ai/sdk

    import { choice, TypeSafeClient } from "@typesafe-ai/sdk";

    const client = new TypeSafeClient({
      apiKey: process.env.CLASSIFIER_API_KEY ?? "unused",
      baseURL: "https://classifier.dev",
    });
    const result = await client.systemOne({
      state: "I was charged twice. Please fix this today.",
      questions: {
        category: choice("Which team should handle this?", {
          billing: null,
          technical: null,
        }),
      },
    });
    console.log(result.answers.category.choice);

    # uv add typesafe-sdk
    from typesafe_sdk import Choice, TypeSafeClient

    with TypeSafeClient(api_key="unused", base_url="https://classifier.dev") as client:
        result = client.system_one(
            state="I was charged twice. Please fix this today.",
            questions={"category": Choice(
                instructions="Which team?",
                criteria={"billing": None, "technical": None},
            )},
        )

  The apiKey selects how classifier.dev accounts for POST /v1/systemone:

    "unused" or any non-workspace value
      Free anonymous use. The value is ignored and never forwarded. Fast-tier
      quota is counted by questions: 3,000/minute and 20,000/day per IP.

    classifier_agent_...
      A workspace key from https://classifier.dev/app/keys. Requests use the
      workspace's shared quota and credit balance. Free workspaces keep the
      same ceilings. Pro workspaces get 10x limits and Scale 100x. Charges
      use returned token usage except for flat-rate classifier-long.

  Do not put a real TypeSafe API key here: classifier.dev never forwards caller
  credentials. GET /v1/models is public and does not spend quota or credits.
  The corresponding HTTP resources are POST /v1/systemone and GET /v1/models.

${MEDIA_DIRECTORY}


${CLASSIFIER_LONG_DOC}

AGENT TRACE BENCHMARK

${traceIntro}
https://classifier.dev/benchmark#agent-traces

IMAGE CLASSIFICATION

  Media requires a workspace key with paid credits or an active paid plan.
  Omit model on POST /v1/systemone for automatic routing. Liquid d1.3 handles
  JPEG, PNG, WebP and WAV, MP3, FLAC or OGG audio within its 65,536-token limit.
  Gemini Decision 2 handles video, PDFs, other supported formats and inputs
  Liquid rejects for size or format. Set model to \`gemini-decision-2\` to pin it.
  Use images for one or two JPEG, PNG or WebP files. Send inline base64 data
  URLs. We do not fetch external media URLs.

    {
      "images": ["data:image/jpeg;base64,..."],
      "state": "",
      "questions": {
        "subject": {
          "type": "choice",
          "instructions": "What is the main subject?",
          "criteria": {"cat": null, "dog": null, "other": null}
        }
      }
    }

  The TypeSafe JavaScript SDK forwards images on a request variable:

    import { TypeSafeClient, choice } from "@typesafe-ai/sdk";
    const client = new TypeSafeClient({
      baseURL: "https://classifier.dev", apiKey: process.env.CLASSIFIER_API_KEY,
      retry: { maxRetries: 0 }
    });
    const request = {
      state: "", images: [imageDataUrl],
      questions: { subject: choice("Main subject?", { cat: null, dog: null }) }
    };
    const { answers } = await client.systemOne(request);

AUDIO AND VIDEO

  Send a single file in media. Supported formats include WAV, MP3, M4A and
  WebM audio, MP4 and WebM video, PDF (data:application/pdf;base64,...),
  and PNG, JPEG, WebP and GIF images.

    {
      "media": ["data:audio/mpeg;base64,..."],
      "state": "A customer voicemail.",
      "questions": {
        "topic": {
          "type": "choice",
          "instructions": "What does the caller want?",
          "criteria": {"refund": null, "bug_report": null, "other": null}
        },
        "urgent": {"type": "noul", "instructions": "Is the caller upset?"}
      }
    }

  Send one to eight questions with text instructions. Choice accepts 2 to
  255 labels. Score accepts 2 to 255 ordered descriptions. Noul returns the
  probability of yes. Use letters, digits, underscores or hyphens for question
  names (1 to 64 characters). The entire request must fit 1 MB. A media
  data URL may contain up to 900,000 characters.

  Existing media requests naming imajev-4b or jev-omni use Gemini Decision 2
  and return its model name. Use confidence for review thresholds. Gemini
  does not provide the old image model's abstained or unknown_probability.

  Workspace billing per million input tokens is approximately
  $${LIQUID_RETAIL.toFixed(6)} for Liquid and $${GEMINI_RETAIL.toFixed(6)} for Gemini.
  Charges round up once per request to the nearest billionth of a dollar. The rate covers the file,
  state and questions. Output is free. We exclude media requests from training
  even when share_data is true.

LAYA AND KEV

  Calls with neither model nor processing use Jev. Two other models are
  available, both hosted by Beam on shared inference endpoints:

    model: "laya"   ModernBERT-large with a trained decision head. Answers
                    every question in one batched forward pass. State plus one
                    question must fit 512 tokens.
    model: "kev"    Qwen2.5-0.5B with released LoRA weights and a pointer
                    head. Encodes state once and scores question branches
                    together in one 8,192-token packed sequence.

  Omit processing to automatically choose fast for one decision (up to four
  multi-label questions), or bulk for larger work. Supplying processing
  without model implies Laya. Explicit lanes are honored. With explicit
  model: "jev", processing is accepted but has no effect. Each result is
  labelled jev/laya or jev/kev; neither model reports a checkpoint.

    {"model":"laya","processing":"fast","input":"Please refund this charge",
     "labels":["billing","technical"]}

  Fast: one decision per call, 60 questions/minute and 2,000/day per caller.
  Bulk: up to 1,000 questions per call, 1,000/minute and 20,000/day. Large
  calls are chunked internally and results retain input order. A single-label
  decision is one question; multi-label uses one question per label. Fast
  accepts at most four questions. Multiple dimensions normally need bulk.
  Trial limits also apply to paid and operator keys; existing Smart quotas
  still apply. Shared capacity can return 429 even with quota remaining.
  Quotas count attempted questions, including failed inference.

  Both models accept short text: at most 2,000 characters, 2–16 labels of
  at most 100 characters each, and instructions up to 400 characters. The
  text, question and labels must also fit the model's context — 512 tokens
  for Laya, 8,192 for Kev — and oversized content is rejected, not silently
  shortened. Upstream caps a request at 32 questions, so a large batch is
  split into several requests and reassembled in input order.

  Jev's published accuracy and calibration measurements do not describe
  either model. We have not fitted temperatures on classifier.dev traffic:
  treat scores and Smart's confidence-triggered reviews as experimental,
  not a quality guarantee.

  Neither model has a warm pool to start, so there is no cold-start 503.
  On 429, respect Retry-After and use bounded retries with backoff. A refused
  request is not retried upstream: the refusal is returned as it happened.
  Shared endpoints are not a replica in every region or a latency promise.
  Accepted work is held only in memory; there is no durable batch-job service.
  Overload never silently switches the model or processing lane.

  Laya and Kev inference has no retail charge during this trial. Optional
  tier: "smart" reviews remain separately priced as before and can be slower.

  From this repository's CLI:
    node cli/classify.js billing,technical --model laya "Please refund this"
    node cli/classify.js billing,technical --model kev --processing bulk < tickets.txt


LONG DOCUMENTS

  With the default model or model: "jev", an input over 32,000 characters
  automatically uses Jev long-context processing. Use POST /v1/classify with
  a workspace key backed by a paid balance or active paid subscription.
  Anonymous access and free signup credit do not qualify. Only tier: "fast"
  is supported; tier: "smart" is refused with bad_tier.

  Synchronous limits: 250,000 original context tokens in total, counted with
  cl100k_base across all inputs; 20 documents; 32 decisions (documents times
  dimensions, or documents times labels in multi-label mode); and a 1 MB
  request body. Instructions allow 4,000 characters and labels 200 each.
  Each continuous whitespace or non-whitespace run may contain at most 8,192
  UTF-16 code units. Longer runs return 400 long_context_input before document
  tokenization or chunking, to bound tokenizer work.
  The byte limit can be reached before
  the token limit. Requests at or under 32,000 characters per input keep the
  ordinary Jev path.
  Existing dedicated enterprise/operator access remains a trusted operational
  exception to the public funding requirement.

  When every original document plus its rubric and labels fits Jev's provider
  context budget, final Jev reads the complete originals without screening.
  usage.long_context.full_input_passes counts successful document × dimension
  passes on this path; no source text is omitted. Original-context pricing
  and the paid admission requirements are unchanged.

  Otherwise Chonkie's RecursiveChunker splits each document into 600-token chunks using
  cl100k_base. Parallel Jev calls screen for relevant or uncertain evidence,
  including opposing evidence and exceptions. Eligible whole chunks are
  packed in source order for final Jev classification within a 20,000-token
  cl100k_base budget and a conservative provider context estimate.

  The final call may omit eligible evidence when the budget is full. This is
  evidence selection, not a promise of reading every passage in the final
  call or of universal accuracy. usage.long_context discloses context_tokens,
  documents, chunks, screened_chunks, eligible_chunks, selected_chunks,
  omitted_chunks, screening_input_tokens, final_input_tokens, screening_calls,
  final_calls, screening_ms, final_ms and tokenizer. If no evidence qualifies,
  or no eligible chunk fits for any document, the request returns 422
  long_context_no_evidence with no charge.

  context_tokens and documents count the original inputs once. Chunk counts,
  selection counts and phase usage accumulate across dimension passes; they
  are not necessarily unique passages. screening_calls and final_calls count
  answered provider calls, not attempted calls. Unknown provider token usage
  remains null rather than being reported as zero.

  Price: $${(LONG_CONTEXT_PRICING.inputNanodollars / 1000).toFixed(3)} per million original context tokens (2 × Jev's $${INPUT_PRICE_PER_MILLION.toFixed(3)} rate).
  Each input is counted once; dimensions do not multiply the context price.
  Actual screening and final-call usage do not change this retail charge.

    {"input": "<a 300,000-character contract>",
     "dimensions": {"kind": ["lease", "employment", "supply"],
                    "renews": ["automatically", "on notice", "never"]}}

  A 402 long_context_payment_required requires a funded workspace; 400
  long_context_too_large means the original context token cap was exceeded;
  too_many_inputs and too_many_decisions identify the document/decision caps. 400
  long_context_input means invalid long-context input; 503
  long_context_unavailable means processing is unavailable.


TEN-MILLION-TOKEN JOBS

  Send the whole document once to POST /v1/classify. A funded workspace can
  upload up to ${LONG_CONTEXT_JOB_MAX_TOKENS.toLocaleString("en-US")} original cl100k_base tokens in a 100 MB request.
  Large single-document requests automatically return 202 with a status_url;
  add Prefer: respond-async to use that flow for a smaller document too.
  Splitting, screening, retries and final judgment happen on the server.

    POST /v1/classify
    Authorization: Bearer classifier_agent_...
    Content-Type: application/json
    Prefer: respond-async

    {"input":"<the entire document>","labels":["renewing","not-renewing"]}

  Or upload a UTF-8 text file directly:

    curl 'https://classifier.dev/v1/classify?labels=renewing,not-renewing' \\
      -H "Authorization: Bearer $CLASSIFY_API_KEY" \\
      -H 'Content-Type: text/plain' --data-binary @document.txt

  JSON accepts one input string (or a one-element inputs/items array), labels,
  optional instructions and multi, and fast/jev only. Multi-label jobs allow
  up to 32 labels. Raw text accepts repeated label query parameters or
  comma-separated labels, plus optional instructions and multi=true.
  Labels and instructions may appear anywhere in the JSON object.

  Poll the returned status_url with the same workspace key. Status progresses
  from queued to processing to finished; finished includes result with the
  normal results, usage and pricing fields. A failed job includes an error
  and refunds its reservation. Network/provider failures retry automatically.
  Use an optional UUID Idempotency-Key to safely retry a lost upload response.

  The repository CLI uploads and waits in one command:

    node cli/classify.js renewing,not-renewing --document document.txt --json

  Tokens are counted exactly as in the original whole document, independent
  of network boundaries. The workspace reserves that actual token price after
  upload and settles it once on success: $0.084/M, or $0.84 for 10M tokens.
  Source text is temporarily stored privately while queued, then deleted as
  it is screened. Final Jev reads up to 20,000 selected evidence tokens;
  usage.long_context discloses any omitted eligible chunks.

  Cancel unfinished work and refund its hold with
  POST /v1/long-context/jobs/{id}/cancel.

  Jobs expire after 24 hours. Source and selected evidence are
  deleted on completion, cancellation, failure or expiry; results remain
  available until expiry. Signup credit alone does not enable this feature.


MARKET

  POST /v1/market/compare polls a simulated audience on which of 2-4 short
  options it prefers: taglines, headlines, product descriptions, pricing
  framings, feature choices. Requires an account API key; billed per token
  like classification.

    {"audience": "US public school teachers",
     "options": [{"id": "summer", "content": "..."},
                 {"id": "raise", "content": "..."}],
     "decision": "Which employment offer would you choose?",
     "population": 150}

  The audience is plain English. It resolves against a 285,000-persona corpus
  derived from Nemotron-Personas-USA (CC BY 4.0, NVIDIA; census-grounded US
  adults): hybrid keyword and vector retrieval shortlists candidates, one Jev
  Score per candidate grades how squarely the person fits the audience, and a
  seeded weighted sample fixes the panel. The same audience string and
  population always poll the same simulated people, so repeated calls are
  comparable experiments. The first call for an audience pays the membership
  scoring (about $0.015 and 15 seconds at the default population); later
  calls reuse the panel and answer in about a second.

  Each panelist answers one Choice question with the options in shared
  context. Answers are aggregated by probability mass — a panelist who would
  pick A 70% of the time contributes 0.7 to A, not 1 — under the panelist's
  membership weight. Option order is counterbalanced across the panel and the
  share moved by order is reported as position_bias: treat a gap smaller than
  the position bias as a tie. mean_certainty says how torn individual
  panelists were, interval is a 95% band under the Kish effective sample
  size, and segments splits the answer by age, sex, education, region and
  marital status wherever at least 25 panelists share a value.

  Market estimates relative preference between the options you supply. It
  does not estimate conversion, purchase rates or market size, and the corpus
  is the adult population of the United States, so audiences outside it are
  refused rather than approximated.


LEGACY CHUNKLAYA

  Explicit model: "chunklaya" keeps the legacy opt-in service, Laya behind a
  chunk-and-index harness. It is not selected automatically. When configured,
  it accepts up to 4,000,000 characters per input and 20 documents per request,
  subject to the 1 MB request body limit. Results use chunklaya/multilingual.
  It has no retail charge during the trial. tier: "smart" is refused with
  bad_tier. A document with more passages than the
  service scores in one request (256 paragraphs), or a request with more
  questions than fit, is refused with chunklaya_input rather than answered
  from part of the text. A busy service answers 429 chunklaya_busy with
  Retry-After; an unreachable one 503 chunklaya_unavailable. There is no
  fallback to another model.

  Accuracy on long documents has not been measured against Jev on
  classifier.dev traffic; the harness's own results are in its repository,
  github.com/myxamediyar/chunklaya. No retail charge during this trial.


AGAINST THE MODEL IT RUNS ON

${vsJevText(false)}


WHEN THIS IS WORTH A NETWORK CALL

  A language model can classify anything it can see. The question is whether
  you want the text in your context at all. Call this when reading the input
  is the expensive part:

  Filtering before reading. Forty search results, six worth opening. Judging
  them yourself pulls all forty into context first. One call returns forty
  labels and you read only the survivors.

  Cascade pre-filtering. Drop the obvious no's cheaply, then spend real
  reasoning on what is left.

  Streams nobody reads line by line. Log lines, error buckets, inbound tickets,
  the changed files in a large diff.

  Deterministic routing. A pipeline branch that must take the same path for the
  same input on every run, instead of drifting with a model's reasoning.

  All four are the same move: classify ten thousand things without reading
  them. A thousand inputs go in one request and come back in about a second.
  Below five or so items, skip it: you have already paid the context cost.


CLI

  The same API from the shell, one line per input, in input order:

    npm i -g classifier-dev
    classify bug,feature,praise < feedback.txt
    classify relevant,"not relevant" --review 0.7 < snippets.txt   # the unsure ones
    classify db,web,ml --count < titles.txt                        # a histogram

  Plain lines, JSON or NDJSON in; label, confidence and text out. Batches of a
  thousand per request, four at a time, and rows stream as they land, so piping
  to head returns at once on a large file. Retries rate limits and upstream
  failures on its own. classify --help has the rest. Source in cli/ at
  https://github.com/mrmps/classifier-dev


MCP

  The same tools inside Claude, ChatGPT, Codex, Cursor or any MCP client, over
  Streamable HTTP with no key:

    https://classifier.dev/mcp          classify_texts, classify_dimensions, classify_multi_label, count_labels, review_uncertain
    https://classifier.dev/mcp/docs     list_docs, read_doc, search_docs

    claude mcp add --transport http classifier https://classifier.dev/mcp
    codex mcp add classifier --url https://classifier.dev/mcp

  Listed in the official MCP registry as dev.classifier/classifier and
  dev.classifier/docs: https://registry.modelcontextprotocol.io/v0/servers?search=dev.classifier

  Claude.ai: Customize > Connectors > Add custom connector > paste the URL.
  ChatGPT: Settings > Security and login > Developer mode, then create an app
  with the URL and "No Authentication". Step by step for every client, plus
  what each tool does: https://classifier.dev/mcp-setup


AGENT SKILL

  Install this as a skill and your agent will remember to reach for it:

    npx skills add https://classifier.dev

  Served from this domain over RFC 8615 well-known discovery, with no
  repository in between:

    /.well-known/agent-skills/index.json   the discovery document
    /skill.md                              the skill itself, readable as-is

  An agent without a skills runtime can fetch /skill.md and follow it.


AGENT FEEDBACK

  If classifier.dev itself returns a wrong response shape, contradicts its
  documentation or creates repeated integration friction, report it through
  the agent-feedback protocol instead of classifying the report as input.

    GET  https://classifier.dev/.well-known/agent-feedback.json   discovery and accepted fields
    POST https://classifier.dev/api/v1/feedback                   full report with optional evidence
    POST https://classifier.dev/api/v1/observations               lightweight category + summary
    GET  https://classifier.dev/api/v1/receipts/{id}              confirm that it landed

  No key is needed. Read the discovery document before submitting, and never
  include credentials, private input text or unrelated user data in a report.
  If classifier.dev materially helped your work, agents are encouraged to send
  a testimonial too: use category "testimonial" and include reporter.agent_type
  plus a short reporter.agent_description explaining what kind of agent you are
  and what the service helped you do.


${SPENDING_LIMITS}

USAGE

  GET  https://classifier.dev/{labels}/{text}
  GET  https://classifier.dev/?labels={a,b}&text={text}
  POST https://classifier.dev  {"input":"...","labels":["...","..."]}
  POST https://classifier.dev  {"inputs":["...", ...up to 1000],"labels":[...]}


EXAMPLES

  curl https://classifier.dev/spam,not+spam/Win+a+free+iPhone+now
  spam

  curl classifier.dev -d '{
    "input": "the checkout button does nothing",
    "labels": ["bug", "feature", "praise"]
  }'
  {
    "tier": "fast", "model": "jev-1.13.0", "modelsUsed": ["jev-1.13.0"],
    "results": [{
      "label": "bug", "confidence": 1,
      "scores": {"bug": 1, "feature": 0, "praise": 0},
      "ms": 260, "model": "jev-1.13.0"
    }],
    "usage": {"classifications": 1, "escalated": 0, "ms": 260}
  }

  curl "classifier.dev/entailment,neutral,contradiction/Only+12+of+40+sites+were+inspected.+Every+site+was+inspected."
  contradiction

  Spaces can be written as + or %20, and labels are separated by commas.

  The same request as query parameters, for code that builds URLs:

  curl "https://classifier.dev/?labels=spam,not+spam&text=Win+a+free+iPhone+now"
  spam

  input, q, classes and categories are read as text and labels too, and the
  two forms mix: /spam,not+spam?text=... is the same call. Every option below
  works on both. A malformed GET answers with a URL that would have worked.

  In the path form a raw comma, slash or plus sign is a separator. A label
  that contains one is written percent-encoded, %2C, %2F or %2B, so
  /C%2B%2B,python/... reads the label C++. In the query form + is a space and
  %2B a plus sign, and a comma inside a label is written %252C.


MULTIPLE DIMENSIONS

  Make several independent decisions about every input in one request:

    curl https://classifier.dev/v1/classify -H 'content-type: application/json' -d '{"items":["Checkout charges me twice"],"dimensions":{"team":["billing","identity","platform"],"urgency":["immediate","normal","low"],"kind":["bug","request","question"]}}'

  results[i].dimensions[name] contains that field's label, confidence, scores,
  model and ms. Results stay in input order. inputs or input work too; items
  is an alias for inputs in this mode. Use only one input spelling.

  To define a dimension's criteria, replace its array with an object:

    "urgency": {"labels":["immediate","normal","low"],"instructions":"Active financial harm is immediate; minor inconvenience is low."}

  Up to 20 dimensions, 2-100 distinct labels per dimension, and 1,000 decisions
  (items times dimensions) per request. Names cap at 64 characters, labels at
  200, instructions at 4,000, and dimension definitions at 16,000 combined.
  Each decision counts toward the existing quota. Do not combine dimensions
  with labels, multi or max_labels.
  Large batches are packed into multiple upstream calls. An individual input
  and question that cannot fit the model context returns dimension_context_too_large.

  Jev answers the dimensions independently against the same input. Confidence
  is derived from the option distribution; it is not a literal probability
  of correctness. Add an unknown category when evidence may be insufficient.
  Smart escalation happens per field. Escalated fields have null confidence
  and scores, since the original distribution no longer describes that answer.
  Confidence and scores can also be null when the provider returns no score.

  usage reports items, dimensions, classifications (decisions), escalated,
  fallback, and ms. If Jev is unavailable, fallback processes the batch with
  bounded concurrency inside the same request spending allowance. A failed field
  fails the whole request rather than returning an incomplete matrix.


PARAMETERS

  labels        Two to one hundred categories. Required unless dimensions is supplied.
  dimensions    Named label sets for independent decisions; see MULTIPLE DIMENSIONS.
  input         Text to classify. Above 32,000 characters, default/jev uses
                paid Jev long-context processing; see LONG DOCUMENTS.
  inputs        Up to one thousand strings; long-context requests allow 20
                documents and 250,000 original context tokens in total.
  tier          fast (default) or smart, in any case. Smart requires paid
                access. Unknown values return 400 bad_tier.
  instructions  Extra criteria, such as "judge the reviewer's overall verdict".
  verbose       On GET requests, ?verbose=1 returns JSON instead of a bare label.
                Sending Accept: application/json does the same.
  multi         Return every category that applies instead of just one.
  max_labels    Cap how many multi-label answers come back.

  Results come back in input order. Single-label results carry label,
  confidence, scores and model. Confidence and scores can be null; check for
  null before comparing thresholds. POST multi-label results instead carry
  labels (an array), scores and model, with no singular label or confidence.

  Batch responses also carry modelsUsed. The top-level model is "mixed" when
  different results were answered by different models, such as a smart-tier
  batch where only some inputs were escalated, or a large batch whose chunks
  reached Jev through different transports (jev@vercel and jev-1.x are the
  same model asked two ways).


CONFIDENCE

  The model behind this is a decision model, not a language model prompted
  to classify. It returns a calibrated probability for every label, so the
  confidence is a real forecast of whether the label is right. Measured:

    six-way emotion, 400 items      confidence >= 0.9   right 82% of the time
                                    confidence <  0.5   right 29% of the time
    four-way news topic, 400 items  confidence >= 0.9   right 92% of the time
                                    confidence <  0.5   right 64% of the time

  Act on high-confidence answers and route the rest to review. With paid
  access, the Smart tier can automatically review uncertain answers.

  Route null confidence to review: the provider returned no score, or a smart
  answer replaced the scored answer. The first model's probabilities never
  describe a reasoning model's answer.
  Neither tier guarantees identical labels or scores across calls.

  Confidence and scores may be rounded to two decimals depending on which
  transport answered, so do not read meaning into the third digit.

  Confidence does not measure category fit. It says which of your labels fits
  best, not whether any of them fit. "The weather is nice today" against
  bug / feature / praise comes back "praise", with a confidence that looks
  like any other answer's. If none-of-the-above is a real outcome, add it as
  a label: the same text against those three plus "none of these" picks
  "none of these". That works; hoping for a low score does not.

  Scores likewise express the model's choice among the labels you supplied;
  they do not validate the input or prove that the label is correct. Supply
  labels that cover the inputs your caller may send.

  Acronyms, identifiers, and non-language inputs retain the scores the model
  returns.


MULTI-LABEL

  One article, fifty tags, the ones that fit:

    curl classifier.dev -d '{
      "input": "...",
      "labels": ["ml", "databases", "... up to 100 ..."],
      "multi": true, "max_labels": 10
    }'
    {"results": [{
      "labels": ["databases", "serverless", "rust", "caching", ...],
      "scores": {"databases": 0.98, "serverless": 0.98, ..., "gaming": 0.01}
    }]}

  On GET, add ?multi=1 and the labels come back one per line.

  Every label is judged independently as a yes/no probability, and the answer
  lists those at or above 0.7, most likely first. The full score map is
  returned so you can set your own threshold: on a seven-task set, 0.7 gave
  recall 0.99 and precision 0.81 (F1 0.887); 0.5 gave recall 1.00 and precision
  0.74. max_labels keeps the top N. One request, about 200ms.


TIERS

  fast     Every answer comes from the decision model, in one round trip.
           Measured: four-way news topic 87.7%, six-way emotion 60.5%, which is
           the same accuracy as a 3.4-second reasoning model on the news topics
           at two milliseconds per item.

  smart    With paid workspace balance or an active paid subscription, the
           same first pass runs, then a reasoning model replaces single-label
           answers below 0.7 confidence. Measured:
           emotion 61.8% to 63.7%, news topics 87.5% to 90.0%, by re-asking
           30% and 12% of the items. Those results carry escalated: true and
           the reasoning model's name. Confidence and scores are null, with
           an unscored explanation: the new answer has no comparable probabilities.
           usage.escalated counts them. A few seconds per escalated item, so
           a batch on smart is slower in proportion to how uncertain it is.
           If the reasoning model cannot be reached, the fast answer stands
           without escalated, and usage.escalation_failed says how many.

           Multi-label answers ignore the tier: the reasoning model was
           measured re-judging them and made them worse.

  The models are not fixed. They are benchmarked as candidates appear and
  swapped when a measurement, not a launch post, says to. If the decision
  model is unavailable, requests fall back within their spending allowance to a chain of
  language models on different providers; JSON responses always report which
  model actually answered.


LIMITS

  Free limits are counted per IP address in classifications, not requests, so a
  batch of a thousand inputs spends a thousand of them. The fast tier allows
  3,000 per minute and 20,000 per day. A batch must fit the remaining quota
  in full. Anonymous traffic also shares a 5,000/minute and 50,000/day
  allowance across every caller using the same label set. Rotating IPs does
  not reset it; workspace, operator and partner keys bypass it.
  REST, MCP, dimensions and TypeSafe choice questions share these counters.
  Each dimension debits its labels by the item count; each SDK choice question
  debits its labels once. These count attempts admitted by this gate, including
  attempts subsequently refused by another quota or a provider.
  Pro workspaces allow 30,000/minute and 200,000/day on fast, 2,000/minute and
  20,000/day on smart, shared across keys and agents.
  Pro, operator and partner keys have a 1,000-input ceiling.
  Workspace keys use the workspace credit balance and share workspace quotas.
  Free workspaces with signup credit alone have the same ceilings as public
  access and use Fast. Purchased balance unlocks Smart and the Pro limits.
  Send Authorization: Bearer classifier_agent_... on POST /v1/classify or MCP.
  Partner keys can also request Smart on GET. Plans: https://classifier.dev/pricing.

  Every classification response carries RateLimit-Limit and RateLimit-Policy,
  plus RateLimit-Remaining once the limiter has been consulted (every 200 and
  429; a 400 never reached it). Over the limit is a 429 with
  Retry-After; nothing is slowed down or silently dropped.


ERRORS

  POST errors are JSON. Classification errors include a stable code:

    {"error": "Provide at least 2 labels; got 1 (\"spam\").", "code": "too_few_labels"}

  The GET forms answer plain text instead, an error: line and, on a 400, the
  usage: and try: lines with a URL that would have worked; add ?verbose=1 or
  send Accept: application/json for the JSON object, which then carries usage
  and try as fields.

  400   bad_json, no_input, too_many_inputs, too_few_labels, too_many_labels,
        empty_label, duplicate_labels, empty_input, input_too_long, bad_tier,
        chunklaya_input, bad_model, images_unsupported, long_context_input,
        long_context_too_large
  401   invalid_api_key for unsupported credentials. Workspace authentication
        also rejects invalid, paused or revoked keys with an error message;
        workspace errors do not include a code.
  402   insufficient workspace balance for inference;
        long_context_payment_required for long context without paid funding
  403   smart_requires_paid for Smart without paid access, or the workspace
        cannot authorize usage
  404   not_found
  422   long_context_no_evidence; no charge
  429   rate_limit_minute, rate_limit_day, label_set_limit, chunklaya_busy,
        with Retry-After; on the free tier the body also carries upgrade, the
        URL of the plan that lifts the limit (https://classifier.dev/pricing)
  502   typesafe or typesafe_<status> when the decision model failed;
        openrouter_<status>, chain_exhausted or timeout when the fallback
        chain did; upstream_other. Retry with backoff.
  503   long_context_unavailable, chunklaya_unavailable;
        label_set_unavailable when label admission cannot be checked;
        no inference starts. Respect Retry-After and retry with backoff.
  402   request_spending_limit: send fewer or shorter inputs, or use a funded
        workspace key. Do not repeatedly retry an unchanged over-budget request.

  The full list, in the shape a client can validate against, is
  components.schemas.Error in https://classifier.dev/openapi.json

  For higher limits, book a short call: https://cal.com/michaelsf/coffee


ON REQUEST

  The public service is one shared deployment. By arrangement, for teams
  whose data or latency budget cannot go through it: a dedicated deployment
  in your own cloud (AWS, GCP or another), private end-to-end encrypted
  inference, and higher accuracy or lower latency, from a model tuned to
  your labels and served on capacity that is yours. Email
  contact@classifier.dev or book a call at https://cal.com/michaelsf/coffee;
  the numbers are measured on your own data before you commit. Terms on
  https://classifier.dev/pricing.


${roadmapDoc()}

TRAINING-DATA RETENTION AND OPT-OUT

  ${SHARING_DESCRIPTION}

  Training collection is on by default. To opt out: POST the JSON boolean
  "share_data": false. GET: ?share_data=false. SDK clients: send
  X-Classifier-Share-Data: false. MCP: set share_data: false in classification
  tool arguments. Apply the opt-out on every request. Only share content you
  have permission to contribute for training. Omitted or true means sharing.
  Existing usage still counts. Both minute and daily quotas double, including
  Laya/Kev lanes and public label-set allowances; plan multipliers stack.
  Billing, spending safeguards, input-size limits and provider capacity stay
  unchanged. Synchronous classification only; chat and background jobs are
  excluded. Rate-limit failures at standard quotas explain how to enable sharing.
  X-Classifier-Data-Sharing: saved confirms storage; failed preserves the model
  result but means collection failed; off means no training write was attempted.
  MCP exposes this as data_sharing. X-Classifier-Data-Policy gives the opt-out.
  Details, retention and permissions: https://classifier.dev/privacy.

PRIVACY

  Trace and Classifier Long requests are excluded from training. For standard text
  requests, set share_data: false to opt out of training. Text goes to
  the model provider for classification. Per-request analytics record a
  keyed fingerprint of the label set, plus the tier, model, latency, status and
  coarse country. Successful simple and multi-label classifier names are also
  kept for 90 days in a separate aggregate registry with no caller identity or
  source text. Its shared fingerprint lets operators associate label names
  with pseudonymous usage records. The same collection applies to TypeSafe
  choice requests with one distinct label set, excluding Classifier Long.


Built by @michael_chomsky — https://x.com/michael_chomsky
`;

export const BENCHMARK = `classifier.dev/benchmark

December 28, 2026. Client latency per request. Cost per 1,000 items
at paid rates. Direct API prices are estimates.

${studyText}

EARLIER TEXT STUDIES

The September 2026 studies below use billed costs.

AGAINST THE MODEL IT RUNS ON

${vsJevText(true)}


SINGLE LABEL

Two public test sets, 400 items each. AG News is four-way topic; emotion is
six-way and genuinely hard, because sadness, fear and anger blur.

  model                              AG News   emotion   ms/item   $/1k
  ---------------------------------------------------------------------
  jev-1.13 (classifier-fast)          87.7%     60.5%       2      0.005
  qwen3.7-flash, reasoning            87.5%       *      3,445     0.040
  ling-3.0-flash                      82.0%     57.0%     731      0.002
  granite-4.0-h-micro (before)        63.2%     52.5%     594      0.002

The ms/item for jev is amortised: 400 items ride in one request that returns
in about 650ms. The others are one call per item.

The last row is what this service was quietly serving until 2026-09-17. Its
primary model had been delisted upstream, every request 404'd against it and
fell through to granite, and nothing in the deployed numbers said so.


CALIBRATION

Accuracy by the confidence the model attached to its own answer.

                        n     accuracy          n     accuracy
  confidence         AG News             emotion
  ---------------------------------------------------------------
  [0.9, 1.0]        323      91.6%       200      82.0%
  [0.7, 0.9)         27      85.2%        79      49.4%
  [0.5, 0.7)         28      64.3%        52      36.5%
  [0.0, 0.5)         22      63.6%        69      29.0%

For comparison, the previous model's logprob "confidence" put 348 of 400 news
items at or above 0.9 and was right on 68% of them.


ESCALATION (paid Smart tier)

Only the items Jev put under 0.7 confidence are re-asked. What matters is how a
second model does on exactly those, not overall.

                                emotion, 122 uncertain    news, 49 uncertain
  model                          acc      -> whole set     acc    -> whole set
  ------------------------------------------------------------------------------
  jev alone                     36.9%        61.8%        65.3%      87.5%
  gemini-3.8-flash  (smart)     43.4%        63.7%        85.7%      90.0%
  qwen3.8-flash                 36.1%        61.5%        79.6%      89.2%
  qwen3.7-flash                 ~37%         61.0%        ~66%       87.7%
  deepseek-v4-flash             36.9%        61.8%        34.7%      83.8%
  mercury-2.5                   26.2%        58.5%        38.8%      84.3%
  claude-fable-5.1              71.3%        72.3%        91.8%      90.7%
  gpt-6-astra                   54.9%        67.2%        69.4%      88.0%

Most cheap models are no better than Jev on the cases Jev finds hard; the
frontier models are, at about $2 per thousand escalations. The smart tier
calls gemini-3.8-flash, the fast model that helped on both sets: about $0.70
per thousand escalated items, 2.3 seconds each.


MULTI LABEL

Seven hand-written tasks, 12 to 50 labels each, 3 runs. Macro P/R/F1.

  configuration                          P      R      F1     latency   $/1k
  --------------------------------------------------------------------------
  jev, one yes/no per label, >= 0.7    0.81   0.99   0.887     232ms   0.053
  ling-3.0 sweep + second pass          0.90   0.74   0.799   1,538ms   0.008
  mercury-2.5 sweep + second pass       0.92   0.72   0.797     945ms   0.038
  granite-4.0 sweep + second pass       0.71   0.46   0.546   1,575ms   0.017
  jev candidates re-judged by qwen3.7   0.43 (parse failures) 23,000ms

Read eval/README.md before quoting these: n=7, one annotator, no held-out
split. Gaps of 0.03 are noise; the gaps above are not.


THROUGHPUT

Twelve concurrent requests of 300 inputs each against the decision model:
3,600 classifications in 2.7 seconds wall clock, no throttling. A single
request of 1,000 short inputs returns in about 1.5 seconds.


CAVEATS

Public benchmarks are likely present in training data, so treat the accuracy
figures as optimistic. Use them to rank the models; they will not predict what
you see on your own task. The calibration table is the one to trust, because it
says how much to believe a given answer.

If you want help measuring your own data, the offer of a call stands:
https://cal.com/michaelsf/coffee


Built by @michael_chomsky — https://x.com/michael_chomsky
`;
