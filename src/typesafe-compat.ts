import { providerFetch } from "./spending/permit";
import { SpendingError } from "./spending/policy";
import { normalizeLabels } from "./privacy";
import { readTier } from "./query";
/**
 * Wire-compatible TypeSafe API surface.
 *
 * The official clients already own request construction, validation and
 * response decoding. Keeping this adapter as a transparent pass-through means
 * new question fields and model aliases continue to work without a second,
 * subtly different implementation in classifier.dev.
 */

import { addJevCost, addTokens, JEV_ACCOUNT_MODEL, type Meter } from "./cost";

const TYPESAFE_ORIGIN = "https://api.typesafe.ai";
const PRIVATE_REQUEST_HEADERS = /^(x-classifier-share-data$|authorization|cookie|host|content-length|connection|forwarded|cf-|x-forwarded-|x-real-ip$|true-client-ip$|fly-client-ip$)/i;

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function unsupportedSystemOneInput(value: unknown, imagesEnabled = false): { code: "bad_model" | "bad_tier" | "images_unsupported"; error: string } | null {
  const body = object(value);
  if (readTier(body?.tier) === "smart") return { code: "bad_tier", error: "Use POST /v1/classify with a funded workspace key for Smart classification." };
  if (body?.model === "dgemma") return { code: "bad_model", error: "This model is no longer available." };
  // Jev-Omni validates its own media, and reads it whether or not imajev is on.
  if (body?.model === "jev-omni") return null;
  if (!imagesEnabled && body?.images !== undefined && body.images !== null) return { code: "images_unsupported", error: "Image inputs are not supported by this endpoint." };
  return null;
}

/** One System One question is one decision for classifier.dev quota purposes. */
export function typeSafeDecisionCount(body: string): number {
  try {
    const parsed: unknown = JSON.parse(body);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return 1;
    const questions = (parsed as Record<string, unknown>).questions;
    if (!questions || typeof questions !== "object" || Array.isArray(questions)) return 1;
    return Math.max(1, Object.keys(questions).length);
  } catch {
    // Let TypeSafe return its native validation response. Invalid requests are
    // still admitted as one decision so they cannot bypass the request limit.
    return 1;
  }
}

/** Choice keys are labels; question names, instructions and state are not. */
export function typeSafeLabelSets(body: string): { labels: string[]; cost: number }[] {
  try {
    const questions = object(object(JSON.parse(body))?.questions);
    if (!questions) return [];
    const sets = new Map<string, { labels: string[]; cost: number }>();
    for (const value of Object.values(questions)) {
      const question = object(value);
      const criteria = question?.type === "choice" ? object(question.criteria) : null;
      const labels = criteria ? Object.keys(criteria) : [];
      if (labels.length < 2 || labels.some(label => !label.trim())) continue;
      const key = normalizeLabels(labels);
      const set = sets.get(key) ?? { labels, cost: 0 };
      set.cost++;
      sets.set(key, set);
    }
    return [...sets.values()];
  } catch {
    return [];
  }
}

/**
 * Responses this adapter made itself because TypeSafe never answered. Keyed by
 * the object rather than read from the body, so nothing TypeSafe returns can
 * pass for our own failure.
 */
const LOCAL_FAILURES = new WeakMap<Response, "typesafe" | "timeout">();

/** The analytics reason for a non-2xx passthrough: our own failure code, or TypeSafe's status. */
export function typeSafeFailureReason(response: Response): string {
  return LOCAL_FAILURES.get(response) ?? `typesafe_${response.status}`;
}

/** Forward one official TypeSafe SDK request using the service credential. */
export async function typeSafeCompatibleResponse(
  request: Request,
  apiKey: string | undefined,
  body?: string,
  meter?: Meter,
): Promise<Response> {
  if (!apiKey) {
    return Response.json(
      { error: "The TypeSafe-compatible endpoint is temporarily unavailable." },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }

  const incoming = new URL(request.url);
  const upstream = new URL(`${incoming.pathname}${incoming.search}`, TYPESAFE_ORIGIN);
  upstream.searchParams.delete("share_data");
  // Preserve SDK-supplied request options, including custom tracing headers,
  // while keeping the caller's credential, cookies and edge identity private.
  const headers = new Headers();
  for (const [name, value] of request.headers) {
    if (!PRIVATE_REQUEST_HEADERS.test(name)) headers.append(name, value);
  }
  headers.set("authorization", `Bearer ${apiKey}`);

  // Only trusted account execution supplies this hook. Reserve the maximum
  // provider exposure before the paid request leaves the Worker.
  // Pin aliases to the priced model; unexpected response models stay held for review.
  if (meter?.beforeCall && body) {
    let parsed;
    try { parsed = JSON.parse(body); } catch { throw new SpendingError(400, "invalid_request", "Send valid JSON."); }
    if (parsed.model && !["jev-latest", JEV_ACCOUNT_MODEL].includes(parsed.model)) throw new SpendingError(400, "unpriced_model", "This TypeSafe model is not configured for spending.");
    body = JSON.stringify({ ...parsed, model: JEV_ACCOUNT_MODEL });
  }
  await meter?.beforeCall?.("typesafe", JEV_ACCOUNT_MODEL, 0);

  let response: Response;
  try {
    response = await providerFetch(meter, "typesafe", JEV_ACCOUNT_MODEL, 0, upstream, {
      method: request.method,
      headers,
      body,
      signal: request.signal,
    });
  } catch (error) {
    // A spending refusal is ours, not TypeSafe's; the caller receives it as
    // the spending error and analytics must not count it as a provider 502.
    if (error instanceof SpendingError) throw error;
    const code = error instanceof Error && error.name === "TimeoutError" ? "timeout" : "typesafe";
    const failure = Response.json(
      { error: "TypeSafe is temporarily unavailable.", code },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
    LOCAL_FAILURES.set(failure, code);
    return failure;
  }

  if (response.ok && meter) {
    const payload = object(await response.clone().json().catch(() => null));
    const usage = object(payload?.usage);
    const model = typeof payload?.model === "string" && payload.model ? payload.model : "";
    if (model) {
      addJevCost(meter, usage?.input_tokens);
      addTokens(meter, "typesafe", model, {
        inputTokens: usage?.input_tokens,
        outputTokens: usage?.output_tokens,
      });
    }
  }

  // Keep response metadata additive so future official SDK behavior does not
  // require a matching deploy here. API responses must never set browser state.
  const responseHeaders = new Headers(response.headers);
  responseHeaders.delete("set-cookie");
  responseHeaders.set("cache-control", "no-store");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders,
  });
}
