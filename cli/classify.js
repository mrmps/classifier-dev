#!/usr/bin/env node
// classify — the classifier.dev CLI. No npm dependencies, Node 18+.
//
// Built for agents first: every output is one line per input, in input order,
// tab-separated and greppable, or NDJSON with --json. Errors go to stderr with
// exit 1; nothing else ever does.

import { trace, waitDocument } from "./client.js";
import { classifyDirectory, classifyFile, classifySegments, listModels } from "./media.js";
import { createReadStream, readFileSync, writeFileSync, mkdirSync, statSync, realpathSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const ENDPOINT = process.env.CLASSIFY_ENDPOINT || process.env.CLASSIFIER_ENDPOINT || "https://classifier.dev";
const MAX_BATCH = 1000;
const CONCURRENCY = 4;
// A request that never answers should not hang the pipeline forever. Generous,
// because a thousand inputs on the smart tier is legitimately slow.
const TIMEOUT_MS = (Number(process.env.CLASSIFY_TIMEOUT) || 180) * 1000;

const HELP = `classify ${PKG.version} — sort text or media into your own labels, with a confidence you can act on.

USAGE
  classify <labels> "<text>"           one text, prints the label
  classify <labels> --dir media/      classify images, audio and video recursively
  classify <labels> --file photo.jpg  classify a single media file
  classify <labels> --trace run.jsonl  classify one ordered agent session
  classify <labels> --document file.txt  one whole document, uploads and waits
  classify <labels> < items.txt        one line per input, in order
  cat items.jsonl | classify <labels> --field title

  classify models [--json]             inspect supported inputs and prices

  <labels> is comma-separated, 2 to 100 (32 for traces): "spam,not spam" or bug,feature,praise

OUTPUT
  Default, one line per input:   label<TAB>confidence<TAB>text
                                 (with --id:  label<TAB>confidence<TAB>id<TAB>text)
  --json                         NDJSON: {"i","text","label","confidence","scores",...}
  --quiet                        labels only, one per line
  --count                        how many inputs got each label
  --review 0.7                   only the inputs the model was unsure about (confidence
                                 below 0.7), so you can look at those yourself

OPTIONS
  -m, --multi                every label that applies (comma-joined), plus a score per label
  -k, --max <n>              at most n labels (implies --multi)
  -s, --smart                re-ask uncertain answers with a reasoning model (paid API key required)
      --trace <path>         ordered JSON messages or JSONL, - for stdin. Paid, no sharing.
      --model <id>           optional override for classifier-auto (see classify models)
      --provider-model <id>  pin d1.3 or gemini-decision-2 for media, jev-1.13.0 for Fast
      --model laya           opt into the automatically routed Laya trial
      --model chunklaya     opt into the legacy long-document model
      --processing bulk     Laya bulk lane; default fast is one decision per call
      --no-share-data       opt out of training-data retention; standard rate limits
      --share-data          explicitly share for training (default); double rate limits
                            share only authorized, non-sensitive content
  -i, --instructions <text>  extra criteria: "judge only the service, ignore the food"
      --dir <path>           upload supported media recursively (API key)
      --file <path>          upload one image, audio clip or video (API key)
      --segment-seconds <n>  classify each N seconds of audio/video separately
      --concurrency <n>      simultaneous media requests, 1–32 (default 4)
      --document <file>      upload one UTF-8 document, up to 10M tokens (paid workspace)
  -r, --review <t>           print only inputs with confidence below t
  -c, --count                print a label histogram instead of rows
  -j, --json                 NDJSON output with every field the API returns
  -q, --quiet                labels only
      --field <name>         for JSON / NDJSON input, the field holding the text (default: text)
      --id <name>            for JSON / NDJSON input, a field to carry through to the output
      --endpoint <url>       API base, default https://classifier.dev  (env CLASSIFY_ENDPOINT)
      --api-key <key>        workspace or partner API key             (env CLASSIFY_API_KEY)
  -v, --version
  -h, --help

INPUT
  Media uses automatic media routing. FFmpeg converts large files locally when possible.
  --dir skips hidden entries, links and unsupported extensions. --json emits path,
  label, confidence, scores, usage, cost_usd and converted, or path and error.

  stdin is plain lines (blank lines skipped), a JSON array of strings or objects,
  or NDJSON objects. Up to 1,000 inputs go in one request; more are batched and
  run 4 at a time, so 10,000 lines take a few seconds.

EXAMPLES
  classify wolf,bear,bison,bird,other --dir recordings --json
  classify spam,"not spam" "Win a free iPhone now"
  grep -v '^#' urls.txt | classify relevant,"not relevant" -i "relevant means about GPU pricing"
  classify bug,feature,praise,other --count < feedback.txt
  classify sadness,joy,anger,fear --review 0.7 < messages.txt     # the ones to double-check
  classify ml,databases,security,devops,frontend --multi --max 3 < abstracts.txt
  classify a,b --json < items.txt | jq -c 'select(.confidence < 0.8)'

CONFIDENCE
  Text classification: on a six-way emotion set, answers at >= 0.9 were right 82% of the
  time and answers below 0.5 were right 29%. Act on the sure ones; --review the
  rest. It is not a fit score — add a label like "none of these" when
  none-of-the-above is a real outcome.

Only Fast text works without an API key or account. The standard public limit is
3,000 classifications/min per IP.
Env: CLASSIFY_BATCH (1-1,000), CLASSIFY_TIMEOUT (seconds, default 180),
CLASSIFY_NO_PROGRESS, CLASSIFY_NO_UPDATE_CHECK.
Docs: https://classifier.dev   Agent skill: npx skills add https://classifier.dev
`;

// ---------------------------------------------------------------- args

function parseArgs(argv) {
  const o = { labels: null, text: null, multi: false, max: null, smart: false, instructions: "",
    review: null, count: false, json: false, quiet: false, field: "text", id: null,
    endpoint: ENDPOINT, timeoutMs: TIMEOUT_MS, model: "jev", processing: "fast", document: null, apiKey: process.env.CLASSIFY_API_KEY || process.env.CLASSIFIER_API_KEY || "", help: false, version: false };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) fail(`${a} needs a value`);
      return argv[++i];
    };
    if (a === "--") { positional.push(...argv.slice(i + 1)); break; }
    else if (a === "-h" || a === "--help") o.help = true;
    else if (a === "-v" || a === "--version") o.version = true;
    else if (a === "--share-data") o.shareData = true;
    else if (a === "--no-share-data") o.shareData = false;
    else if (a === "-m" || a === "--multi") o.multi = true;
    else if (a === "-s" || a === "--smart") o.smart = true;
    else if (a === "-c" || a === "--count") o.count = true;
    else if (a === "-j" || a === "--json") o.json = true;
    else if (a === "-q" || a === "--quiet") o.quiet = true;
    else if (a === "-k" || a === "--max") o.max = Number(next());
    else if (a === "-i" || a === "--instructions") o.instructions = next();
    else if (a === "-r" || a === "--review") o.review = Number(next());
    else if (a === "--field") o.field = next();
    else if (a === "--id") o.id = next();
    else if (a === "--endpoint") o.endpoint = next();
    else if (a === "--api-key") o.apiKey = next();
    else if (a === "--dir") o.dir = next();
    else if (a === "--file") o.file = next();
    else if (a === "--recursive") o.recursive = true;
    else if (a === "--segment-seconds") o.segmentSeconds = Number(next());
    else if (a === "--concurrency") o.concurrency = Number(next());
    else if (a === "--trace") o.trace = next();
    else if (a === "--document") o.document = next();
    else if (a === "--model") {
      const model = next();
      if (/^classifier-(auto|fast|smart|omni|long)(-v1)?$/.test(model)) o.classifier = model;
      else o.model = model;
    }
    else if (a === "--provider-model") o.providerModel = next();
    else if (a === "--processing") o.processing = next();
    else if (a.startsWith("--") && a.includes("=")) { argv.splice(i + 1, 0, a.slice(a.indexOf("=") + 1)); argv[i] = a.slice(0, a.indexOf("=")); i--; }
    else if (a.startsWith("-") && a.length > 1 && !/^-\d/.test(a)) fail(`unknown option ${a} (see classify --help)`);
    else positional.push(a);
  }
  if (positional.length) o.labels = positional[0].split(",").map((l) => l.trim()).filter(Boolean);
  if (positional.length > 1) o.text = positional.slice(1).join(" ");
  if (o.review !== null && !(o.review > 0 && o.review <= 1)) fail("--review takes a threshold between 0 and 1, e.g. --review 0.7");
  if (o.max !== null) {
    if (!(Number.isInteger(o.max) && o.max > 0)) fail("--max takes a whole number above 0, e.g. --max 3");
    o.multi = true; // the API reads max_labels as multi-label; a single label cannot be capped
  }
  if (!["jev", "laya", "kev", "chunklaya"].includes(o.model)) fail("unknown --model. Run classify models for available models.");
  if (o.model !== "jev" && (o.classifier || o.providerModel)) fail("Legacy models cannot be combined with classifier or provider pins.");
  if (o.providerModel !== undefined && !["d1.3", "gemini-decision-2", "jev-1.13.0"].includes(o.providerModel))
    fail("unknown --provider-model. Use d1.3, gemini-decision-2 or jev-1.13.0.");
  o.family = o.classifier?.replace(/-v1$/, "");
  if (o.smart && o.family && !["classifier-auto", "classifier-smart"].includes(o.family)) fail("--smart conflicts with this model.");
  if (o.family === "classifier-smart") o.smart = true;
  if (!["fast", "bulk"].includes(o.processing) || (o.model === "jev" || o.model === "chunklaya") && o.processing !== "fast") fail("--processing bulk requires --model laya or --model kev");
  return o;
}

function fail(msg, code = 1) {
  process.stderr.write(`classify: ${msg}\n`);
  process.exit(code);
}

// ---------------------------------------------------------------- input

/** Returns [{text, id?}] from stdin: plain lines, a JSON array, or NDJSON. */
export function parseInput(raw, field = "text", idField = null) {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const fromObj = (v) => {
    if (typeof v === "string") return { text: v };
    if (v && typeof v === "object") {
      const text = v[field];
      if (typeof text !== "string") throw new Error(`input object has no string field "${field}" (use --field)`);
      return idField ? { text, id: v[idField] } : { text };
    }
    throw new Error("input array must hold strings or objects");
  };
  if (trimmed[0] === "[") return JSON.parse(trimmed).map(fromObj);
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines[0][0] === "{") {
    // NDJSON if the first line parses; then every later line has to. A file of
    // plain sentences that happen to open with a brace is still plain text.
    let first;
    try { first = JSON.parse(lines[0]); } catch { return lines.map((text) => ({ text })); }
    return lines.map((l, k) => {
      let v = first;
      if (k) {
        try { v = JSON.parse(l); } catch { throw new Error(`line ${k + 1} is not valid JSON`); }
      }
      return fromObj(v);
    });
  }
  return lines.map((text) => ({ text }));
}

async function readStdin() {
  if (process.stdin.isTTY) return "";
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString("utf8");
}

// ---------------------------------------------------------------- api

async function post(o, inputs) {
  const body = o.family === "classifier-long" ? { input: inputs[0], labels: o.labels } : { inputs, labels: o.labels };
  if (o.classifier) body.model = o.classifier;
  if (o.providerModel) body.provider_model = o.providerModel;
  if (o.model !== "jev") { body.model = o.model; if (o.model !== "chunklaya") body.processing = o.processing; }
  if (o.shareData !== undefined) body.share_data = o.shareData;
  if (o.multi) body.multi = true;
  if (o.max) body.max_labels = o.max;
  if (o.smart && o.family !== "classifier-smart") body.tier = "smart";
  if (o.instructions) body.instructions = o.instructions;
  const headers = { "content-type": "application/json", "user-agent": `classify-cli/${PKG.version}` };
  if (o.apiKey) headers.authorization = `Bearer ${o.apiKey}`;

  let last = "";
  const attempts = o.model !== "jev" ? 20 : ATTEMPTS;
  const deadline = o.model !== "jev" ? Date.now() + 180_000 : Infinity;
  for (let attempt = 0; attempt < attempts && Date.now() < deadline; attempt++) {
    let res;
    try {
      res = await fetch(o.endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(Math.min(TIMEOUT_MS, Math.max(1, deadline - Date.now()))),
      });
    } catch (e) {
      const timedOut = e.name === "TimeoutError";
      last = timedOut ? `no answer in ${TIMEOUT_MS / 1000}s` : `network error: ${e.message}`;
      // A timeout already cost minutes; one more try is fair, five is a hang.
      if (timedOut && attempt >= 1) break;
      await retry(last, 0.5 * 2 ** attempt, attempt, attempts, deadline);
      continue;
    }
    const payload = await res.json().catch(() => ({}));
    if (res.status === 202) return checkResults(o, await waitDocument(o, payload), inputs.length);
    if (res.ok) return checkResults(o, payload, inputs.length);
    last = payload.error || `HTTP ${res.status}`;
    // A daily quota cannot recover during a normal CLI run. Keep the API's
    // explanation instead of parking the user's pipeline for 24 hours.
    if (payload.code === "rate_limit_day") break;
    if (res.status === 429) {
      // The API says exactly how long; a batch that trips the minute window
      // resumes on its own rather than dying at item 7,400. The first wait
      // also says, once, that the wait is optional.
      if (!hinted && payload.error?.includes("share_data")) { hinted = true; process.stderr.write(`classify: ${payload.error} Use --share-data to enable sharing.\n`); }
      if (o.model === "jev" && !o.apiKey && !hinted) { hinted = true; process.stderr.write(`classify: free limits are per IP; Pro lifts them 10x for $20/month: ${payload.upgrade || "https://classifier.dev/pro"}\n`); }
      await retry("rate limited", Number(res.headers.get("retry-after")) || 5, attempt, attempts, deadline);
      continue;
    }
    if (res.status >= 500) { await retry(last, Number(res.headers.get("retry-after")) || 0.5 * 2 ** attempt, attempt, attempts, deadline); continue; }
    break; // 4xx: our fault, no point retrying
  }
  throw new Error(last);
}

async function classifyDocument(o) {
  if (o.shareData) throw new Error("--share-data is supported for synchronous classification, not --document uploads.");
  if (!o.apiKey) throw new Error("--document requires a funded workspace API key (CLASSIFY_API_KEY).");
  if (o.text !== null || o.smart || o.model !== "jev" || o.max !== null)
    throw new Error("--document accepts one file with Jev fast, optional --multi and --instructions.");
  if (!statSync(o.document).isFile()) throw new Error("--document must name a UTF-8 text file.");
  const url = new URL(o.endpoint);
  for (const label of o.labels) url.searchParams.append("label", label);
  if (o.instructions) url.searchParams.set("instructions", o.instructions);
  if (o.multi) url.searchParams.set("multi", "true");
  const id = randomUUID();
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const stream = createReadStream(o.document);
    try {
      const response = await fetch(url, { method: "POST", duplex: "half", body: stream,
        headers: { authorization: `Bearer ${o.apiKey}`, "content-type": "text/plain; charset=utf-8",
          "idempotency-key": id, prefer: "respond-async" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 202) return await waitDocument(o, payload);
      if (response.status < 500 && response.status !== 409 && response.status !== 429)
        throw new Error(payload.error || `Document upload failed: HTTP ${response.status}`);
      if (attempt + 1 === ATTEMPTS) throw new Error(payload.error || "Document upload is unavailable.");
    } catch (error) {
      if (error instanceof TypeError || error.name === "TimeoutError") {
        if (attempt + 1 === ATTEMPTS) throw new Error(`Upload interrupted. Retry with Idempotency-Key ${id}, or check /v1/long-context/jobs/${id}/status.`);
      } else throw error;
    } finally { stream.destroy(); }
    await sleep(1000 * 2 ** attempt);
  }
}

const ATTEMPTS = 5;

let hinted = false;
async function retry(why, seconds, attempt, attempts = ATTEMPTS, deadline = Infinity) {
  if (attempt + 1 >= attempts) return;
  seconds = Math.max(0, Math.min(seconds, (deadline - Date.now()) / 1000));
  process.stderr.write(`classify: ${why}, retrying in ${seconds}s (${attempt + 2}/${attempts})\n`);
  await sleep(seconds * 1000);
}

function configuredBatch() {
  const raw = process.env.CLASSIFY_BATCH;
  if (raw === undefined || raw.trim() === "") return MAX_BATCH;
  const value = Number(raw.trim());
  if (!/^\d+$/.test(raw.trim()) || !Number.isInteger(value) || value < 1 || value > MAX_BATCH) {
    throw new Error("CLASSIFY_BATCH must be a whole number between 1 and 1,000");
  }
  return value;
}

function batchSize(o) {
  if (o.family === "classifier-long") return 1;
  if (o.model === "chunklaya") return Math.min(configuredBatch(), 20); // one document is one upstream request there
  if (o.model !== "jev") return Math.min(configuredBatch(), o.processing === "fast" ? 1 : Math.floor(MAX_BATCH / (o.multi ? o.labels.length : 1)));
  return configuredBatch();
}

/**
 * The API is trusted to answer every input, in order, in the shape asked for.
 * Anything else is an error, not a shorter file: a pipeline that drops rows
 * silently is worse than one that stops.
 */
export function checkResults(o, payload, n) {
  const results = payload?.results;
  if (!Array.isArray(results)) throw new Error("the API returned no results");
  if (results.length !== n) throw new Error(`the API returned ${results.length} results for ${n} inputs`);
  const shaped = results.every((r) => r && (o.multi ? Array.isArray(r.labels) : typeof r.label === "string"));
  if (!shaped) throw new Error(`the API answered in ${o.multi ? "single" : "multi"}-label shape`);
  const failed = payload.usage?.escalation_failed;
  if (o.smart && failed) {
    process.stderr.write(`classify: the smart tier could not re-ask ${failed} uncertain ${failed === 1 ? "answer" : "answers"}; ${failed === 1 ? "it carries" : "they carry"} the fast answer\n`);
  }
  // A batch carries one charge. Don't duplicate it across rows in NDJSON.
  if (n === 1 && payload.classifier) return [{ ...results[0], classifier: payload.classifier }];
  return results;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Classify everything, handing results to `onReady` in input order as soon as
 * they are contiguous. Batches finish out of order at concurrency 4, so a
 * result is held only until the ones before it arrive — which keeps `| head`
 * fast on a large file instead of waiting for the whole run.
 */
export async function classifyAll(o, items, onReady, onProgress) {
  const out = new Array(items.length);
  const done = new Array(items.length).fill(false);
  const batches = [];
  const batch = batchSize(o);
  for (let i = 0; i < items.length; i += batch) batches.push(i);
  let next = 0;
  let flushed = 0;
  let completed = 0;

  const flush = () => {
    while (flushed < items.length && done[flushed]) {
      onReady?.(flushed, out[flushed]);
      flushed++;
    }
  };

  const concurrency = o.model === "jev" ? CONCURRENCY : 1;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, batches.length) }, async () => {
      while (next < batches.length) {
        const start = batches[next++];
        const slice = items.slice(start, start + batch);
        const results = await post(o, slice.map((it) => it.text));
        results.forEach((r, k) => { out[start + k] = r; done[start + k] = true; });
        completed += results.length;
        onProgress?.(completed, items.length);
        flush();
      }
    }),
  );
  flush();
  return out;
}

/**
 * A counter on stderr, so a long run is not an unexplained pause. Only when
 * stderr is a terminal: piped or redirected output stays clean.
 */
export function makeProgress(enabled) {
  let shown = false;
  return {
    update(done, total) {
      if (!enabled) return;
      shown = true;
      process.stderr.write(`\rclassify: ${done.toLocaleString()}/${total.toLocaleString()}`);
    },
    clear() {
      if (enabled && shown) process.stderr.write("\r\u001b[K");
    },
  };
}

// ---------------------------------------------------------------- output

const esc = (s) => String(s).replace(/\\/g, "\\\\").replace(/\t/g, "\\t").replace(/\r?\n/g, "\\n");

/**
 * Multi-label answers have no single confidence; use the weakest kept label,
 * so --review surfaces items whose last label was a stretch. Null when the API
 * gave none.
 */
export function confidenceOf(o, r) {
  if (!o.multi) return r.confidence ?? null;
  const labels = r.labels || [];
  return labels.length ? Math.min(...labels.map((l) => r.scores?.[l] ?? 0)) : 0;
}

/** --review keeps an item when the model was unsure, or said nothing about how sure it was. */
export function kept(o, r) {
  if (o.review === null) return true;
  const c = confidenceOf(o, r);
  return c === null || c < o.review;
}

export const labelOf = (o, r) => (o.multi ? (r.labels || []).join(",") : r.label);

/** One output row, or null when --review filters it out. */
export function formatRow(o, it, r, i) {
  if (!kept(o, r)) return null;
  if (o.json) return JSON.stringify({ i, ...(it.id !== undefined ? { id: it.id } : {}), text: it.text, ...r });
  const label = labelOf(o, r);
  if (o.quiet) return label;
  const confidence = confidenceOf(o, r);
  const c = confidence === null ? "-" : Number(confidence).toFixed(2);
  return `${label}\t${c}\t${(it.id !== undefined ? esc(it.id) + "\t" : "")}${esc(it.text)}`;
}

export function formatRows(o, items, results) {
  const rows = [];
  items.forEach((it, i) => {
    const row = formatRow(o, it, results[i], i);
    if (row !== null) rows.push(row);
  });
  return rows;
}

/** Histogram over the answers --review would keep, so the two flags compose. */
export function formatCount(o, results) {
  const tally = new Map();
  for (const r of results) {
    if (!kept(o, r)) continue;
    const labels = o.multi ? r.labels || [] : [r.label];
    for (const l of labels) tally.set(l, (tally.get(l) || 0) + 1);
  }
  return formatTally(o, tally);
}

function formatTally(o, tally) {
  for (const l of o.labels) if (!tally.has(l)) tally.set(l, 0);
  return [...tally.entries()].sort((a, b) => b[1] - a[1]).map(([l, n]) => `${n}\t${l}`);
}

// ---------------------------------------------------------------- update check

/** One registry hit a day, 1.5s budget, never blocks the answer. */
async function updateHint() {
  if (process.env.CLASSIFY_NO_UPDATE_CHECK) return "";
  try {
    const dir = join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "classify");
    const file = join(dir, "latest.json");
    let latest = null;
    try {
      if (Date.now() - statSync(file).mtimeMs < 86_400_000) latest = JSON.parse(readFileSync(file, "utf8")).version;
    } catch { /* no cache */ }
    if (!latest) {
      // A lookup that fails is remembered for the day too, so being offline or
      // unpublished costs one attempt, not one per invocation.
      const remember = (v) => { mkdirSync(dir, { recursive: true }); writeFileSync(file, JSON.stringify({ version: v })); };
      try {
        const res = await fetch(`https://registry.npmjs.org/${PKG.name}/latest`, { signal: AbortSignal.timeout(1500) });
        latest = res.ok ? (await res.json()).version : PKG.version;
      } catch {
        latest = PKG.version;
      }
      remember(latest);
    }
    return newer(latest, PKG.version)
      ? `classify ${latest} is available (you have ${PKG.version}): npm i -g ${PKG.name}\n`
      : "";
  } catch {
    return "";
  }
}

/** Is release `a` newer than `b`? Prereleases are never suggested. */
export function newer(a, b) {
  if (typeof a !== "string" || !/^\d+\.\d+\.\d+$/.test(a)) return false;
  const pa = a.split(".").map(Number), pb = String(b).split(/[.-]/).map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== (pb[i] || 0)) return pa[i] > (pb[i] || 0);
  return false;
}

async function media(o) {
  if ((o.dir !== undefined) === (o.file !== undefined) || o.dir === "" || o.file === "" ||
      o.document !== null || o.text !== null || o.smart || o.multi || o.model !== "jev" || o.id !== null || o.field !== "text" || o.shareData)
    throw new Error("Use exactly one of --dir or --file with single-label classification and optional --instructions.");
  const options = { apiKey: o.apiKey, model: o.classifier, providerModel: o.providerModel, endpoint: o.endpoint, concurrency: o.concurrency, segmentSeconds: o.segmentSeconds,
    instructions: o.instructions || undefined, timeoutMs: TIMEOUT_MS };
  const rows = o.dir ? classifyDirectory(o.dir, o.labels, options)
    : o.segmentSeconds !== undefined ? classifySegments(o.file, o.labels, options)
    : [await classifyFile(o.file, o.labels, options).catch(e => ({ path: basename(o.file), error: e.message }))];
  const tally = new Map();
  let failed = 0, total = 0, converted = 0;
  process.stdout.on("error", e => { if (e.code === "EPIPE") process.exit(0); else throw e; });
  for await (const row of rows) {
    total++;
    const text = row.start_seconds === undefined ? row.path : `${row.path} [${row.start_seconds}–${row.end_seconds}s]`;
    if (row.error) {
      failed++;
      process.stderr.write(`classify: ${esc(text)}: ${esc(row.error)}\n`);
      if (o.json && !o.count) process.stdout.write(JSON.stringify(row) + "\n");
      continue;
    }
    if (row.converted) converted++;
    if (!kept(o, row)) continue;
    if (o.count) tally.set(row.label, (tally.get(row.label) || 0) + 1);
    else {
      const line = o.json ? JSON.stringify(row) : formatRow(o, { text }, row);
      process.stdout.write(line + "\n");
    }
  }
  if (!total) throw new Error("No supported media files found.");
  if (o.count) process.stdout.write(formatTally(o, tally).join("\n") + "\n");
  if (converted) process.stderr.write(`classify: converted ${converted} file(s) or clips locally. Converted videos use 4 fps.\n`);
  return failed ? 1 : 0;
}

// ---------------------------------------------------------------- main

export async function main(argv) {
  const o = parseArgs(argv);
  if (o.help) { process.stdout.write(HELP); return 0; }
  if (o.version) { process.stdout.write(`${PKG.version}\n`); return 0; }
  if (o.labels?.length === 1 && o.labels[0] === "models" && o.text === null && o.trace === undefined) {
    const models = await listModels(o);
    process.stdout.write((o.json ? JSON.stringify(models) : models.map(m => [m.id, m.version, m.inputs.join(","), m.access, m.pricing, m.description].join("\t")).join("\n")) + "\n");
    return 0;
  }
  if (!o.labels) { process.stdout.write(HELP); return 2; }
  if (o.labels.length < 2) fail("give at least two labels, comma-separated: classify spam,\"not spam\" ...");
  if (o.trace !== undefined) {
    if (o.text !== null || o.document !== null || o.file !== undefined || o.dir !== undefined ||
        o.model !== "jev" || (o.classifier && o.classifier !== "classifier-auto") || o.providerModel ||
        o.smart || o.multi || o.count || o.review !== null || o.shareData || o.recursive ||
        o.id !== null || o.field !== "text" || o.segmentSeconds !== undefined || o.concurrency !== undefined)
      fail("Use --trace with labels, optional instructions and --json. Traces use classifier-auto with sharing off.");
    if (!o.apiKey) fail("--trace requires a funded workspace key (CLASSIFY_API_KEY).");
    if (o.labels.length > 32 || new Set(o.labels).size !== o.labels.length) fail("Use 2 to 32 distinct trace labels.");
    const raw = (o.trace === "-" ? await readStdin() : readFileSync(o.trace, "utf8")).trim();
    let messages;
    try {
      messages = raw.startsWith("[") ? JSON.parse(raw) : raw.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line));
    } catch {
      fail("Provide a JSON array or one JSON message per line for --trace.");
    }
    const result = await trace(messages, {
      label: { type: "choice", instructions: o.instructions || "Which label best describes this agent session?",
        criteria: Object.fromEntries(o.labels.map(label => [label, null])) },
    }, o);
    process.stdout.write((o.json ? JSON.stringify(result) : result.answers.label.choice) + "\n");
    return 0;
  }
  if (o.recursive && !o.dir) fail("--recursive requires --dir.");
  if (o.dir !== undefined || o.file !== undefined) return media(o);
  if (o.providerModel && (o.providerModel !== "jev-1.13.0" || o.smart || o.document || o.family === "classifier-long"))
    fail("Use a Jev pin only for Fast text, and media pins with --file or --dir.");
  if (o.family === "classifier-long" && o.multi) fail("classifier-long accepts one choice. Use --document for multi-label documents.");
  if (o.family === "classifier-omni") fail("Use --file or --dir with classifier-omni.");
  if (o.document && o.classifier && o.classifier !== "classifier-auto")
    fail("--document streams text to the whole-document service. Omit --model or use classifier-auto.");
  if (o.classifier || o.providerModel) {
    const url = new URL(o.endpoint);
    if (url.pathname === "/") url.pathname = "/v1/classify";
    o.endpoint = url.href;
  }
  if (o.labels.length > 100) fail("at most 100 labels");
  if (o.segmentSeconds !== undefined) fail("--segment-seconds requires --dir or --file.");
  if (o.concurrency !== undefined) fail("--concurrency requires --dir or --file.");
  try { batchSize(o); } catch (e) { fail(e.message); }

  if (o.document) {
    const payload = await classifyDocument(o);
    const results = checkResults(o, payload, 1);
    if (o.count) process.stdout.write(formatCount(o, results).join("\n") + "\n");
    else if (kept(o, results[0])) process.stdout.write((o.json
      ? JSON.stringify({ file: o.document, ...results[0], usage: payload.usage, pricing: payload.pricing })
      : labelOf(o, results[0])) + "\n");
    return 0;
  }

  if (o.smart && !o.apiKey) fail("--smart requires a paid workspace API key (CLASSIFY_API_KEY). See https://classifier.dev/pricing");

  const hint = updateHint();

  let items;
  if (o.text !== null) items = [{ text: o.text }];
  else {
    // Labels, no text, and a terminal on stdin: a person who wants the help.
    if (process.stdin.isTTY) { process.stdout.write(HELP); return 2; }
    try { items = parseInput(await readStdin(), o.field, o.id); }
    catch (e) { fail(`could not read input: ${e.message}`); }
    // An empty pipe is an empty answer, not a page of help in the middle of a
    // pipeline: `grep ... | classify a,b | sort` has to stay empty.
    if (!items.length) return 0;
  }

  if (o.smart && o.multi) {
    process.stderr.write("classify: --smart has no effect with --multi; every label is already scored by the fast model\n");
  }

  // --count needs every answer before it can tally. A single text prints just
  // its label — unless --review or --json asked for the full row. Everything
  // else streams, so `| head` on a large file returns immediately.
  const single = o.text !== null && !o.json && o.review === null && !o.count;
  const streaming = !o.count && !single;

  // The counter would fight the rows for the same terminal, so it only appears
  // when stdout is going somewhere else — a file, a pipe — or prints nothing.
  const progress = makeProgress(
    !process.env.CLASSIFY_NO_PROGRESS && !process.env.CI &&
    process.stderr.isTTY && (!process.stdout.isTTY || o.count) && items.length > 50,
  );
  process.on("SIGINT", () => {
    progress.clear();
    process.stderr.write("classify: interrupted\n");
    process.exit(130);
  });
  // `| head` closes the pipe while rows are still being written. That is a
  // normal end to a stream, not a failure, so it must not raise.
  process.stdout.on("error", (e) => { if (e.code === "EPIPE") process.exit(0); });

  let results;
  try {
    results = await classifyAll(
      o,
      items,
      streaming
        ? (i, r) => {
            const row = formatRow(o, items[i], r, i);
            if (row !== null) process.stdout.write(row + "\n");
          }
        : null,
      (done, total) => progress.update(done, total),
    );
  } catch (e) { progress.clear(); fail(e.message); }
  progress.clear();

  if (!streaming) {
    const lines = o.count ? formatCount(o, results) : [labelOf(o, results[0])];
    if (lines.length) process.stdout.write(lines.join("\n") + "\n");
  }

  const h = await hint;
  if (h) process.stderr.write(h);
  return 0;
}

// npm installs the bin as a symlink, so argv[1] must be resolved before it can
// be compared with this file; without that a global install runs nothing.
const invokedAs = (() => { try { return realpathSync(process.argv[1] ?? ""); } catch { return ""; } })();
if (invokedAs === fileURLToPath(import.meta.url)) {
  // Set the code and let the process end on its own. A write to a pipe is not
  // always synchronous: a full pipe (the reader is slow, or the runner has
  // capped pipes at a page) queues the rest, and process.exit() drops what is
  // queued. That is how `classify ... | head -c` and CI both saw short output.
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => fail(e.message));
}
