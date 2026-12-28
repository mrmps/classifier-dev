import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const media = {
  image: ["image/webp", "photos/237.webp", ["dog", "city", "food"]],
  audio: ["audio/mp4", "voicemails/vm-0412.m4a", ["refund", "delivery", "technical support"]],
  video: ["video/mp4", "recordings/export-fails.mp4", ["export failure", "sign-in loop", "download invoice"]],
};
export const names = ["health", "fast", "smart", "long", ...Object.keys(media), "billing", "dashboard"];

function choice(labels, instructions) {
  return { label: { type: "choice", instructions, criteria: Object.fromEntries(labels.map(k => [k, null])) } };
}

async function payload(name) {
  if (name === "long") {
    const log = "Scheduled background sync completed.\n".repeat(500);
    return { model: "classifier-long", state: log + "Final test result: all tests passed.\n" + log,
      questions: choice(["passed", "failed"], "What was the final test result?") };
  }
  if (Object.hasOwn(media, name)) {
    const [type, file, labels] = media[name];
    const bytes = await readFile(new URL("../public/site/assets/ex/" + file, import.meta.url));
    return { model: "gemini-decision-2", state: "", [name === "image" ? "images" : "media"]: [`data:${type};base64,${bytes.toString("base64")}`],
      questions: choice(labels, "Which label fits best?") };
  }
  if (name === "smart") {
    return { items: ["Invoice costs $15. Two transactions for 700 and 800 cents are on my statement."],
      dimensions: { charge: ["overpaid", "paid correct amount", "underpaid"] }, tier: "smart", share_data: false };
  }
  return { items: ["I was charged twice for one invoice"], dimensions: { team: ["billing issue", "technical issue"] },
    tier: "fast", share_data: false };
}

function validate(name, body, data, headers) {
  const tokens = data?.usage?.input_tokens;
  if (!Number.isSafeInteger(tokens) || tokens <= 0) return "schema";
  if (body.model) {
    const answer = data.answers?.label;
    if (data.model !== body.model || answer?.type !== "choice" || !Number.isFinite(answer.confidence)) return "schema";
    if (answer.choice !== (name === "long" ? "passed" : media[name][2][0])) return "label";
    if (name === "long") {
      if (!answer.evidence?.some(e => e.text.includes("all tests passed") && body.state.slice(e.start, e.end) === e.text)) return "evidence";
    } else if (data.usage.output_tokens !== 0) return "schema";
  } else {
    if (data.tier !== body.tier || data.results?.length !== 1) return "schema";
    if (data.usage.fallback !== 0) return "fallback";
    const fields = data.results[0].dimensions;
    if (name === "smart") {
      if (data.usage.escalation_failed || data.usage.escalated !== 1 || fields?.charge?.escalated !== true) return "escalation";
      return fields.charge.label === "paid correct amount" ? "" : "label";
    }
    if (fields?.team?.label !== "billing issue") return "label";
    if (name !== "billing") return "";
  }

  // Check the published contract independently of the production pricing code.
  const nanos = name === "long" ? 1_000_000 : name === "billing" ? tokens * 42 : Math.ceil(tokens * 1000 / 9);
  if (headers.get("x-billed-input-tokens") !== String(name === "long" ? 0 : tokens) ||
      headers.get("x-usage-cost-usd") !== (nanos / 1e9).toFixed(9)) return "billing";
  if (name === "billing" && (data.pricing?.input_tokens !== tokens || data.pricing.total_usd !== nanos / 1e9)) return "billing";
  return "";
}

export async function check(name) {
  if (!names.includes(name)) throw Error("Unknown uptime check");
  const start = performance.now();
  let status = 0;
  const context = {};
  const result = code => ({ name, ok: !code, status, code, ...context, ms: Math.round(performance.now() - start) });
  const key = (name === "smart" && process.env.CLASSIFIER_SMART_MONITOR_KEY) || process.env.CLASSIFIER_MONITOR_KEY;
  if (name !== "health" && !key) return result("missing_key");
  const signal = AbortSignal.timeout(name === "long" ? 60_000 : 30_000);
  async function request(path, body, auth = true) {
    context.path = path;
    status = 0;
    const response = await fetch("https://classifier.dev" + path, {
      method: body ? "POST" : "GET", signal, redirect: "manual",
      headers: { "user-agent": "classifier-uptime/1.0", ...(body && { "content-type": "application/json" }),
        ...(auth && { authorization: "Bearer " + key }) },
      body: JSON.stringify(body),
    });
    status = response.status;
    const revision = response.headers.get("x-classifier-revision");
    const requestId = response.headers.get("x-request-id");
    if (/^[a-f0-9]{12}$/.test(revision)) context.revision = revision;
    if (/^[a-f0-9-]{36}$/.test(requestId)) context.requestId = requestId;
    return response;
  }

  try {
    if (name === "dashboard") {
      const login = await request("/app", undefined, false);
      const location = new URL(login.headers.get("location") || "/", "https://classifier.dev");
      if (![302, 303, 307, 308].includes(status) || location.origin !== "https://classifier.dev" || location.pathname !== "/login")
        return result("login");
    }
    const body = ["dashboard", "health"].includes(name) ? undefined : await payload(name);
    const path = name === "health" ? "/v1/health" : name === "dashboard" ? "/v1/account/balance"
      : body.model ? "/v1/systemone" : "/v1/classify";
    if (body) context.route = body.model ?? body.tier;
    const response = await request(path, body, name !== "health");
    const data = await response.json().catch(() => null);
    if (typeof data?.model === "string" && /^[a-z0-9._/-]{1,100}$/i.test(data.model)) context.model = data.model;
    if (status !== 200) return result(typeof data?.code === "string" && /^[a-z_]{1,64}$/.test(data.code) ? data.code : "http");
    if (name === "health") return result(data?.ok === true && data.service === "classifier.dev" ? "" : "schema");
    if (name === "dashboard") return result(data?.exact === true && data.currency === "USD" ? "" : "schema");
    return result(validate(name, body, data, response.headers));
  } catch (error) {
    if (error.code === "ENOENT") return result("fixture");
    return result(signal.aborted || !status ? "network" : "schema");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const target = process.argv[2];
  const checks = await Promise.all((target === "all" ? names : [target]).map(check));
  console.log(JSON.stringify({ checks }));
  if (checks.some(r => !r.ok)) process.exitCode = 1;
}
