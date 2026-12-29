import { CLASSIFIERS, DEFAULT_MODEL } from "../lib/models";
import { CLASSIFIER_LONG_PRICE_USD, GEMINI_RETAIL, INPUT_PRICE_PER_MILLION, LIQUID_RETAIL, LONG_CONTEXT_PRICING } from "../lib/classification-pricing";
import { esc } from "../ui";
import { COPY } from "./doc";
import { sitePage } from "./shell";

const intro = "Send your data and the decision you need. Omit model to use classifier-auto. Only standard Fast text is free for agents. Use a funded workspace key for other inputs.";
const examples = [
  {
    id: "text", title: "Text", guide: "quickstart",
    description: "Classify each message independently. Send up to 1,000 inputs at a time.",
    pricing: `Free within public limits. Funded workspaces pay $${INPUT_PRICE_PER_MILLION} per million input tokens.`,
    body: { inputs: ["Sign-in failed.", "I need a receipt."], labels: ["access", "billing"], share_data: false },
  },
  {
    id: "media", title: "Images, audio, video and PDFs", guide: "images-audio-and-video",
    description: "Send a file as a data URL. Replace the dots below with base64 data, or use the CLI to classify a directory.",
    pricing: `$${LIQUID_RETAIL.toFixed(6)} or $${GEMINI_RETAIL.toFixed(6)} per million input tokens, depending on the provider.`,
    body: { input: "data:image/jpeg;base64,...", labels: ["receipt", "photo"] },
  },
  {
    id: "document", title: "Documents", guide: "long-context",
    description: "Give one label to an entire document of up to 10 million tokens. Large uploads return a job URL.",
    pricing: `Text over 32,000 characters costs $${LONG_CONTEXT_PRICING.inputNanodollars / 1000} per million original tokens. Shorter inputs use text pricing.`,
    body: { input: "This agreement renews automatically each year.", labels: ["auto-renewal", "manual renewal"], share_data: false },
  },
  {
    id: "trace", title: "Agent traces", guide: "trace-classification",
    description: "Keep the conversation and tool results in order. Ask about the whole session and inspect supporting excerpts when available.",
    pricing: `$${CLASSIFIER_LONG_PRICE_USD} per successful request for up to 10 questions and 16 MiB of JSON.`,
    body: { trace: [{ role: "user", content: "Run the tests." }, { role: "tool", content: "12 passed." }],
      questions: { verified: { type: "noul", instructions: "Did the tests pass?" } } },
  },
].map(item => ({ ...item, path: item.id === "trace" ? "/v1/systemone" : "/v1/classify",
  sample: JSON.stringify(item.body, null, 2) }));

const overrides = CLASSIFIERS.filter(m => m.id !== DEFAULT_MODEL);
const advanced = "Only set model when you need a particular route. Smart review is opt-in. GET /v1/models lists versions and provider pins.";
export const MODELS = [
  "classifier.dev models", intro,
  ...examples.map(m => [m.title.toUpperCase(), "", m.description, m.pricing, "", "    POST " + m.path,
    "    " + m.sample.replaceAll("\n", "\n    ")].join("\n")),
  "ADVANCED SETTINGS", advanced, ...overrides.map(m => [m.id, m.description, m.pricing, m.limits].join(" ")),
].join("\n\n");

export function modelsPage(signedIn: boolean) {
  const rows = examples.map(m => `<section class="cells prow" id="${m.id}">
    <div class="cell prow__head">
      <h2 class="prow__title">${m.title}</h2>
      <p class="cell__body">${esc(m.description)}</p>
      <a href="/app/playground?preset=${m.id}" class="btn btn--sm btn--soft">Try in Playground</a>
    </div>
    <div class="cell prow__body">
      <p><code>POST ${m.path}</code></p>
      <div class="codeblock"><pre tabindex="0"><code class="language-json">${esc(m.sample)}</code></pre>${COPY}</div>
      <p>${esc(m.pricing)} <a class="inline" href="/developers#${m.guide}">API guide</a></p>
    </div>
  </section>`).join("");
  return sitePage({
    title: "Classifier Auto, classifier.dev", desc: intro, kind: "models", path: "/models", signedIn,
    body: `<section class="sec pg-head" id="classifier-auto"><div class="rail"><div class="pg-head__copy">
      <h1 class="t-title pg-head__title">Classifier Auto</h1>
      <p class="pg-head__lede">${intro}</p>
      <div class="prow__acts"><a class="btn btn--accent btn--sm" href="/app/playground">Try in Playground</a>
      <a class="btn btn--soft btn--sm" href="/benchmark">Benchmarks</a></div>
    </div></div></section>
    <div class="sec prows"><div class="rail">${rows}
      <details class="cell"><summary>Advanced model settings</summary><p class="cell__body">${advanced}</p>
      ${overrides.map(m => `<p class="cell__body" id="${m.id}"><code>${m.id}</code> ${esc(m.description)} ${esc(m.pricing)}</p>`).join("")}
      <a class="inline" href="/v1/models">JSON catalog</a></details>
    </div></div>`,
  });
}
