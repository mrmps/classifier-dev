import { addTokens, type Meter } from "./cost";
import { MEDIA_MODEL, MEDIA_CONTEXT, MEDIA_NANODOLLARS } from "./lib/classification-pricing";
import { providerFetch } from "./spending/permit";
import { SpendingError } from "./spending/policy";

export interface MediaEnv { GEMINI_DECISION_API_KEY?: string }

export function usesGeminiMedia(body: Record<string, unknown> | undefined, env: MediaEnv) {
  return body?.model === MEDIA_MODEL || (!!env.GEMINI_DECISION_API_KEY && (body?.media != null || body?.images != null));
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function probability(value: unknown): value is number {
  return typeof value === "number" && value >= 0 && value <= 1;
}
function invalid(message: string): never {
  throw new SpendingError(400, "invalid_media_request", message);
}
function incomplete(): never {
  throw new SpendingError(502, "media_response", "The media model returned incomplete answers or usage.");
}

function options(question: unknown): string[] {
  if (!object(question) || typeof question.instructions !== "string" || !question.instructions.trim() ||
      Object.keys(question).some(key => !["type", "instructions", "criteria"].includes(key)))
    invalid("Provide text instructions for each media question.");
  const criteria = question.criteria;
  if (question.type === "noul" && criteria == null) return [];
  if (question.type === "choice" && object(criteria) && Object.keys(criteria).length >= 2 &&
      Object.keys(criteria).length <= 255 && Object.values(criteria).every(v => v === null || typeof v === "string"))
    return Object.keys(criteria);
  if (question.type === "score" && Array.isArray(criteria) && criteria.length >= 2 && criteria.length <= 255 &&
      criteria.every(v => typeof v === "string" && v.trim())) return Object.keys(criteria);
  invalid("Use noul, choice with 2–255 labels, or score with 2–255 ordered descriptions.");
}

export async function geminiMediaResponse(request: Request, env: MediaEnv, body: Record<string, unknown>, meter: Meter) {
  if (!env.GEMINI_DECISION_API_KEY) throw new SpendingError(503, "media_unavailable", "Media classification is unavailable.");
  if (body.model !== undefined && (typeof body.model !== "string" || ![MEDIA_MODEL, "imajev-4b", "jev-omni"].includes(body.model)))
    invalid("Use gemini-decision-2 for media classification.");
  if (body.config !== undefined || body.context !== undefined || body.thinking)
    invalid("Put media context in state. Model configuration and thinking are unavailable.");
  const images = body.images != null;
  const files = images ? body.images : typeof body.media === "string" ? [body.media] : body.media;
  if ((images && body.media != null) || !Array.isArray(files) || !files.length || files.length > (images ? 2 : 1))
    invalid("Send one media file or one to two images.");
  const input: Record<string, string>[] = files.map(file => {
    const match = typeof file === "string" && /^data:(image\/(?:jpeg|png|webp|gif)|audio\/(?:wav|mpeg|mp3|mp4|m4a|aac|ogg|opus|flac|webm)|video\/(?:mp4|webm));base64,([A-Za-z0-9+/]+={0,2})$/.exec(file);
    if (!match || (images && !match[1].startsWith("image/")) || (!images && file.length > 900_000))
      invalid("Use a supported inline base64 data URL. The media field allows up to 900,000 characters.");
    const mime = match[1] === "audio/mp4" ? "audio/m4a" : match[1];
    return { type: mime.split("/")[0], mime_type: mime, data: match[2] };
  });
  if (body.state != null && body.state !== "")
    input.unshift({ type: "text", text: typeof body.state === "string" ? body.state : JSON.stringify(body.state) });
  if (!object(body.questions) || !Object.keys(body.questions).length || Object.keys(body.questions).length > 8)
    invalid("Send one to eight questions.");
  const questions = Object.entries(body.questions).map(([id, question]) => {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) invalid("Use 1–64 letters, numbers, hyphens or underscores for question names.");
    const keys = options(question);
    return { id, keys, type: (question as Record<string, unknown>).type };
  });
  await meter.beforeCall?.("google", MEDIA_MODEL, 0);
  const response = await providerFetch(meter, "google", MEDIA_MODEL, 0,
    "https://generativelanguage.googleapis.com/v1beta/decisions", {
      method: "POST", redirect: "manual",
      headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_DECISION_API_KEY },
      body: JSON.stringify({ model: MEDIA_MODEL, input, questions: body.questions }),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
    }).catch(error => {
      if (error instanceof SpendingError) throw error;
      throw new SpendingError(503, "media_unavailable", "Media classification is temporarily unavailable.");
    });
  if (!response.ok) {
    if (response.status === 413) throw new SpendingError(413, "media_too_large", "The media request is too large.");
    if (response.status === 400) invalid("Check the media encoding, size and question criteria.");
    throw new SpendingError(response.status === 429 ? 429 : 503, "media_unavailable", "Media classification is temporarily unavailable.");
  }
  const result: unknown = await response.json().catch(() => null);
  if (!object(result) || !object(result.usage) || !object(result.answers)) incomplete();
  const tokens = result.usage.total_input_tokens;
  if (typeof tokens !== "number" || !Number.isSafeInteger(tokens) || tokens < 1 || tokens > MEDIA_CONTEXT ||
      result.usage.total_output_tokens !== 0 || Object.keys(result.answers).length !== questions.length) incomplete();
  for (const { id, keys, type } of questions) {
    const answer = result.answers[id];
    if (!object(answer) || answer.type !== type || !probability(answer.confidence)) incomplete();
    if (type === "noul") {
      if (!probability(answer.noul)) incomplete();
      continue;
    }
    const probs = answer.probabilities;
    if (!object(probs) || Object.keys(probs).length !== keys.length || keys.some(k => !probability(probs[k])) ||
        Math.abs(keys.reduce((sum, k) => sum + Number(probs[k]), 0) - 1) > 0.0001) incomplete();
    if (type === "choice" ? typeof answer.choice !== "string" || !keys.includes(answer.choice)
      : typeof answer.score !== "number" || !(answer.score >= 0 && answer.score <= keys.length - 1)) incomplete();
  }
  meter.usd += tokens * MEDIA_NANODOLLARS / 1e9;
  addTokens(meter, "google", MEDIA_MODEL, { inputTokens: tokens, outputTokens: 0, cachedInputTokens: 0 });
  return Response.json({ model: MEDIA_MODEL, answers: result.answers, usage: { input_tokens: tokens, output_tokens: 0 } },
    { headers: { "cache-control": "no-store" } });
}
