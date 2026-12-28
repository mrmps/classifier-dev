import { setTimeout as sleep } from "node:timers/promises";

function connection(options) {
  const endpoint = options.endpoint ?? (process.env.CLASSIFY_ENDPOINT || process.env.CLASSIFIER_ENDPOINT || "https://classifier.dev");
  const apiKey = options.apiKey ?? (process.env.CLASSIFY_API_KEY || process.env.CLASSIFIER_API_KEY);
  return { endpoint, apiKey, timeoutMs: options.timeoutMs ?? 180_000 };
}

export async function listModels(options = {}) {
  const { endpoint, timeoutMs } = connection(options);
  const response = await fetch(new URL("/v1/models", endpoint), { redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
  const data = await response.json();
  if (!response.ok || !Array.isArray(data?.classifiers)) throw new Error(data?.error || "The API returned no classifier models.");
  return data.classifiers;
}

async function post(path, body, options) {
  const { endpoint, apiKey, timeoutMs } = connection(options);
  const headers = { "content-type": "application/json" };
  if (apiKey) headers.authorization = "Bearer " + apiKey;
  const response = await fetch(new URL(path, endpoint), {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(timeoutMs), headers,
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${data?.error || data?.code || "Classification failed"}`);
  return response.status === 202 ? waitDocument({ endpoint, apiKey, timeoutMs }, data) : data;
}

export async function trace(messages, questions, options = {}) {
  if (!Array.isArray(messages) || !messages.length) throw new Error("Supply a nonempty array of trace messages.");
  if (!connection(options).apiKey) throw new Error("Agent traces require a funded workspace key (CLASSIFY_API_KEY).");
  const result = await post("/v1/systemone", {
    model: "classifier-auto", trace: messages, questions, share_data: false,
  }, options);
  for (const [key, q] of Object.entries(questions)) {
    const answer = result?.answers?.[key];
    if (answer?.type !== q.type || !Array.isArray(answer.evidence) ||
        (q.type === "choice" && !Object.hasOwn(q.criteria, answer.choice))) {
      throw new Error("The API returned an invalid trace answer.");
    }
  }
  return result;
}

export async function classify(input, labels, options = {}) {
  const { model = "classifier-auto", providerModel, instructions, shareData } = options;
  const result = await post("/v1/classify", {
    input, labels, model, provider_model: providerModel, instructions, share_data: shareData,
  }, options);
  if (result?.results?.length !== 1 || !labels.includes(result.results[0]?.label))
    throw new Error("The API returned an invalid classification.");
  return result;
}

export async function waitDocument(o, accepted) {
  const url = new URL(accepted.status_url, o.endpoint);
  if (url.origin !== new URL(o.endpoint).origin) throw new Error("The API returned an invalid job URL.");
  if (o.document !== undefined && !process.env.CLASSIFY_NO_PROGRESS) process.stderr.write(`classify: document accepted; waiting for ${accepted.id}\n`);
  const deadline = Date.now() + (Number(process.env.CLASSIFY_JOB_TIMEOUT) || 86400) * 1000;
  let failures = 0;
  while (Date.now() < deadline) {
    let response;
    try {
      response = await fetch(url, { headers: { authorization: `Bearer ${o.apiKey}` }, redirect: "error", signal: AbortSignal.timeout(o.timeoutMs) });
    } catch {
      if (++failures >= 5) throw new Error(`Polling interrupted. Your job continues at ${url}`);
      await sleep(2000); continue;
    }
    const job = await response.json().catch(() => ({}));
    if (response.ok && job.status === "finished") return job.result;
    if (job.status === "failed") throw new Error(job.error?.message || "Document classification failed; the reservation was refunded.");
    if (!response.ok && response.status !== 429 && response.status < 500)
      throw new Error(job.error || `Unable to read job: HTTP ${response.status}`);
    if (!response.ok && ++failures >= 5) throw new Error(`Polling interrupted. Your job continues at ${url}`);
    if (response.ok) failures = 0;
    await sleep(Math.min(30, Math.max(1, Number(response.headers.get("retry-after")) || 2)) * 1000);
  }
  throw new Error(`Stopped waiting. Check your job at ${url}`);
}
