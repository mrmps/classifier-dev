import { isImageRequest } from "./imajev";
import { isJevomniRequest } from "./jevomni";
import { addTokens, type Meter } from "./cost";
import { LIQUID_CONTEXT, LIQUID_MODEL, LIQUID_NANODOLLARS, MEDIA_MODEL, MEDIA_CONTEXT, MEDIA_NANODOLLARS } from "./lib/classification-pricing";
import { providerFetch } from "./spending/permit";
import { SpendingError } from "./spending/policy";

export interface MediaEnv { GEMINI_DECISION_API_KEY?: string; LIQUID_API_KEY?: string }

export function isMediaRequest(body: Record<string, unknown> | undefined) {
  return body?.media != null || body?.model === MEDIA_MODEL || body?.model === LIQUID_MODEL || isImageRequest(body) || isJevomniRequest(body);
}

export function usesHostedMedia(body: Record<string, unknown> | undefined, env: MediaEnv) {
  return body?.model === MEDIA_MODEL || body?.model === LIQUID_MODEL || (!!env.GEMINI_DECISION_API_KEY && (body?.media != null || body?.images != null));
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

export async function mediaResponse(request: Request, env: MediaEnv, body: Record<string, unknown>, meter: Meter) {
  if (!env.GEMINI_DECISION_API_KEY) throw new SpendingError(503, "media_unavailable", "Media classification is unavailable.");
  if (body.model !== undefined && (typeof body.model !== "string" || ![MEDIA_MODEL, LIQUID_MODEL, "imajev-4b", "jev-omni"].includes(body.model)))
    invalid("Use gemini-decision-2 for media classification.");
  if (body.config !== undefined || body.context !== undefined || body.thinking)
    invalid("Put media context in state. Model configuration and thinking are unavailable.");
  const images = body.images != null;
  const files = images ? body.images : typeof body.media === "string" ? [body.media] : body.media;
  if ((images && body.media != null) || !Array.isArray(files) || !files.length || files.length > (images ? 2 : 1))
    invalid("Send one media file or one to two images.");
  const input: Record<string, string>[] = files.map(file => {
    const match = typeof file === "string" && /^data:(image\/(?:jpeg|png|webp|gif)|audio\/(?:wav|mpeg|mp3|mp4|m4a|aac|ogg|opus|flac|webm)|video\/(?:mp4|webm)|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/.exec(file);
    if (!match || (images && !match[1].startsWith("image/")) || (!images && file.length > 900_000))
      invalid("Use a supported inline base64 data URL. The media field allows up to 900,000 characters.");
    const mime = match[1] === "audio/mp4" ? "audio/m4a" : match[1];
    return { type: mime === "application/pdf" ? "document" : mime.split("/")[0], mime_type: mime, data: match[2] };
  });
  if (!object(body.questions) || !Object.keys(body.questions).length || Object.keys(body.questions).length > 8)
    invalid("Send one to eight questions.");
  const questions = Object.entries(body.questions).map(([id, question]) => {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) invalid("Use 1–64 letters, numbers, hyphens or underscores for question names.");
    const keys = options(question);
    return { id, keys, type: (question as Record<string, unknown>).type };
  });
  const state = body.state == null || body.state === "" ? null
    : typeof body.state === "string" ? body.state : JSON.stringify(body.state);
  const mediaType = input[0].type;
  const eligible = mediaType === "image" && input.every(file => file.mime_type !== "image/gif")
    || ["audio/wav", "audio/mpeg", "audio/mp3", "audio/flac", "audio/ogg"].includes(input[0].mime_type);
  const send = async (provider: "liquid" | "google", model: string, url: string, headers: Record<string, string>, payload: unknown) => {
    await meter.beforeCall?.(provider, model, 0);
    return providerFetch(meter, provider, model, 0, url, {
      method: "POST", redirect: "manual", headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(payload), signal: AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
    }).catch(error => {
      if (error instanceof SpendingError) throw error;
      throw new SpendingError(503, "media_unavailable", "Media classification is temporarily unavailable.");
    });
  };
  let response: Response | undefined;
  const pinnedLiquid = body.model === LIQUID_MODEL;
  if (pinnedLiquid && !eligible) invalid("Liquid does not support this media format.");
  if (pinnedLiquid && !env.LIQUID_API_KEY) throw new SpendingError(503, "media_unavailable", "Liquid is unavailable.");
  if ((body.model === undefined || pinnedLiquid) && eligible && env.LIQUID_API_KEY) {
    response = await send("liquid", LIQUID_MODEL, "https://api.liquid.ai/decisions/v1/systemone",
      { authorization: "Bearer " + env.LIQUID_API_KEY },
      { model: LIQUID_MODEL, state, [mediaType === "audio" ? "audio" : "images"]: files, questions: body.questions });
    // Liquid enforces the combined text, media and question limit before inference.
    if ([400, 413, 422].includes(response.status)) {
      if (pinnedLiquid) invalid("Liquid rejected this file or context. Use classifier-auto to allow Gemini.");
      response = undefined;
    }
  }
  const liquid = response !== undefined;
  if (!response) {
    if (state !== null) input.unshift({ type: "text", text: state });
    response = await send("google", MEDIA_MODEL, "https://generativelanguage.googleapis.com/v1beta/decisions",
      { "x-goog-api-key": env.GEMINI_DECISION_API_KEY }, { model: MEDIA_MODEL, input, questions: body.questions });
  }
  if (!response.ok) {
    if (response.status === 413) throw new SpendingError(413, "media_too_large", "The media request is too large.");
    if (response.status === 400) invalid("Check the media encoding, size and question criteria.");
    throw new SpendingError(response.status === 429 ? 429 : 503, "media_unavailable", "Media classification is temporarily unavailable.");
  }
  const result: unknown = await response.json().catch(() => null);
  if (!object(result) || !object(result.usage) || !object(result.answers)) incomplete();
  if (liquid && result.model !== LIQUID_MODEL) incomplete();
  const tokens = liquid ? result.usage.input_tokens : result.usage.total_input_tokens;
  if (typeof tokens !== "number" || !Number.isSafeInteger(tokens) || tokens < 1 || tokens > (liquid ? LIQUID_CONTEXT : MEDIA_CONTEXT) ||
      (liquid ? result.usage.output_tokens : result.usage.total_output_tokens) !== 0 || Object.keys(result.answers).length !== questions.length) incomplete();
  for (const { id, keys, type } of questions) {
    const answer = result.answers[id];
    if (!object(answer) || answer.type !== type || ((!liquid || type !== "noul") && !probability(answer.confidence))) incomplete();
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
  const model = liquid ? LIQUID_MODEL : MEDIA_MODEL;
  meter.usd += tokens * (liquid ? LIQUID_NANODOLLARS : MEDIA_NANODOLLARS) / 1e9;
  addTokens(meter, liquid ? "liquid" : "google", model, { inputTokens: tokens, outputTokens: 0, cachedInputTokens: 0 });
  return Response.json({ model, answers: result.answers, usage: { input_tokens: tokens, output_tokens: 0 } },
    { headers: { "cache-control": "no-store" } });
}
