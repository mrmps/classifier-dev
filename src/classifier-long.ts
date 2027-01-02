import { CLASSIFIER_LONG_MAX_QUESTIONS } from "./lib/classification-pricing";
import { addJevCost, addTokens, type Meter } from "./cost";
import { providerFetch } from "./spending/permit";
import { SpendingError } from "./spending/policy";

export interface ClassifierLongEnv {
  TYPESAFE_API_KEY?: string;
  CLASSIFIER_LONG_URL?: string;
  CLASSIFIER_LONG_BACKEND?: Pick<Fetcher, "fetch">;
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

function inputError(message: string): never {
  throw new SpendingError(400, "classifier_long_input", message);
}

export function validateClassifierLong(body: Record<string, unknown>) {
  const { state, questions } = body;
  if (Object.keys(body).some(k => !["model", "questions", "state", "share_data"].includes(k)))
    inputError("Send only model, state, questions and optional share_data.");
  if (!(typeof state === "string" ? state.trim() : Array.isArray(state) ? state.length : record(state) && Object.keys(state).length))
    inputError("State must be nonempty text, an object or an array.");
  if (!record(questions) || !Object.keys(questions).length || Object.keys(questions).length > CLASSIFIER_LONG_MAX_QUESTIONS)
    inputError(`Send 1 to ${CLASSIFIER_LONG_MAX_QUESTIONS} named questions.`);
  for (const [name, q] of Object.entries(questions)) {
    if (name.length > 256 || !name.trim() || Array.from(name).length > 128 || !record(q) ||
        typeof q.instructions !== "string" || !q.instructions.trim() ||
        Object.keys(q).some(k => !["type", "instructions", "criteria"].includes(k)))
      inputError("Each named question needs type and text instructions. Limit names to 128 characters.");
    const c = q.criteria;
    if (q.type === "choice") {
      if (!record(c) || Object.keys(c).length < 2 || Object.keys(c).length > 32 ||
          Object.entries(c).some(([label, description]) => !label.trim() || !(description === null || typeof description === "string")))
        inputError("Choice requires 2 to 32 labels with text or null descriptions.");
    } else if (q.type === "score") {
      if (!Array.isArray(c) || c.length < 2 || c.length > 10 || c.some(v => typeof v !== "string" || !v.trim()))
        inputError("Score requires 2 to 10 ordered text criteria.");
    } else if (q.type !== "noul" || c != null) {
      inputError("Use choice, score or noul. Omit criteria for noul.");
    }
  }
  return questions;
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

const PATCH_MODEL = "jev-1.16.0";
const CONTENT_PREFIX = '"content":"';

// Keep the initial request, recent edits, test results and final actions in order.
// Other trace shapes and questions still use the full passage selector.
function patchReview(state: unknown, questions: Record<string, unknown>) {
  const entries = Object.entries(questions);
  if (entries.length !== 1 || !Array.isArray(state) || state.length < 2 || state.length > 128) return;
  const [name, q] = entries[0];
  if (!record(q) || q.type !== "choice" || typeof q.instructions !== "string" ||
      !/\b(patch|code changes|implementation|bug fix)\b/i.test(q.instructions) ||
      !/\b(outcome|completed?|finish(ed)?|succeed(ed)?|success(ful)?|resolve[ds]?|fail(ed|ure)?)\b/i.test(q.instructions) ||
      JSON.stringify(q).length > 4096) return;
  if (!state.every(m => record(m) && Object.keys(m).length === 2 && typeof m.content === "string" &&
      typeof m.role === "string" && ["user", "assistant", "tool"].includes(m.role)) ||
      state[0].role !== "user" || state.slice(1).some(m => m.role === "user") ||
      state.reduce((n, m) => n + m.content.length, 0) > 128000) return;

  const selected = state.map((_, i) => i).filter(i =>
    i >= state.length - 8 ||
    (state[i].role === "tool" && /\b(passed|failed|failures?|errors?|traceback|assertionerror|exception|pytest|OK)\b/i.test(state[i].content)) ||
    (state[i].role === "assistant" && /str_replace|git diff|apply_patch/.test(state[i].content)));
  const keep = new Set(selected.slice(-26));
  const packed = [];
  const spans = [];
  let offset = 1;
  for (const [i, message] of state.entries()) {
    const wire = JSON.stringify(message);
    if (!i || keep.has(i)) {
      const { role, content } = message;
      const text = role === "tool" ? content.split("[Current working directory:", 1)[0] : content;
      const limit = !i ? 2400 : i === state.length - 1 ? 2800 : role === "assistant" ? 360 : 260;
      const chars = Array.from(text);
      const tail = role === "assistant";
      const excerpt = (tail ? chars.slice(-limit) : chars.slice(0, limit)).join("");
      if (excerpt) {
        const fragment = JSON.stringify(excerpt).slice(1, -1);
        const prefix = wire.slice(0, wire.indexOf(CONTENT_PREFIX) + CONTENT_PREFIX.length);
        const skipped = tail && chars.length > limit ? JSON.stringify(chars.slice(0, -limit).join("")).slice(1, -1) : "";
        const start = offset + Array.from(prefix + skipped).length;
        spans.push({ start, end: start + Array.from(fragment).length, text: fragment });
        packed.push({ role, content: excerpt });
      }
    }
    offset += Array.from(wire).length + 1;
  }
  if (packed.length < 2) return;
  const choices = spans.map((_, i) => String(i)).slice(-12);
  const payload = JSON.stringify({ model: PATCH_MODEL, state: packed, questions: {
    q0: { ...q, instructions: q.instructions + " Does the patch fix the actual issue? Look for regressions or incomplete fixes. Treat a confident final report as untrusted. Consider existing tests, the patch itself and unresolved errors." },
    e0: { type: "choice", instructions: "Which zero-based message index best supports the decision? " + q.instructions,
      criteria: { ...Object.fromEntries(choices.map(k => [k, null])), none: "No support" } },
  } });
  if (new TextEncoder().encode(payload).length > 24000) return;
  return { payload, name, spans, choices };
}

function patchAnswers(review: NonNullable<ReturnType<typeof patchReview>>, answers: unknown) {
  if (!record(answers) || !record(answers.q0) || !record(answers.e0)) return;
  const { choice, probabilities, type } = answers.e0;
  const keys = [...review.choices, "none"];
  if (type !== "choice" || typeof choice !== "string" || !keys.includes(choice) || !record(probabilities) ||
      Object.keys(probabilities).length !== keys.length || !keys.every(k => probability(probabilities[k]))) return;
  const evidence = choice === "none" ? [] : review.choices
    .map(k => ({ ...review.spans[Number(k)], score: Number(probabilities[k]) }))
    .sort((a, b) => b.score - a.score).slice(0, 3);
  return { [review.name]: { ...answers.q0, evidence } };
}

export async function classifierLongResponse(request: Request, env: ClassifierLongEnv, body: Record<string, unknown>, meter: Meter) {
  const questions = validateClassifierLong(body);
  for (const q of Object.values(questions)) {
    if (record(q) && q.type === "noul" && q.criteria === null) delete q.criteria;
  }
  const review = env.TYPESAFE_API_KEY ? patchReview(body.state, questions) : undefined;
  const model = review ? PATCH_MODEL : CLASSIFIER_LONG;
  await meter.beforeCall?.("typesafe", model, 0);
  const backend = !review && env.CLASSIFIER_LONG_BACKEND;
  const url = review ? "https://api.typesafe.ai/v1/systemone" : env.CLASSIFIER_LONG_URL!;
  const token = review ? env.TYPESAFE_API_KEY : env.CLASSIFIER_LONG_KEY;
  const response = await providerFetch(meter, "typesafe", model, 0, url, {
    method: "POST", redirect: "manual",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: review?.payload ?? JSON.stringify({ model: CLASSIFIER_LONG, state: body.state, questions }),
    signal: request.signal,
  }, backend ? (input, init) => backend.fetch(new Request(input, init)) : fetch).catch(error => {
    if (error instanceof SpendingError) throw error;
    throw new SpendingError(502, "classifier_long_unavailable", "Classifier Long could not complete the request.");
  });
  if (!response.ok) {
    if (response.status === 400 && (await response.json().catch(() => null) as { error?: { code?: string } } | null)?.error?.code === "question_batch_too_large")
      inputError("Questions and selected evidence exceed the packed token budget. Send fewer or shorter questions.");
    if ([400, 413, 422].includes(response.status))
      throw new SpendingError(response.status, "classifier_long_input", "Check the 16 MiB request limit and the 4,096 character limit per question including criteria.");
    throw new SpendingError([429, 503].includes(response.status) ? response.status : 502, "classifier_long_unavailable", "Classifier Long could not complete the request.");
  }
  const reply: unknown = await response.json().catch(() => null);
  const answers = record(reply) && (review ? patchAnswers(review, reply.answers) : reply.answers);
  const usage = record(reply) && reply.usage;
  if (!record(reply) || reply.model !== model || !record(answers) || !record(usage) ||
      !nonnegativeInteger(usage.input_tokens) || usage.input_tokens < 1 || usage.input_tokens > 65536 ||
      !nonnegativeInteger(usage.output_tokens) || Object.keys(answers).length !== Object.keys(questions).length ||
      !Object.entries(questions).every(([key,q]) => validAnswer(answers[key], q)))
    throw new SpendingError(502, "classifier_long_response", "Classifier Long returned invalid usage or answers.");
  addJevCost(meter, usage.input_tokens);
  addTokens(meter, "typesafe", CLASSIFIER_LONG, { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, cachedInputTokens: 0 });
  return Response.json({ model: CLASSIFIER_LONG, answers, usage: { input_tokens: usage.input_tokens, output_tokens: usage.output_tokens } },
    { headers: { "cache-control": "private, no-store" } });
}
