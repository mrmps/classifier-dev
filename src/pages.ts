import { SHARING_DESCRIPTION } from "./training-data";
import { SCRAPE_PRICE } from "./scrape";
/**
 * The pages that are not the API reference: who runs this, how to reach them,
 * what is logged, what it costs, where developers and agents start, and how to
 * plug the MCP server into Claude, ChatGPT, Codex and Cursor.
 *
 * Same convention as DOCS: plain text with UPPERCASE headings, rendered to HTML
 * for browsers and to Markdown for Accept: text/markdown, so `curl` sees the
 * canonical document and nothing can drift between the three.
 */

import { GEMINI_RETAIL, LIQUID_RETAIL, CLASSIFIER_LONG_MAX_QUESTIONS, CLASSIFIER_LONG_PRICE_USD } from "./lib/classification-pricing";
import { MODEL_GUIDE, MEDIA_DIRECTORY, CLASSIFIER_LONG_DOC, SPENDING_LIMITS, URL_CLASSIFICATION } from "./docs";
import { SITE, SITE_UPDATED } from "./wellknown";
import { codeLang } from "./ui";
import { BILLING_PLANS, formatCreditsUsd } from "./lib/billing";
import { INPUT_PRICE_PER_MILLION, ESCALATION_PRICE_PER_THOUSAND, LONG_CONTEXT_PRICING } from "./lib/classification-pricing";
import { LONG_CONTEXT_JOB_MAX_TOKENS } from "./long-context";

export const MCP_SETUP = `classifier.dev MCP

Use classifier.dev inside ChatGPT, Claude, Claude Code, Codex, Cursor, Muse
Code, Gemini CLI, Grok Build and other agents. Two stateless Streamable HTTP
servers are available for public, keyless use:

  https://classifier.dev/mcp         tools: classify_texts, classify_dimensions, classify_multi_label,
                                     count_labels, review_uncertain
  https://classifier.dev/mcp/docs    tools: list_docs, read_doc, search_docs,
                                     get_examples

QUICK INSTALL FOR CODING CLIENTS

  Neon add-mcp detects supported clients and writes their MCP configuration.
  Run these in your project and select the same clients for both servers:

    npx add-mcp@2.4.1 https://classifier.dev/mcp --name classifier
    npx add-mcp@2.4.1 https://classifier.dev/mcp/docs --name classifier-docs

  This installs tools in Claude Code, Codex, Cursor, VS Code/Copilot, Gemini
  CLI, Grok Build, Windsurf, Cline, Goose, Kiro, OpenCode, Zed and other
  supported clients. It does not install cloud apps or the bundled skill.
  Inspect the proposed scope before confirming: selecting a global-only client
  makes every selected install global. Use the native Gemini bundle below.
  Choose either MCP setup or a plugin in each client to avoid duplicate tools.
  Source and supported clients: https://github.com/neon-solutions/add-mcp

  For plugins with the bulk-classify skill, clone the repository and run:

    npm run package:plugins

  This produces separate Claude, Codex, Muse Code, Gemini CLI and portable
  Agent Plugins bundles under dist/plugins. Install instructions and downloads:
  https://github.com/mrmps/classifier-dev/tree/main/plugins/classifier

  Classification requests are retained for training and operator review by
  default. Set share_data: false in tool arguments to opt out. The plugin
  skill explains this choice. See https://classifier.dev/privacy.


WORKSPACE CONNECTIONS

  To attribute classification requests to your workspace, use a workspace API
  key in the Authorization: Bearer header on /mcp. The Default key and named
  keys work with both the API and MCP. Manage them at /app/keys; client-specific
  setup is at /app/agents. Smart requires paid workspace balance or an active
  paid subscription. The keyless examples below use public Fast limits and
  do not appear in your workspace's activity or usage.

  For workspace setup in Claude Code:

    claude mcp add --transport http classifier https://classifier.dev/mcp --header "Authorization: Bearer YOUR_API_KEY"

  For Codex, set CLASSIFIER_API_KEY securely in the environment, then run:

    codex mcp add classifier --url https://classifier.dev/mcp --bearer-token-env-var CLASSIFIER_API_KEY

  For Cursor, set CLASSIFIER_API_KEY in the environment inherited by Cursor:

    {"mcpServers": {"classifier": {"url": "https://classifier.dev/mcp", "headers": {"Authorization": "Bearer \${env:CLASSIFIER_API_KEY}"}}}}

  Hosted OAuth connections to your workspace are not available yet. The
  ChatGPT and Claude app instructions below connect to the public service.

Server card: https://classifier.dev/.well-known/mcp/server-card.json
  (also at https://classifier.dev/mcp/server-card; the docs server's at
  https://classifier.dev/mcp/docs/server-card)
  Registry: listed in the official MCP registry as dev.classifier/classifier —
  https://registry.modelcontextprotocol.io/v0/servers?search=dev.classifier


CLAUDE APP AND CLAUDE DESKTOP

  Pro and Max: Customize > Connectors > "+" > Add custom connector. Paste
  https://classifier.dev/mcp as the remote MCP server URL, leave the OAuth
  fields empty, click Add. Then in any chat open the "+" menu > Connectors and
  switch classifier.dev on.

  Team and Enterprise: an Owner adds it first under Organization settings >
  Connectors > Add > Custom > Web, same URL; members then find it under
  Customize > Connectors and click Connect.

  The docs server works the same way with https://classifier.dev/mcp/docs.


CLAUDE CODE

    claude mcp add --transport http classifier https://classifier.dev/mcp
    claude mcp add --transport http classifier-docs https://classifier.dev/mcp/docs

  Or in .mcp.json at the root of a project, so the whole team gets it:

    {"mcpServers": {"classifier": {"type": "http", "url": "https://classifier.dev/mcp"}}}

  Or as a plugin, which adds both servers and the bulk-classify skill at once:

    claude plugin marketplace add mrmps/classifier-dev
    claude plugin install classifier@classifier-dev


CHATGPT

  Turn on developer mode: Settings > Security and login > Developer mode.
  Then Settings > Apps & Connectors (or the "+" in the composer) > Create,
  name it classifier, URL https://classifier.dev/mcp, authentication
  "No Authentication", and create. It appears under Drafts; toggle its tools
  on. In a chat pick Developer mode from the "+" menu and select the app.

  Classification tools declare their data-sharing and external-service side
  effects; the host controls approval prompts. This server exposes classification
  tools, not the search/fetch interface used by deep-research connectors.


CODEX

    codex mcp add classifier --url https://classifier.dev/mcp

  Or as a plugin, with the skill included:

    codex plugin marketplace add https://github.com/mrmps/classifier-dev
    codex plugin add classifier@classifier-dev

  Or in ~/.codex/config.toml:

    [mcp_servers.classifier]
    url = "https://classifier.dev/mcp"


MUSE CODE

  From the cloned repository, build and install the native Muse Code bundle:

    npm run package:plugins
    export MUSE_EXPERIMENTAL_PLUGINS=1
    muse plugins install ./dist/plugins/muse/classifier --scope user
    muse plugins approve classifier

  Restart Muse Code and check /mcp. Install the generated directory: Muse
  rejects plugin folders containing multiple supported manifests.


GEMINI CLI

  After npm run package:plugins in the cloned repository:

    gemini extensions install ./dist/plugins/gemini/classifier

  Restart Gemini CLI and check /mcp and /skills. Both servers use httpUrl for
  Streamable HTTP, and the extension includes the shared bulk-classify skill.


GROK BUILD AND GROK BOT

  Grok Build reads Claude-compatible plugins. After packaging, run:

    grok --plugin-dir ./dist/plugins/claude/classifier

  Grok Bot is hosted and uses Cursor's plugin infrastructure. Its Connect apps
  screen installs directory or team-available connectors. The local CLI bundle
  does not install into Grok Bot. Our hosted MCP endpoint and plugin package
  are prepared for submission; listing requires platform review or team setup.
  https://cursor.com/help/grok-bot/connect-plugins


MUSE APP

  The consumer Muse app uses connectors separately from Muse Code plugins.
  Ask Muse to create a custom connector using these public API resources:

    https://classifier.dev/openapi.json
    https://classifier.dev/skill.md

  Use synthetic data and share_data: false for the first request. Confirm a
  successful classification before treating the connector as ready. Public
  directory distribution requires review at https://muse.ai/platform.


CURSOR, VS CODE, WINDSURF, GOOSE, ANYTHING ELSE

  Cursor also accepts the portable Agent Plugins bundle: copy
  dist/plugins/portable/classifier into ~/.cursor/plugins/local/classifier
  after packaging, then reload Cursor and inspect Customize. Local imports
  may be disabled by team policy. Review an existing folder before replacing it.

  For clients with Streamable HTTP support, the usual MCP JSON:

    {"mcpServers": {"classifier": {"url": "https://classifier.dev/mcp"}}}

  Cursor: Settings > MCP > Add new global MCP server, or .cursor/mcp.json.
  VS Code: .vscode/mcp.json with {"servers": {"classifier": {"type": "http", "url": "https://classifier.dev/mcp"}}}.


TRY IT BY HAND

    curl https://classifier.dev/mcp -H 'content-type: application/json' \\
      -H 'accept: application/json, text/event-stream' \\
      -d '{"jsonrpc": "2.0", "id": 1, "method": "tools/list"}'

    curl https://classifier.dev/mcp -H 'content-type: application/json' \\
      -H 'accept: application/json, text/event-stream' \\
      -d '{
        "jsonrpc": "2.0", "id": 2, "method": "tools/call",
        "params": {
          "name": "classify_texts",
          "arguments": {
            "inputs": ["Win a free iPhone", "Lunch at 1?"],
            "labels": ["spam", "not spam"]
          }
        }
      }'

  Or with the official inspector: npx @modelcontextprotocol/inspector --cli https://classifier.dev/mcp --method tools/list


WHAT THE TOOLS DO

  classify_texts        one label per text, with confidence when available; up to 1,000 texts
  classify_dimensions   one decision per named dimension, with per-field confidence
  classify_multi_label  every label that applies per text, a score per label
  count_labels          just the histogram — how many texts landed on each label
  review_uncertain      only the texts the model was unsure about, with the runner-up label

  Confidence can be null when the model does not provide a score. All five
  classification tools are neither read-only nor idempotent: calls consume
  quota or billed usage and retain training data unless share_data is false.
  They return both text and structuredContent. Errors from the API come back as a
  tool result with isError, so the model can read the message and try again;
  malformed arguments are JSON-RPC -32602 with the problem spelled out.


PROTOCOL NOTES

  Streamable HTTP per the 2025-11-25 specification, negotiating down to
  2025-03-26. Stateless: no Mcp-Session-Id, every POST stands alone, GET
  answers 405 because there is no server-initiated stream. Batched JSON-RPC
  arrays are accepted. Same per-IP limits as the REST API; a 429 carries
  Retry-After. Source: https://github.com/mrmps/classifier-dev/blob/main/src/mcp.ts
`;

export const DEVELOPERS = `classifier.dev developers

Classify text, agent traces and files with your own labels.
Try your first request without an API key.

QUICKSTART

  Send two support messages and the labels you want to choose from.

    curl https://classifier.dev/v1/classify \\
      -H 'Content-Type: application/json' \\
      -d '{
        "inputs": [
          "Checkout button is broken",
          "Love the dark mode"
        ],
        "labels": ["bug", "praise"],
        "share_data": false
      }'

  Results follow the input order. This example shows just the labels.

    {
      "results": [
        {"label": "bug"},
        {"label": "praise"}
      ]
    }

  Read \`results[0].label\` for the checkout message and \`results[1].label\`
  for the dark mode message. Check \`confidence\` and per-label \`scores\`
  before routing a message automatically. Both fields can be null.
  Test your threshold on examples you have labeled yourself.

  This request opts out of training. By default, synchronous text requests
  and results are retained for training and operator review. Keep
  \`"share_data": false\` or send \`X-Classifier-Share-Data: false\` to opt out.
  See https://classifier.dev/privacy for details.


${MODEL_GUIDE}


CHOOSE AN ENDPOINT

  What you have                        Send it to            Guide
  -------------------------------------------------------------------------------
  One text or a batch                  POST /v1/classify     https://classifier.dev/developers#examples
  Agent messages and tool output       POST /v1/systemone    https://classifier.dev/developers#trace-classification
  Agent history with files or images   POST /v1/traces       https://classifier.dev/developers#traces-with-files
  Text or JSON needing cited answers   POST /v1/systemone    https://classifier.dev/developers#classifier-long
  A long text document                 POST /v1/classify     https://classifier.dev/developers#long-context
  A public web page                    POST /v1/classify     https://classifier.dev/developers#scrape-and-classify-a-url
  Images, audio or video               POST /v1/systemone    https://classifier.dev/developers#images-audio-and-video
  A folder of media files              CLI or SDK            https://classifier.dev/developers#classify-a-directory

  Choose \`inputs\` for a separate result per item. Keep related events in
  one trace when the answer depends on what happened across several steps.
  For example, a failed test run followed by a successful retry can change
  the outcome of the whole session.

  For paid requests, set \`CLASSIFIER_API_KEY\` in your server environment.
  See https://classifier.dev/developers#authentication for setup and
  https://classifier.dev/developers#keys-and-limits for costs and quotas.


EXAMPLES

  For one decision per text, send \`input\` for one string or \`inputs\` for
  up to 1,000. Supply 2 to 100 distinct labels. Add \`instructions\` to
  explain ambiguous labels or an \`unknown\` label for insufficient evidence.

  JavaScript with fetch in Node.js 18+, Bun or a browser

    const res = await fetch("https://classifier.dev/v1/classify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        input: "You billed me twice.",
        labels: ["billing", "technical", "unknown"],
        share_data: false
      })
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    console.log(body.results[0].label);

  To assign a team and a priority independently, send \`dimensions\` in
  place of \`labels\`. Read \`results[0].dimensions.team.label\` and
  \`results[0].dimensions.priority.label\`. Each field counts as one
  decision per input. You can request up to 20 fields and 1,000 decisions.

  curl:

    curl https://classifier.dev/v1/classify \\
      -H 'Content-Type: application/json' \\
      -d '{
        "input": "You billed me twice.",
        "dimensions": {
          "team": ["billing", "technical"],
          "priority": {
            "labels": ["urgent", "normal"],
            "instructions": "Treat duplicate charges as urgent."
          }
        },
        "share_data": false
      }'

  To apply several tags from the same list, use \`multi\`. The default
  model returns labels scoring at least 0.7 in descending score order.
  \`max_labels\` caps the count. Read \`results[0].labels\`, which can be
  empty. Multi-label results omit the singular \`label\` and \`confidence\`.

    curl https://classifier.dev/v1/classify \\
      -H 'Content-Type: application/json' \\
      -d '{
        "input": "The checkout page charged me twice.",
        "labels": ["checkout", "billing", "login"],
        "multi": true,
        "max_labels": 2,
        "share_data": false
      }'

  For a quick check with public text, a GET request returns the label
  alone. Use \`+\` for spaces and \`?verbose=1\` for JSON. URLs can appear
  in browser history and server logs.

    curl https://classifier.dev/spam,not+spam/Win+a+free+iPhone
    spam

  More examples for Python, Go, the TypeSafe SDK and the CLI are under
  https://classifier.dev/developers#surfaces.


${CLASSIFIER_LONG_DOC}

LONG CONTEXT

  For a single decision over a long UTF-8 text file, upload the file once.
  Large document jobs support up to ${LONG_CONTEXT_JOB_MAX_TOKENS.toLocaleString("en-US")} tokens and 100 MB per request.
  Use a funded workspace key. For a PDF or an Office file that also contains
  visual evidence, use https://classifier.dev/developers#traces-with-files.

    curl 'https://classifier.dev/v1/classify?labels=renewing,not-renewing,unclear' \\
      -H "Authorization: Bearer $CLASSIFIER_API_KEY" \\
      -H 'Content-Type: text/plain' \\
      -H 'Prefer: respond-async' \\
      --data-binary @document.txt

  The server returns HTTP 202. Copy \`status_url\` from the response into
  \`STATUS_URL\` and poll with the same key. Wait for the interval in
  \`Retry-After\` between checks.

    curl "$STATUS_URL" -H "Authorization: Bearer $CLASSIFIER_API_KEY"

  When \`status\` is \`finished\`, read \`result.results[0].label\`. If the job
  fails, inspect \`error\`. Cancel unfinished work with
  \`POST /v1/long-context/jobs/{id}/cancel\`. Jobs expire after 24 hours.
  Source text is stored privately while queued and deleted as it is screened.
  Failure, cancellation and expiry release the hold on unfinished work.

  You can also send JSON with one \`input\` and \`labels\`. The server starts a
  job automatically above the synchronous size limits. Use the header
  \`Prefer: respond-async\` to request a job for a smaller document.
  If you prefer to wait in the terminal, the repository CLI handles polling.

    node cli/classify.js renewing,not-renewing,unclear --document document.txt --json

  With the default model, Jev, text over 32,000 characters uses paid
  long-context processing on the Fast tier. Synchronous JSON accepts up to
  20 documents, 250,000 original cl100k_base tokens in total, 32 decisions
  and 1 MB per request. Count one decision per document per dimension or,
  in multi-label mode, per label. A continuous run of whitespace or
  non-whitespace may contain up to 8,192 UTF-16 code units.

  If the synchronous inputs and questions fit, Jev reads them in full.
  Otherwise the service screens chunks for relevant, conflicting or
  uncertain evidence. The final decision uses selected passages in source
  order, up to 20,000 tokens. Inspect \`usage.long_context.omitted_chunks\`
  to see how much eligible evidence was left out. No usable evidence
  returns \`422 long_context_no_evidence\` without charge.

  Both paths cost $${(LONG_CONTEXT_PRICING.inputNanodollars / 1000).toFixed(3)} per million original tokens, counted once per
  document. A job reserves the actual price after upload and settles on
  success. The legacy \`chunklaya\` model requires explicit selection.


${URL_CLASSIFICATION}


IMAGES AUDIO AND VIDEO

  Use the System One API to answer up to eight questions about one media
  file. This Node.js example sends a screenshot and reads \`answers.page\`.
  Run it as an ES module with a local \`checkout.png\` and a funded workspace key.

    import { readFile } from "node:fs/promises";
    const image = await readFile("checkout.png", "base64");
    const res = await fetch("https://classifier.dev/v1/systemone", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + process.env.CLASSIFIER_API_KEY
      },
      body: JSON.stringify({
        media: ["data:image/png;base64," + image],
        questions: {
          page: {
            type: "choice",
            instructions: "What does the checkout page show?",
            criteria: { success: null, error: null, unclear: null }
          }
        }
      })
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    console.log(body.answers.page.choice, body.answers.page.confidence);

  For audio or video, replace the filename, MIME type and question.
  For example, use \`audio/mpeg\` for MP3 or \`video/mp4\` for MP4. To
  compare two images, replace \`media\` with \`images\` containing both data
  URLs. Add optional context in \`state\`. The service reads inline base64
  data URLs only. Keep the whole JSON body within 1 MB and a single
  \`media\` data URL within 900,000 characters.

  For independent decisions across many files, use the directory tools
  below. If the files explain events in a session, send them together
  via https://classifier.dev/developers#trace-classification.


${MEDIA_DIRECTORY}


AUTHENTICATION

  The Fast tier works without a key for ordinary text. To use a workspace,
  sign up at https://classifier.dev/auth/sign-up and create a key at
  https://classifier.dev/app/keys. Store the \`classifier_agent_\` key in
  \`CLASSIFIER_API_KEY\` on the server. Keep it out of browser code and URLs.

  Send Authorization: Bearer <key> on REST or MCP. Check your workspace
  key without running a classification. HTTP 200 returns the balance.
  If you get HTTP 401, check the key and its Bearer prefix.

    curl -i https://classifier.dev/v1/account/balance \\
      -H "Authorization: Bearer $CLASSIFIER_API_KEY"

  The CLI accepts \`--api-key\`, \`CLASSIFY_API_KEY\` or \`CLASSIFIER_API_KEY\`.
  Partner keys remain supported. See https://classifier.dev/auth.md.

  A funded workspace has paid balance or an active paid subscription.
  Signup credit alone does not unlock Smart, long documents, Classifier
  Long or URL scraping.


KEYS AND LIMITS

  A batch of 100 texts with two dimensions uses 200 classifications.
  System One counts each named question. The whole batch must fit the
  remaining quota. These are the standard limits before sharing bonuses.

  Access                   Per minute    Per day
  ---------------------------------------------------
  Free Fast per IP         3,000         20,000
  Pro Fast per workspace   30,000        200,000
  Pro Smart per workspace  2,000         20,000

  All keys and agents in a workspace share its allowance. Anonymous users
  also share a limit of 5,000 per minute and 50,000 per day for each label
  set. Sharing eligible requests for training doubles classification
  quotas. Size and spending caps still apply. Check \`RateLimit-Limit\`,
  \`RateLimit-Policy\` and \`RateLimit-Remaining\` for the current allowance.

  Workspace charges depend on what the model reads and which features
  you use. See https://classifier.dev/pricing for all plans.

  Work                          Price
  ------------------------------------------------------------------------
  Standard text                 $${INPUT_PRICE_PER_MILLION.toFixed(3)} per million input tokens
  Smart review                  Add $${ESCALATION_PRICE_PER_THOUSAND.toFixed(2)} per 1,000 escalations
  Long document                 $${(LONG_CONTEXT_PRICING.inputNanodollars / 1000).toFixed(3)} per million original tokens
  Agent trace with questions    $${CLASSIFIER_LONG_PRICE_USD} per successful request
  Media                         $${LIQUID_RETAIL.toFixed(6)} for Liquid and $${GEMINI_RETAIL.toFixed(6)} for Gemini per million input tokens
  Trace with attachments        Sum of successful text and media calls
  Public URL                    $${SCRAPE_PRICE} per billed scrape plus classification

  With \`"tier": "smart"\`, uncertain single-label decisions can go to a
  reasoning model for review. Escalated results have \`escalated: true\`
  and null confidence and scores. Use Smart with \`POST /v1/classify\` or
  MCP. System One uses Fast.

  For workspace System One requests, keep \`x-request-id\` for support.
  \`x-billing-status\` can be pending, settled, refunded or review. Check
  \`x-usage-cost-usd\` and \`x-billed-input-tokens\` on success. Classifier
  Long reports zero billed tokens because it has a flat request price.


${SPENDING_LIMITS}


SANDBOX

  \`POST /v1/sandbox/classify\` runs real inference and uses the same keys,
  quotas and billing as synchronous text classification. Start with a
  small batch of public examples. Set \`"share_data": false\` to opt out of
  training. The service still records usage and billing metadata.


ERRORS

  Check the HTTP status before reading results. For \`POST /v1/classify\`,
  handle the stable \`code\` field and show \`error\` to the caller.

    {"error": "Provide at least 2 labels.", "code": "too_few_labels"}

  Status    What to do
  -------------------------------------------------------------------------------
  400       Correct the input, labels, model or tier before resubmitting.
  401       Check for an invalid key or a missing Bearer header.
  402       Reduce the request size or fund the workspace. Read \`action\` and \`retryable\`.
  403       Replace an inactive key or use a funded key for proxy traffic.
  404       Check the path or job ID.
  409       A duplicate request may already have run. Check the original request ID.
  413       Check the encoded body size, including base64 and JSON.
  422       For \`long_context_no_evidence\`, revise the question or source. No charge.
  429       Wait for \`Retry-After\` before submitting more work.
  451       The provider refused the request for legal reasons. Do not retry.
  502, 503  Check billing and retry guidance before retrying with backoff.

  Common validation codes include \`no_input\`, \`empty_input\`, \`bad_json\`,
  \`too_few_labels\`, \`too_many_labels\`, \`duplicate_labels\`, \`empty_label\`,
  \`too_many_inputs\`, \`input_too_long\` and \`bad_tier\`. For long documents,
  \`long_context_too_large\` indicates a size limit and \`long_context_input\`
  indicates invalid content. See \`components.schemas.Error\` in
  https://classifier.dev/openapi.json for the full list.

  A failed trace can include billable calls. A successful scrape can also
  incur a charge if classification fails. Inspect the response before
  retrying either request. For document jobs, poll the existing job.

  GET errors are plain text unless you ask for JSON with \`?verbose=1\` or
  \`Accept: application/json\`. System One preserves TypeSafe error bodies
  and headers including \`x-typesafe-request-id\`, \`Retry-After\` and
  \`Retry-After-Ms\`.


SURFACES

  To label a text file from the shell, put one message on each line.

    npx classifier-dev bug,praise,feature < feedback.txt

  For a global install, run \`npm i -g classifier-dev\` and use \`classify\`.
  The Node package also exports \`classifyDirectory\` for media folders.

  Install the Python SDK from its release tag with Git and pip.

    pip install "classifier-dev @ git+https://github.com/mrmps/classifier-dev.git@python-v0.3.0#subdirectory=sdk/python"

    from classifier_dev import classify
    texts = ["Checkout failed", "Love the dark mode"]
    for result in classify(texts, ["bug", "praise"]):
        print(result.label, result.confidence)

  Install the Go package in a module. See
  https://pkg.go.dev/github.com/mrmps/classifier-dev/sdk/go for the client API.

    go get github.com/mrmps/classifier-dev/sdk/go

    package main
    import (
        "context"
        "fmt"
        "github.com/mrmps/classifier-dev/sdk/go"
    )
    func main() {
        texts := []string{"Checkout failed", "Love the dark mode"}
        labels := []string{"bug", "praise"}
        results, err := classifier.Classify(context.Background(), texts, labels)
        if err != nil { panic(err) }
        for _, result := range results { fmt.Println(result.Label) }
    }

  Existing TypeSafe SDK users can change the API root to
  https://classifier.dev and keep the same call shape. Install
  \`@typesafe-ai/sdk\` for JavaScript or \`typesafe-sdk\` for Python.
  Supply a classifier.dev workspace key or the literal \`unused\` for
  anonymous Fast requests. Keep TypeSafe credentials out of this client.
  The service never forwards caller credentials to TypeSafe.

    import { choice, TypeSafeClient } from "@typesafe-ai/sdk";
    const client = new TypeSafeClient({
      apiKey: process.env.CLASSIFIER_API_KEY ?? "unused",
      baseURL: "https://classifier.dev"
    });
    const { answers } = await client.systemOne({
      state: "You billed me twice.",
      questions: {
        team: choice("Which team?", { billing: null, technical: null })
      }
    });
    console.log(answers.team.choice);

  To add classification to an agent, follow the setup guide for Claude,
  ChatGPT, Codex and Cursor at https://classifier.dev/mcp-setup.

  MCP tools        https://classifier.dev/mcp
  MCP docs         https://classifier.dev/mcp/docs
  Agent skill      \`npx skills add https://classifier.dev\`
  Agent feedback   https://classifier.dev/.well-known/agent-feedback.json
  Agent index      https://classifier.dev/llms.txt
  Discovery        /.well-known/ard.json, /.well-known/mcp/server-card.json,
                   /.well-known/agent-card.json, /.well-known/api-catalog, /sitemap.xml


ENDPOINTS

  Send requests to https://classifier.dev. For complete request and response
  schemas, see https://classifier.dev/openapi.json. To search the reference
  from a terminal, replace \`dimensions\` with any topic.

    curl 'https://classifier.dev/v1/docs?q=dimensions'

  Method  Path                             Purpose
  ---------------------------------------------------------------------------------
  POST    /v1/classify                     Text, URL or whole document
  POST    /                                Current major version of /v1/classify
  POST    /v1/classify/batch               Synchronous text batches
  POST    /v1/traces                       Trace, attachments and choice questions
  POST    /v1/systemone                    Typed questions on text, JSON or media
  GET     /v1/account/balance              Verify a workspace key and read its balance
  GET     /v1/models                       Public System One model aliases
  GET     /v1/long-context/jobs/{id}/status  Document progress and final result
  POST    /v1/long-context/jobs/{id}/cancel  Cancel unfinished work
  POST    /v1/sandbox/classify             Synchronous classification with real billing
  POST    /v1/market/compare               Compare options with a simulated audience
  GET     /{labels}/{text}                 One label as plain text
  GET     /?labels=&text=                  The same request using query parameters
  GET     /v1/health                       Service status and version
  GET     /v1/docs                         Searchable documentation sections
  GET     /api                             Machine-readable index, also /?mode=agent
  GET     /openapi.json                    OpenAPI 3.1 specification
  POST    /mcp                             MCP tools over Streamable HTTP
  POST    /mcp/docs                        MCP documentation server
  POST    /api/v1/feedback                 Structured report and optional evidence
  POST    /api/v1/observations             Brief category and summary
  GET     /api/v1/receipts/{id}            Report delivery status
  GET     /api/v1/policy                   Feedback categories, evidence and limits

  Both GET https://classifier.dev/{labels}/{text} and the query form accept
  \`Accept: application/json\` for a structured response. The batch alias
  accepts synchronous requests only. Use \`/v1/classify\` for document jobs.


VERSIONING

  Pin \`POST /v1/classify\` for v1. The bare \`POST /\` tracks the current
  major version. Within a major version, clients should tolerate new
  response fields. Breaking changes ship alongside v1 with \`Deprecation\`
  and \`Sunset\` headers at least six months before removal. Read
  \`x-api-version\` to check the version that handled a request.

  Keep the response and request ID for each paid operation. Reusing an
  admitted \`Idempotency-Key\` for synchronous classification returns
  \`409 duplicate_request\`. Document uploads accept a UUID key and return
  the same job on replay. A new key starts new billable work.


COMING SOON

  Private inference with end-to-end encryption is in development. To
  discuss requirements, book a call at ${SITE.author.cal} or email ${SITE.email}.


SOURCE AND SUPPORT

  Browse the Worker, CLI and evaluation code or open an issue at
  https://github.com/mrmps/classifier-dev. Include the request ID and
  a redacted example. Keep API keys and private inputs out of reports.

  Accuracy and cost    https://classifier.dev/benchmark
  Python source        https://github.com/mrmps/classifier-dev/tree/python-v0.3.0/sdk/python
  Schedule a call      https://cal.com/michaelsf/coffee
  Contact              https://x.com/michael_chomsky
`;

export const PRICING = `classifier.dev pricing

Try classifier.dev without an API key, account or card. Create a workspace when
you want usage credits, named API keys, shared billing and usage by connection.
Every plan includes Fast classification through REST, MCP and the CLI.
Smart requires paid workspace balance or an active paid subscription.

Trace classification costs $${CLASSIFIER_LONG_PRICE_USD} per successful request for up to
${CLASSIFIER_LONG_MAX_QUESTIONS} questions on one session. Requires a funded workspace.
See https://classifier.dev/developers#trace-classification for the trace example.

URL scraping costs $${(SCRAPE_PRICE * 1000).toFixed(2)}/1,000 provider-billed requests plus normal
classification. Markdown and HTML are included on request at no extra cost.
Requires funded access and enough balance for the up-front reservation.
Successful scrapes remain billable if classification fails; errors disclose
any retained scrape charge. See https://classifier.dev/developers.


FREE

  Price                    $0
  Public access            no account; 3,000 fast/minute and 20,000/day per IP
  Workspace credit         ${formatCreditsUsd(BILLING_PLANS.free.includedCredits)} once at personal signup
  Workspace seats          ${BILLING_PLANS.free.seatLimit}
  Get started              https://classifier.dev/auth/sign-up

  A classification is one text against one label set; 1,000 texts in one
  request are 1,000 classifications. Multi-label counts once per text, not per
  label.

  Free provider spending is capped at $0.01 per request, $0.50 per IP network
  per UTC day and $100 across everyone per UTC day. Up to four free requests
  may run at once per IP and IPv6 addresses share a /64 allowance. Large inputs
  or batches need a funded key.
  Free access pauses when the shared pool or verification capacity is spent;
  anonymous proxy networks require a funded key. Signup credit uses these
  same free limits. Synchronous requests allow 1 MB by default. Funded
  workspaces can send 16 MiB to classifier-long or upload a whole Jev
  document of up to 10M tokens and 100 MB.


PRO

  Price                    $${BILLING_PLANS.pro.priceCents / 100}/month
  Included usage           ${formatCreditsUsd(BILLING_PLANS.pro.includedCredits)} each month
  Workspace seats          ${BILLING_PLANS.pro.seatLimit}
  Rate limits              10x Free, shared across workspace keys and agents
  Billing                  https://classifier.dev/app/plans

  Usage is charged to the workspace balance at the published input-token and escalation prices.
  Smart costs the same as Fast when no escalation is needed. A paid request
  admitted with a positive available balance can finish and leave a negative
  balance. New requests stop at zero or below until funds are added.


SCALE

  Price                    $${BILLING_PLANS.scale.priceCents / 100}/month
  Included usage           ${formatCreditsUsd(BILLING_PLANS.scale.includedCredits)} each month
  Workspace seats          unlimited
  Rate limits              100x Free, shared across workspace keys and agents
  Billing                  https://classifier.dev/app/plans

  The same metered prices as Pro with ten times the monthly allowance and
  rate limits sized for production traffic.


  Funded workspaces skip the shared free pool and proxy checks. Each request
  has a default $10 provider-cost ceiling. Its maximum customer charge is held
  atomically before inference, so concurrent keys cannot repeatedly overdraw.
  Unused reservations are released after inference; missing input-token
  measurements remain held for billing review. If further Smart reviews cannot
  fit the provider ceiling, completed classifications are returned with
  escalation_failed; only successful reviews are billed.


ENTERPRISE

  Price                    by arrangement
  For                      more capacity, private infrastructure or a contract
  How                      email ${SITE.email} or book https://cal.com/michaelsf/coffee

  Dedicated deployment     the service in your own cloud account: AWS, GCP
                           or another
  Private inference        end-to-end encrypted, so the texts are readable
                           only inside your deployment
  Higher accuracy          a model tuned to your labels and your data
  Lower latency            served closer to your traffic, on capacity that
                           is yours

  Ask by email, ${SITE.email}, or book a call at
  https://cal.com/michaelsf/coffee. Say which of the four you need and
  roughly how many classifications a day; the answer comes back with a
  price, and the accuracy or latency you are buying is measured on your
  own data before you commit.

PAY AS YOU GO

  Top-ups                  $5 to $1,000 per purchase, whole dollars
  Auto recharge            optional; charges the saved payment method when
                           the balance falls below your threshold, with an
                           optional calendar-month maximum
  Where                    https://classifier.dev/app/credits

  Purchased funds unlock Smart, never expire, and are spent after any
  included plan allowance. Balances update after payment is confirmed.


USAGE PRICES

  Media requests         $${LIQUID_RETAIL.toFixed(6)} for Liquid and $${GEMINI_RETAIL.toFixed(6)} for Gemini per million input tokens, including questions and state
  Text input tokens      $${INPUT_PRICE_PER_MILLION.toFixed(3)} per million
  Smart escalations      +$${ESCALATION_PRICE_PER_THOUSAND.toFixed(2)} per 1,000

  Smart starts with Fast and reviews uncertain answers. You pay extra only
  for successful Smart escalations. No escalation means no extra charge.
  1 million input tokens with 50 Smart escalations cost $0.142.

  Output tokens are free. Input usage includes text, labels and instructions
  processed by the base classifier. Retries, fallback routing and Smart model
  tokens add no separate charges. Paid requests already admitted can finish and
  leave a negative balance. New requests require a positive available balance.

  Jev long context costs $${(LONG_CONTEXT_PRICING.inputNanodollars / 1000).toFixed(3)} per million original context tokens, counted
  with cl100k_base once per input across the request: 2 × Jev's $${INPUT_PRICE_PER_MILLION.toFixed(3)} rate.
  Dimensions do not multiply this price; actual screening and final-call
  usage do not change it. A request with 250,000 original context tokens costs
  $${(250000 * LONG_CONTEXT_PRICING.inputNanodollars / 1e9).toFixed(3)}. No eligible evidence returns 422 long_context_no_evidence, no charge.
  Requires paid balance or an active paid subscription; free signup credit
  and anonymous access do not qualify. Fast only, up to 20 documents and 32
  decisions, within the synchronous 250,000-token and 1 MB limits. For one
  whole document, POST /v1/classify accepts up to 10M tokens and 100 MB in one
  upload and returns 202 with a status_url. No client splitting is needed.
  The exact document price is reserved after upload; 10M tokens costs $0.84.
  Failed or canceled jobs are refunded. Final Jev uses
  selected evidence; eligible chunks can be omitted when its budget fills.


INCLUDED ON EVERY PLAN

  Fast classification with your own labels through REST, MCP or the CLI.
  Public requests use the public limits when no workspace key is sent;
  workspace keys charge the workspace balance. Every response reports its
  applicable rate limit and a 429 says how long to wait.


RATE LIMITS

  Free Fast                    3,000/minute and 20,000/day
  Pro / pay as you go Fast     30,000/minute and 200,000/day
  Pro / pay as you go Smart    2,000/minute and 20,000/day
  Scale Fast                   300,000/minute and 2,000,000/day
  Scale Smart                  20,000/minute and 200,000/day

  Limits count classifications and are shared across workspace keys and
  agents. Public access is limited per IP. Anonymous traffic also shares a
  5,000/minute and 50,000/day allowance with every caller using the same label
  set, so rotating addresses does not create a new budget. Workspace and
  enterprise keys do not use that anonymous label-set allowance. Laya trial
  limits apply to every plan.
`;

export const ABOUT = `About classifier.dev

classifier.dev is a zero-shot text classification service: you send texts and
a list of labels over plain HTTP, and get back the label that fits each text
and how sure the model is. Free use needs no API key or account, so the first
call works the moment you read the example.


WHY IT EXISTS

  Language models can classify anything they can see, but seeing is the
  expensive part. An agent with forty search results, a thousand log lines or a
  backlog of tickets has to pull all of it into context to judge it. This
  service classifies ten thousand things without reading them: one request, a
  second later, labels and confidences for all of them, and only the survivors
  get read.

  The confidence is calibrated, so an agent can act on the sure answers and
  hand the rest to a person or a stronger model. Without that split you would
  have to trust every answer equally.


WHAT IT RUNS ON

  The model is Jev, TypeSafe's decision model. It returns a calibrated
  probability per label instead of generating text. Paid Smart classification
  sends uncertain answers to a reasoning model for review. Both are measured on
  public test sets at https://classifier.dev/benchmark, including how the
  service compares with calling Jev directly.

  It runs as a single Cloudflare Worker with no runtime dependencies. The
  worker, the CLI, the eval harness and these pages are open source at
  https://github.com/mrmps/classifier-dev.


WHO

  Built and run by ${SITE.author.name} (https://x.com/${SITE.author.handle}), an
  independent developer in San Francisco. It started as a tool for agents that
  needed to filter search results before reading them, and got a public API
  once other people wanted the same thing.


CONTACT AND POLICIES

  https://classifier.dev/contact for how to reach a person,
  https://classifier.dev/privacy for what is and is not logged,
  https://classifier.dev/terms for what you agree to by using it,
  https://classifier.dev/pricing for what it costs (nothing) and the limits.
`;

export const CONTACT = `Contact classifier.dev

A person answers all of these. Pick the one that fits.


BUGS AND FEATURE REQUESTS

  Open an issue at https://github.com/mrmps/classifier-dev/issues. The whole
  service is in that repository, so a report can point at the line.


HIGHER LIMITS, PARTNERSHIPS, ANYTHING COMMERCIAL

  Email ${SITE.email} or book a call: https://cal.com/michaelsf/coffee.
  Partner keys that lift the per-IP limits are issued the same day.

  On request, by arrangement: a dedicated deployment in your own cloud
  (AWS, GCP or another), private end-to-end encrypted inference, and higher
  accuracy or lower latency than the public service gives, measured on your
  own data first. Details on https://classifier.dev/pricing.


EVERYTHING ELSE

  Email ${SITE.email}, or find ${SITE.author.name} on X at
  https://x.com/${SITE.author.handle}. Replies within a day or two.


AGENTS

  Agents can leave structured feedback without a human: the feedback.now
  protocol is served at https://classifier.dev/.well-known/agent-feedback.json,
  and the MCP servers at https://classifier.dev/mcp and
  https://classifier.dev/mcp/docs are the programmatic front door.


SECURITY

  Found something sensitive? Email ${SITE.email} with "security" in the subject
  instead of opening a public issue. There is no bug bounty, but there is a
  quick fix and a thank-you in the changelog.
`;

export const PRIVACY = `classifier.dev privacy

Effective October 4, 2026: synchronous classification request content is
retained for model training by default. Opt out on each request with the JSON
boolean "share_data": false, X-Classifier-Share-Data: false, or
?share_data=false on GET. This replaces the earlier opt-in policy and applies
to new requests after this policy takes effect; earlier unretained content
cannot be recovered.

Media requests go to Liquid AI or Google Gemini Decision 2, including files, state,
labels and questions. If Liquid rejects an input, Google may also receive it.
We exclude these requests from training even when
share_data is enabled.

Classifier Long is excluded from training even with share_data enabled.
The selector reads the full state and forwards selected passages and
questions to TypeSafe. Usage and billing metadata are recorded.

Successful classifier label names are retained for 90 days as one aggregate
record per label set, without caller identity or source text. Signed-in
workspaces store account details, API keys and usage records so you can manage
access and billing. Optional workspace request-content logging is described
below and is disabled by default.


WHAT IS SENT WHERE

  The texts and labels you send are forwarded to the model provider that
  answers the request — TypeSafe for the decision model, directly or through
  Vercel AI Gateway. If the decision model is unavailable, the fallback model
  receives the input via OpenRouter. Smart also uses OpenRouter for its
  reasoning model on uncertain items. Synchronous classification retains content
  for training unless you opt out on the request. Workspace content logging,
  when enabled, is described below. The response identifies the model used (model, modelsUsed).


TRAINING-DATA RETENTION AND OPT-OUT

  ${SHARING_DESCRIPTION}

  To opt out, send the JSON boolean "share_data": false on a synchronous
  classification request, set X-Classifier-Share-Data: false, or use
  ?share_data=false on GET. MCP classification tools accept share_data: false
  in their arguments. An omitted setting or true enables sharing and doubled
  quotas; false disables training collection and uses standard quotas.
  Conflicting values or non-boolean JSON values are rejected. The choice is
  per request, including requests from existing clients and authenticated
  workspaces. Signing in or a paid subscription does not opt you out.
  Configure your client to send false on every request if you do not want
  training collection. Opting out does not disable operational or billing
  records, or separately enabled workspace request-content logging.

  We retain all admitted, shared classification task fields (text, labels,
  dimension definitions, instructions and options), model results, failure
  status, model names, token usage, cost, time, policy version and sharing mode
  (default or explicit) in a private Cloudflare R2 bucket. Invalid requests and quota refusals are not collected.
  Records have random IDs and no account ID, API key, IP, caller fingerprint,
  user-agent or billing request ID. Recognized credentials, email addresses
  and IPv4 addresses are redacted before storage. This cannot guarantee
  anonymity: free text can still identify people. Do not share sensitive data.

  Operators can inspect and export contributions in the authenticated admin
  dashboard. Contributions may be used to train and evaluate our models and
  are retained until deleted, including in derived training datasets. Contact
  ${SITE.email} about a contribution or deletion. Removing a record does not
  reverse training already performed with it. You keep ownership of your
  content. Shared content is used for these purposes under our terms. Opt out
  before sending content you do not have permission to contribute for training.
  An omitted setting is recorded as default sharing, not explicit consent.

  Per-minute and daily classification quotas, including Laya/Kev lanes and
  the public label-set allowance, double for shared requests. Existing usage
  still counts; opting out does not reset counters. Plan multipliers stack
  with the 2x sharing multiplier. Billing, balance, spending, concurrency,
  provider-capacity and input-size safeguards are unchanged. Chat and
  background document jobs do not participate.

  X-Classifier-Data-Sharing: saved confirms the R2 write; failed means the
  model result is still returned but collection failed. If storage is not
  configured, default requests use standard quotas without training collection;
  explicit share_data: true requests are rejected before classification.
  X-Classifier-Data-Sharing: off means no training write was attempted. MCP
  results expose the state as data_sharing. X-Classifier-Data-Policy describes
  the default and opt-out method. Storage writes add latency to shared requests.


PUBLIC SERVICE LOGS

  Per request, for rate limiting and operations: which tier ran, which model
  answered, the latency, the response status, a coarse request-country and a
  client family derived from the User-Agent (curl, python, browser, MCP, ...).
  Not the text: a keyed fingerprint of the label set counts distinct
  classifiers in per-request analytics. Separately, successful simple and
  multi-label classifier names are retained in an aggregate registry for 90
  days so operators can understand use and enforce one anonymous allowance per
  label set. That registry has no caller fingerprint, request ID or source text.
  Its shared label-set fingerprint can associate label names with pseudonymous
  usage records. Label names may themselves contain information you supply.
  Dimension definitions remain fingerprint-only. TypeSafe choice requests with
  one distinct label set use the same registry, excluding Classifier Long.
  The caller is a keyed hash of
  the IP that changes daily, so a record cannot be
  read back to an address or followed across days. The address itself serves
  the per-IP limits while the request is in flight and is not written down.
  To prevent abuse of free inference, the caller IP is sent to Spur's
  Context API on a cache miss. We store only a daily keyed network
  fingerprint and an allow/deny result, never the raw address. IPv6 /64
  networks share a spending allowance. Funded workspace requests skip Spur.
  Free spending reservations and reputation entries are removed after their
  retention window (up to three UTC days); monthly lookup counts contain
  no caller identity.
  These records feed the usage counts and the alerting, and are kept for 90
  days in Cloudflare Analytics Engine.


WORKSPACES, API KEYS AND ACTIVITY

  WorkOS handles hosted sign-in. Our workspace database, hosted by Neon,
  stores your account ID, email, display name, memberships, invitations,
  workspace settings, key names, usage and billing records. Workspace members
  can see the workspace's keys and activity according to their permissions.
  Account and newsletter data use separate tables in the same database.

  Workspace API keys are stored as a hash for authentication and as an
  encrypted secret so owners and admins can reveal or copy them later.
  Rotating a key invalidates its previous secret. Revoking a key blocks new
  requests, while retaining its name and usage history.

  Requests authenticated with workspace keys are associated with that
  workspace and key. Usage records include request IDs, timestamps, API or MCP
  source, item and token counts when available, model, status, latency and
  cost. The billing ledger is stored in Neon. Workspace analytics are stored
  separately in Cloudflare Analytics Engine for 90 days; they are not the
  anonymous, daily-fingerprinted records described above.

  Optional workspace request-content logging can additionally retain inputs,
  labels, classification instructions and results in the workspace analytics
  dataset. It is disabled by default and requires deployment configuration
  to enable. When enabled, workspace members with activity access can view
  the stored content. Recognized credential fields and token patterns are
  redacted, and content is size-limited; redaction cannot detect every kind
  of sensitive text. Public, keyless requests are not included in this dataset.

  Whole-document jobs temporarily keep uploaded source text in private job
  storage while queued. Source fragments are deleted as they are screened;
  selected evidence is deleted on completion. Cancellation, failure and
  expiry (24 hours after creation) delete remaining source and evidence.
  The result remains until that expiry;
  aggregate usage records follow normal workspace retention rules.

  Dashboard batch files and results are stored privately for up to 24 hours
  from upload. Workspace owners and admins can download them, and can delete
  input files after any active batch ends. Batch content is excluded from
  classifier.dev training collection. Usage records follow normal workspace
  retention rules.

  Ask ${SITE.email} about access to or deletion of your account data.


IF YOU ASK FOR UPDATES

  The updates form keeps the address you typed, the date, the signup source
  and what you ticked, in the subscriber table of our application database.
  Newsletter consent is independent of your account. The subscriber row holds
  no IP, user agent, request id or workspace ID. Your IP gates the form as it
  gates the API and is not stored beside the address.

  The updates bar on the home page keeps one flag in your browser's local
  storage: that you closed it. It never leaves the browser.

  The address gets the updates and nothing else: never sold, shared or passed
  to an advertiser. Unsubscribe by replying to any mail, or ask at
  ${SITE.email} and the row is deleted, not flagged.


COOKIES AND BROWSER STORAGE

  Public classification needs no account. There are no advertising trackers.
  The public pages load a syntax highlighter from
  cdnjs.cloudflare.com; Content-Security-Policy restricts other sources.
  Signed-in dashboard access uses an HttpOnly session cookie managed by
  WorkOS AuthKit and a cookie for your selected workspace. Signing out clears
  dashboard session access and the selected workspace.
  Theme and sidebar preferences are saved in your browser's local storage.


AGENTS AND THE MCP SERVERS

  The MCP transport is stateless. Authenticated MCP calls use the same
  workspace credentials, usage records and optional content logging as API
  calls. Keyless MCP calls use the public service described above.


PRO BILLING

  Autumn and Stripe handle subscriptions and payments. Workspace billing
  state and credit adjustments are stored in Neon. Newsletter consent is
  stored independently in the subscriber table. Payment details are entered in
  Stripe checkout. Billing identity is not added to the anonymous public
  service logs; authenticated workspace usage is linked to the workspace
  for billing and reporting as described above.


PARTNER KEYS

  If you hold a partner key, requests made with it are attributed to that key
  for the purpose of applying its limits, and to nothing else.


CHANGES AND CONTACT

  This page is updated when the practice changes, with the date below. Questions
  to ${SITE.email}. Last updated ${SITE_UPDATED}.
`;

export const TERMS = `classifier.dev terms

The short version: the service is free within the published limits, it is
offered as it is, you are responsible for what you send and for what you do
with the answers, and it can change or stop. Pro is a monthly subscription
you can cancel at any time; there is no other contract unless you hold a
partner key with one.


WHAT YOU GET

  A zero-shot text classification API over HTTP, two MCP servers, a CLI, a
  skill, all at https://classifier.dev, with no account
  and no key, within the per-IP limits at https://classifier.dev/pricing. The
  limits, the models and the endpoints can change; the API reference and the
  changelog say when they do, and a versioned path stays as documented while
  it is served.


WHAT YOU AGREE TO

  Use it for lawful purposes and within the limits. Do not try to get around
  the per-IP limits, probe or disrupt the service, or send content you have no
  right to send. Do not use it to classify people in ways the law forbids, to
  make consequential decisions about a person with no human review, or to
  build anything that harms someone. A response is a probability from a model,
  not advice: check anything that matters.

  You keep every right to the texts and labels you send. The service uses them
  to answer the request and forwards them to the model provider. Synchronous
  classification content is retained by default for operator review, training
  and evaluation as described at https://classifier.dev/privacy. By sharing
  content under this policy, you permit these uses. To opt out of training
  retention, set share_data: false on every request. You must have permission
  to contribute any content you share for training.
  The answers are yours to keep and to use however you like.


SKILLS YOU SUBMIT

  A skill submitted to https://classifier.dev/skills is being published. By
  submitting it you say it is yours to publish and grant everyone a licence to
  read, copy and use it as a document; the directory lists it, unlisted skills
  are not kept. A listed skill can be taken down on request to the address
  below and by the service when it should not have been listed.


NO WARRANTY, NO LIABILITY

  The service is provided as is and as available, without warranty of any
  kind. Accuracy is measured and published at https://classifier.dev/benchmark
  and is not promised. To the extent the law allows, the service and the
  person who runs it are not liable for any loss arising from its use or from
  its unavailability; where liability cannot be excluded, it is limited to
  what you paid for the service, which for the free tier is nothing.


SUBSCRIPTIONS

  Paid plans are billed by Stripe through Autumn against the card you give at
  checkout and renew monthly until you cancel from your workspace at
  https://classifier.dev/app/plans. Cancelling stops the next charge; included
  usage stays available through the paid month. Prices can change with notice on
  https://classifier.dev/pricing before a renewal. Your API keys are yours to
  keep secret; requests made with one count against its workspace
  allowance whoever sends them.


PARTNER KEYS

  A partner key is issued under its own written terms, which take precedence
  over this page for requests made with it. A key can be revoked for use that
  breaks these terms.


CHANGES, TERMINATION AND CONTACT

  These terms can change; the date below moves when they do, and continued
  use after a change is acceptance of it. Access can be limited or ended for
  use that breaks these terms, and the service itself may be discontinued
  with notice on https://classifier.dev. The code is open source under the
  MIT licence at https://github.com/mrmps/classifier-dev, so the service
  ending does not take the software with it.

  These terms are governed by the law of California, United States. Questions
  to ${SITE.email}. Last updated ${SITE_UPDATED}.
`;

// ---------------------------------------------------------------- the plain-text convention
//
// One reading of the convention, shared by the HTML renderer in home.ts and
// the Markdown one below. Each used to carry its own copy of these rules and
// the copies drifted: the HTML page said "vs code" where the Markdown said "VS
// code", and a block the Markdown fenced could have re-flowed as prose in HTML.

/** A section heading: an UPPERCASE line, flush left. */
export const isHeading = (l: string) => /^[A-Z][A-Z0-9 ,/()'-]{2,}$/.test(l) && l.trim() === l;

/** The heading in sentence case, keeping the acronyms and product names the docs use. */
export function headingTitle(line: string, guide = false): string {
  if (guide) {
    switch (line) {
      case "EXAMPLES": return "Text and labels";
      case "IMAGES AUDIO AND VIDEO": return "Images, audio and video";
      case "LONG CONTEXT": return "Long documents";
      case "SCRAPE AND CLASSIFY A URL": return "Web pages";
      case "SURFACES": return "SDKs and integrations";
    }
  }
  if (line === "CLASSIFIER LONG") return "Classifier Long";
  return (line.charAt(0) + line.slice(1).toLowerCase())
    .replace(/\b(cli|api|mcp|json|ndjson|url|http|rfc|vs|chatgpt|a2a|ard)\b/gi, (m) => (m.toLowerCase() === "chatgpt" ? "ChatGPT" : m.toUpperCase()))
    .replace(/\bClaude code\b/, "Claude Code")
    .replace(/\bVS code\b/, "VS Code");
}

/**
 * A block keeps its own spacing when it is a command, a table, or anything
 * else whose columns carry meaning: fenced in Markdown, <pre> in HTML. Prose
 * is re-flowed to the reader's width instead of the terminal's 80.
 */
export const isPreBlock = (lines: string[]) =>
  lines.some((l) => /\S {2,}\S/.test(l) || /^\s*(curl|npm|npx|classify|claude|codex|GET|POST|\{|\[|\/)(?!:)/.test(l) || /^\s{4,}\S/.test(l));

/** A block that starts with something you would paste into a shell. A line that is only a command's name and a colon ("curl:") is a caption, not a command. */
export const isCommandBlock = (lines: string[]) => lines.some((l) => /^\s*(curl|npm|npx|pip|go|claude|codex|muse|gemini|grok|classify)\b(?!:)/.test(l));

// ---------------------------------------------------------------- markdown

/**
 * The plain-text convention, as Markdown: the title line becomes an H1,
 * UPPERCASE headings become H2s in sentence case, indented blocks with aligned
 * columns or commands become fenced code, and prose is left alone.
 */
export function toMarkdown(doc: string, meta: { title: string; canonical: string; description: string }): string {
  const lines = doc.replace(/\s+$/, "").split("\n");
  const out: string[] = [];
  const front = ["---", `title: ${meta.title}`, `description: ${meta.description}`, `canonical: ${meta.canonical}`, `last-updated: ${SITE_UPDATED}`, "---", ""];
  out.push(...front, `# ${lines[0].trim()}`, "");
  let i = 1;
  let block: string[] = [];
  const flush = () => {
    if (!block.length) return;
    const pre = isPreBlock(block);
    const indent = Math.min(...block.filter((l) => l.trim()).map((l) => l.match(/^ */)![0].length));
    const body = block.map((l) => l.slice(indent));
    if (pre) out.push("```" + (codeLang(body) ?? ""), ...body, "```", "");
    else out.push(body.map((l) => l.trim()).join(" "), "");
    block = [];
  };
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (isHeading(line)) {
      flush();
      out.push(`## ${headingTitle(line, lines[0].trim() === "classifier.dev developers")}`, "");
      continue;
    }
    if (!line.trim()) flush();
    else block.push(line);
  }
  flush();
  return out.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
}
