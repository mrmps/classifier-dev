import type { ModelTokenUsage } from "../cost";

export const MEDIA_MODEL = "gemini-decision-2";
export const MEDIA_CONTEXT = 262_144;
export const MEDIA_NANODOLLARS = 100;

export const LIQUID_MODEL = "d1.3";
export const LIQUID_CONTEXT = 65_536;
export const LIQUID_NANODOLLARS = 20;

// Gross margin = (retail - provider cost) / retail. Round once per request.
const MEDIA_COST_PERCENT = 90;
export const LIQUID_RETAIL = LIQUID_NANODOLLARS / 1000 * 100 / MEDIA_COST_PERCENT;
export const GEMINI_RETAIL = MEDIA_NANODOLLARS / 1000 * 100 / MEDIA_COST_PERCENT;

function mediaRetail(tokens: number, costPerToken: number) {
  const cost = BigInt(tokens) * BigInt(costPerToken);
  const percent = BigInt(MEDIA_COST_PERCENT);
  return (cost * 100n + percent - 1n) / percent;
}

export function mediaCharge(tokens: number, model = MEDIA_MODEL) {
  if (model === LIQUID_MODEL) {
    if (!Number.isSafeInteger(tokens) || tokens < 1 || tokens > LIQUID_CONTEXT) throw new Error("Invalid Liquid usage.");
    return { version: "d1.3-retail-v2", nanodollars: mediaRetail(tokens, LIQUID_NANODOLLARS) };
  }
  if (!Number.isSafeInteger(tokens) || tokens < 1 || tokens > MEDIA_CONTEXT) throw new Error("Invalid media usage.");
  return { version: "gemini-decision-2-retail-v2", nanodollars: mediaRetail(tokens, MEDIA_NANODOLLARS) };
}

export const CLASSIFICATION_PRICING = {
  version: "2026-09-22-input-escalation-v1",
  inputNanodollars: 42,
  escalationNanodollars: 2_000_000,
} as const;

export const INPUT_PRICE_PER_MILLION = CLASSIFICATION_PRICING.inputNanodollars / 1000;
export const ESCALATION_PRICE_PER_THOUSAND = CLASSIFICATION_PRICING.escalationNanodollars / 1e6;

export const CLASSIFIER_LONG_PRICE_USD = 0.001;
export const CLASSIFIER_LONG_MAX_QUESTIONS = 10;
export const CLASSIFIER_LONG_CHARGE = {
  version: "2026-12-26-classifier-long-v1",
  nanodollars: BigInt(CLASSIFIER_LONG_PRICE_USD * 1e9),
} as const;

export const LONG_CONTEXT_PRICING = {
  version: "2026-09-23-original-context-v1",
  inputNanodollars: 84,
  tokenizer: "cl100k_base",
  basis: "original_context_tokens",
} as const;

export function longContextCharge(contextTokens: number) {
  if (!Number.isSafeInteger(contextTokens) || contextTokens < 0)
    throw new Error("Invalid long-context billing count.");
  return { version: LONG_CONTEXT_PRICING.version,
    nanodollars: BigInt(contextTokens) * BigInt(LONG_CONTEXT_PRICING.inputNanodollars) };
}

export function classificationCharge(inputTokens: number, escalations: number) {
  if (!Number.isSafeInteger(inputTokens) || inputTokens < 0 || !Number.isSafeInteger(escalations) || escalations < 0)
    throw new Error("Invalid classification billing counts.");
  return { version: CLASSIFICATION_PRICING.version,
    nanodollars: BigInt(inputTokens) * BigInt(CLASSIFICATION_PRICING.inputNanodollars)
      + BigInt(escalations) * BigInt(CLASSIFICATION_PRICING.escalationNanodollars) };
}

export function classificationInputTokens(tokens: ModelTokenUsage[]): number | null {
  // Only answered primary calls count. Recovery and Smart provider costs are ours.
  const primary = tokens.filter(row => row.provider === "typesafe" || row.provider === "vercel" || row.provider === "runpod" || row.provider === "google" || row.provider === "liquid");
  return primary.every(row => row.inputTokens !== null)
    ? primary.reduce((sum, row) => sum + row.inputTokens!, 0) : null;
}
