import { addJevCost, addTokens, type Meter } from "./cost";
import { providerFetch } from "./spending/permit";
import { SpendingError } from "./spending/policy";

export interface ClassifierLongEnv {
  CLASSIFIER_LONG_URL?: string;
  CLASSIFIER_LONG_KEY?: string;
  APP_ACCOUNTS_ENABLED?: string;
  SPENDING_ENABLED?: string;
}

export const CLASSIFIER_LONG = "classifier-long";
export const LONG_REQUEST_BYTES = 16 * 1024 * 1024;
export const isClassifierLong = (body?: Record<string, unknown>) => body?.model === CLASSIFIER_LONG;

export function classifierLongEnabled(env: ClassifierLongEnv): boolean {
  if (!env.CLASSIFIER_LONG_KEY || !env.CLASSIFIER_LONG_URL || env.SPENDING_ENABLED !== "true" || env.APP_ACCOUNTS_ENABLED !== "true") return false;
  try {
    const url = new URL(env.CLASSIFIER_LONG_URL);
    return url.pathname === "/v1/systemone" && !url.username && !url.password && !url.search && !url.hash &&
      (url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "127.0.0.1"));
  } catch { return false; }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
const probability = (value: unknown) => typeof value === "number" && value >= 0 && value <= 1;
const nonnegativeInteger = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;

export function validateClassifierLong(body: Record<string, unknown>) {
  if (!Object.hasOwn(body, "state") || Object.keys(body).some(k => !["model", "questions", "state", "share_data"].includes(k)) ||
      !record(body.questions) || !Object.keys(body.questions).length || Object.keys(body.questions).length > 10 ||
      Object.values(body.questions).some(q => !record(q) || !["noul", "choice", "score"].includes(String(q.type)) ||
        (q.type === "choice" && (!record(q.criteria) || Object.keys(q.criteria).length < 2)) ||
        (q.type === "score" && (!Array.isArray(q.criteria) || q.criteria.length < 2))))
    throw new SpendingError(400, "invalid_request", "Send state and 1 to 10 named Noul, Choice or Score questions.");
  return body.questions;
}

function validAnswer(answer: unknown, question: unknown): boolean {
  if (!record(answer) || !record(question) || answer.type !== question.type || !Array.isArray(answer.evidence) || answer.evidence.length > 3 ||
      !answer.evidence.every(e => record(e) && typeof e.text === "string" && !!e.text &&
        nonnegativeInteger(e.start) && nonnegativeInteger(e.end) && e.end - e.start === Array.from(e.text).length && probability(e.score))) return false;
  if (answer.type === "noul") return probability(answer.noul);
  const keys = Object.keys(question.criteria as object);
  const probabilities = answer.probabilities;
  if (!probability(answer.confidence) || !record(probabilities) || Object.keys(probabilities).length !== keys.length ||
      !keys.every(k => probability(probabilities[k]))) return false;
  if (answer.type === "choice") return typeof answer.choice === "string" && keys.includes(answer.choice);
  const legend = answer.legend;
  return record(legend) && keys.every(k => Object.hasOwn(legend, k)) &&
    typeof answer.score === "number" && answer.score >= 0 && answer.score <= keys.length - 1;
}

export async function classifierLongResponse(request: Request, env: ClassifierLongEnv, body: Record<string, unknown>, meter: Meter) {
  const questions = validateClassifierLong(body);
  for (const q of Object.values(questions)) {
    if (record(q) && q.type === "noul" && q.criteria === null) delete q.criteria;
  }
  await meter.beforeCall?.("typesafe", CLASSIFIER_LONG, 0);
  const response = await providerFetch(meter, "typesafe", CLASSIFIER_LONG, 0, env.CLASSIFIER_LONG_URL!, {
    method: "POST", redirect: "error",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.CLASSIFIER_LONG_KEY}` },
    body: JSON.stringify({ model: CLASSIFIER_LONG, state: body.state, questions }),
    signal: request.signal,
  });
  if (!response.ok) {
    if ([400, 413, 422].includes(response.status))
      throw new SpendingError(response.status, "classifier_long_input", "Check the state size and question format.");
    throw new SpendingError(response.status === 429 ? 429 : 502, "classifier_long_unavailable", "Classifier Long could not complete the request.");
  }
  const reply: unknown = await response.json().catch(() => null);
  const answers = record(reply) && reply.answers;
  const usage = record(reply) && reply.usage;
  if (!record(reply) || reply.model !== CLASSIFIER_LONG || !record(answers) || !record(usage) ||
      !nonnegativeInteger(usage.input_tokens) || usage.input_tokens < 1 || usage.input_tokens > 65536 ||
      !nonnegativeInteger(usage.output_tokens) || Object.keys(answers).length !== Object.keys(questions).length ||
      !Object.entries(questions).every(([key,q]) => validAnswer(answers[key], q)))
    throw new SpendingError(502, "classifier_long_response", "Classifier Long returned invalid usage or answers.");
  addJevCost(meter, usage.input_tokens);
  addTokens(meter, "typesafe", CLASSIFIER_LONG, { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, cachedInputTokens: 0 });
  return Response.json({ model: CLASSIFIER_LONG, answers, usage: { input_tokens: usage.input_tokens, output_tokens: usage.output_tokens } },
    { headers: { "cache-control": "private, no-store" } });
}
