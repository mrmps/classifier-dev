import { textStudy, ms } from "../benchmarks";
import { CLASSIFIERS, DEFAULT_MODEL } from "../lib/models";
import { accuracy, seconds, traceScores } from "../trace-benchmark";
import { esc } from "../ui";
import benchmark from "../vs-jev.json";
import { COPY } from "./doc";
import { sitePage } from "./shell";

const intro = "Start with classifier-auto. It routes ordinary text to Fast, media to Omni and long documents to Long. Choose Smart to review uncertain labels. Only Fast text is free for agents.";
const examples = {
  "classifier-auto": { input: "My invoice was charged twice.", labels: ["billing", "support"] },
  "classifier-fast": { inputs: ["Sign-in failed.", "I need a receipt."], labels: ["access", "billing"] },
  "classifier-smart": { input: "I upgraded but my account still says Free.", labels: ["billing", "technical"] },
  "classifier-omni": { input: "data:image/jpeg;base64,...", labels: ["receipt", "photo"] },
  "classifier-long": { input: "Build failed. Retried after fixing the import. All tests passed.", labels: ["resolved", "open"] },
};

function measurement(id: string) {
  if (id === "classifier-long") {
    const { n, single } = traceScores;
    return `Both labels matched AI review on ${accuracy(single.both, n)} of ${n} agent sessions. Median time was ${seconds(single.median)} per session.`;
  }
  if (id === "classifier-fast") {
    const fast = textStudy.rows[0];
    return `${accuracy(fast.correct, textStudy.n)} accuracy on 1,720 AG News stories. Median request time was ${ms(fast.medianMs)} across batches of 1 to 24 stories.`;
  }
  if (id === "classifier-smart") {
    const { n, rows } = benchmark.summary.ag_news;
    const row = rows.smart;
    return `${(row.acc * 100).toFixed(2)}% accuracy on AG News, ${row.ms_item.toFixed(1)} ms per item averaged over a batch of ${n} (${benchmark.measured}).`;
  }
  return "";
}

const models = CLASSIFIERS.map(model => ({
  ...model,
  sample: JSON.stringify({ model: model.id, ...examples[model.id] }, null, 2),
  score: measurement(model.id),
  note: model.id === "classifier-omni" ? "Replace the dots with your file’s base64 data." : "",
}));

export const MODELS = [
  "classifier.dev models", intro,
  "POST https://classifier.dev/v1/classify with JSON. Only Fast text is free for agents. Send a funded workspace key for paid models.",
  "Use a version ID to pin the routing policy. For supported models, provider_model selects the underlying model.",
  "GET https://classifier.dev/v1/models for the catalog. See https://classifier.dev/benchmark for evaluation details.",
  ...models.map(m => [m.id.toUpperCase(), "", m.description, m.inputs.join(", "), m.pricing, m.access, m.limits,
    `Version ${m.version}`, m.providers.length && `Provider pins ${m.providers.join(", ")}`, m.score, m.note, "\n    " + m.sample.replaceAll("\n", "\n    ")].filter(Boolean).join("\n")),
].join("\n\n");

export function modelsPage(signedIn: boolean) {
  const rows = models.map(m => `<section class="cells prow" id="${m.id}">
    <div class="cell prow__head">
      <h2 class="prow__title">${m.id}</h2>
      <p class="cell__body">${esc(m.description)}</p>
      <a href="/app/playground?preset=${m.id}" class="btn btn--sm ${m.id === DEFAULT_MODEL ? "btn--accent" : "btn--soft"}">Try in Playground</a>
    </div>
    <div class="cell prow__body">
      <p><strong>${esc(m.pricing)}</strong><br>${esc(m.access)} · ${esc(m.limits)}</p>
      <p>${esc(m.inputs.map(t => t === "pdf" || t === "json" ? t.toUpperCase() : t[0].toUpperCase() + t.slice(1)).join(" · "))}</p>
      <p>Version <code>${m.version}</code>${m.providers.length ? "<br>Provider pins " + m.providers.map(p => `<code>${esc(p)}</code>`).join(", ") : ""}</p>
      ${m.score ? `<p><a href="/benchmark${m.id === "classifier-long" ? "#agent-traces" : m.id === "classifier-fast" ? "#text-classification" : "#against-the-model-it-runs-on"}">${esc(m.score)}</a></p>` : ""}
      <details><summary>Example request</summary>
        <p><code>POST /v1/classify</code></p>
        ${m.note ? `<p>${esc(m.note)}</p>` : ""}
        <div class="codeblock"><pre tabindex="0"><code class="language-json">${esc(m.sample)}</code></pre>${COPY}</div>
      </details>
    </div>
  </section>`).join("");
  return sitePage({
    title: "Models, classifier.dev", desc: intro, kind: "models", path: "/models", signedIn,
    body: `<section class="sec pg-head"><div class="rail"><div class="pg-head__copy">
      <h1 class="t-title pg-head__title">Models</h1>
      <p class="pg-head__lede">${intro}</p>
      <div class="prow__acts"><a class="btn btn--soft btn--sm" href="/developers">API guide</a>
      <a class="btn btn--soft btn--sm" href="/benchmark">Benchmarks</a>
      <a class="btn btn--soft btn--sm" href="/v1/models">JSON catalog</a></div>
    </div></div></section>
    <div class="sec prows"><div class="rail">${rows}
      <div class="cells prow"><div class="cell prow__head"><h2 class="prow__title">Choosing a version</h2></div>
      <div class="cell prow__body"><p>Send the model ID in <code>model</code> on <code>POST /v1/classify</code>. Use its version ID to pin the routing policy. To select a specific provider model, set <code>provider_model</code> to a supported pin.</p>
      <p>Only Fast text is free for agents. Paid routes require a workspace key with paid credits or an active paid plan.</p></div></div>
    </div></div>`,
  });
}
