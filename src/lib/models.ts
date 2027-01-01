import {
  LONG_CONTEXT_PRICING,
  ESCALATION_PRICE_PER_THOUSAND,
  INPUT_PRICE_PER_MILLION,
  LIQUID_RETAIL,
  GEMINI_RETAIL,
  MEDIA_MODEL,
  LIQUID_MODEL,
} from "./classification-pricing";
import { JEV_ACCOUNT_MODEL } from "../cost";

export function inlineMedia(input: unknown) {
  return (
    typeof input === "string" &&
    /^data:(image\/|audio\/|video\/|application\/pdf;)/i.test(input)
  );
}

const text = ["text"];
const media = ["image", "audio", "video", "pdf"];
const fastPrice = `$${INPUT_PRICE_PER_MILLION} per million input tokens`;
export const CLASSIFIERS = [
  {
    id: "classifier-auto",
    version: "classifier-auto-v1",
    description: "Classify text, files and documents or ask questions about an agent trace.",
    inputs: [...text, ...media, "document", "trace"],
    pricing:
      "Pay by input type. Documents use original tokens. Traces use the selected input tokens, including questions.",
    rates_usd: {
      trace_per_million_input_tokens: INPUT_PRICE_PER_MILLION,
      document_per_million_tokens: LONG_CONTEXT_PRICING.inputNanodollars / 1000,
    },
    limits: "Up to 10M document tokens or 16 MiB and 10 questions per trace",
    access: "Only Fast text is free",
    providers: [JEV_ACCOUNT_MODEL, LIQUID_MODEL, MEDIA_MODEL],
  },
  {
    id: "classifier-fast",
    version: "classifier-fast-v1",
    description: "Classify text in batches or across multiple dimensions.",
    inputs: text,
    pricing: fastPrice,
    rates_usd: { input_per_million_tokens: INPUT_PRICE_PER_MILLION },
    limits: "32,000 characters per label input",
    access: "Free without a key, subject to public limits",
    providers: [JEV_ACCOUNT_MODEL],
  },
  {
    id: "classifier-smart",
    version: "classifier-smart-v1",
    description: "Review uncertain text decisions with a reasoning model.",
    inputs: text,
    rates_usd: {
      input_per_million_tokens: INPUT_PRICE_PER_MILLION,
      per_escalation: ESCALATION_PRICE_PER_THOUSAND / 1000,
    },
    pricing: `${fastPrice} + $${ESCALATION_PRICE_PER_THOUSAND} per 1,000 escalations`,
    limits: "32,000 characters per input",
    access: "Funded workspace",
    providers: [],
  },
  {
    id: "classifier-omni",
    version: "classifier-omni-v1",
    description: "Classify media with Liquid or Gemini.",
    inputs: media,
    rates_usd: {
      input_per_million_tokens: {
        [LIQUID_MODEL]: LIQUID_RETAIL,
        [MEDIA_MODEL]: GEMINI_RETAIL,
      },
    },
    pricing: `Liquid $${LIQUID_RETAIL.toFixed(6)} or Gemini $${GEMINI_RETAIL.toFixed(6)} per million input tokens`,
    limits: "1 MB JSON, up to 8 typed questions",
    access: "Funded workspace",
    providers: [LIQUID_MODEL, MEDIA_MODEL],
  },
  {
    id: "classifier-long",
    version: "classifier-long-v1",
    description:
      "Answer questions over long text or structured state with source evidence.",
    inputs: ["text", "json"],
    rates_usd: { input_per_million_tokens: INPUT_PRICE_PER_MILLION },
    pricing: `$${INPUT_PRICE_PER_MILLION} per million selected input tokens`,
    limits: "16 MiB JSON on System One, up to 10 questions",
    access: "Funded workspace",
    providers: [],
  },
] as const;
export const DEFAULT_MODEL = "classifier-auto";
