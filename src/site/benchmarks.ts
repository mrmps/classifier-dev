import { cost, measurements, ms, speedColumns, speedRows, studies } from "../benchmarks";
import { accuracy, traceBenchmark, traceKeys, traceMethods, traceScores } from "../trace-benchmark";
import { esc } from "../ui";

function table(headers: string[], rows: string[][], name: string, type = "") {
  return `<table class="study-table ${type}" aria-label="${esc(name)}">
    <thead><tr>${headers.map(h => `<th scope="col">${h}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map((v,i) => i ? `<td>${v}</td>` : `<th scope="row">${v}</th>`).join("")}</tr>`).join("")}</tbody>
  </table>`;
}

function scoreBar(value: string, percent: number) {
  return `<span class="study-score"><i style="--score:${percent}%"></i><strong>${value}</strong></span>`;
}

function results(s: typeof studies[number], full: boolean) {
  if (!("n" in s)) {
    if (full) return table(speedColumns, speedRows, s.label, "timing");
    const batch = s.rows.filter(r => r.batch === 24);
    const peak = Math.max(...batch.map(r => r.itemsPerSecond));
    return table(["Service", "Stories/s", "Median", "p95"], batch.map(r => [
      r.api, scoreBar(r.itemsPerSecond.toFixed(1), 100 * r.itemsPerSecond / peak), ms(r.medianMs), ms(r.p95Ms),
    ]), s.label);
  }
  const trace = s.id === "agent-traces";
  const headers = ["Service", trace ? "Both labels" : "Accuracy", "Median", ...(full ? ["p95"] : []), "Cost / 1k"];
  return table(headers, s.rows.map(r => {
    return [r.name, scoreBar(accuracy(r.correct, s.n), 100 * r.correct / s.n),
      ms(r.medianMs), ...(full ? [ms(r.p95Ms)] : []), cost(r.usdPer1000)];
  }), s.label, "scores");
}

function details(s: typeof studies[number]) {
  const counts = "n" in s ? s.rows.map(r => `${r.name} ${r.correct}/${s.n} (${r.failed} failed)`).join(" · ") : "";
  const trace = s.id === "agent-traces";
  return `${trace ? table(["Service", "Task", "Outcome", "Both"], traceKeys.map(k => [
      traceMethods[k][0], ...(["task","outcome","both"] as const).map(m => accuracy(traceScores[k][m], traceScores.n)),
    ]), "Agreement with AI review by question") : ""}
    <div class="study-tools">
      <details><summary>${counts ? "Method and counts" : "How we measured speed"}</summary>
        ${counts ? `<p>${counts}</p>` : ""}<p>${s.method}</p>
        ${trace ? `<pre>${esc(traceBenchmark)}</pre>` : ""}
      </details>
      ${"source" in s && s.source ? `<a class="inline" href="${esc(s.source)}">Dataset</a>` : ""}
      ${trace ? "" : `<a class="inline" download href="${measurements(s.id)}">Download CSV</a>`}
    </div>`;
}

function study(s: typeof studies[number]) {
  return `<article class="study" data-study="${s.id}" id="${s.id}">
    <h2 class="t-title">${s.label}</h2><h3>${s.question}</h3><p>${s.sample}</p>
    ${results(s, true)}
    <p class="study-finding">${s.finding}</p>
    ${details(s)}
  </article>`;
}

const captions: Record<string, string> = {
  "agent-traces": "Task and outcome match AI review on 434 sessions.",
  "text-classification": "Four-way topic classification on 1,720 AG News stories.",
  speed: "24 stories per request, with three requests in flight.",
  video: "100 UCF101 clips. Both APIs used Gemini Decision 2.",
  audio: "100 ESC-10 sound clips. One failed call counted as wrong.",
  images: "234 identical JPEGs. Timing differed by concurrency.",
};

export function benchmarkExplorer() {
  return `<div class="cells cells--2 study-grid">${studies.map(s => `
    <article class="cell" data-study="${s.id}">
      <h3 class="cell__title"><a href="/benchmark#${s.id}">${s.label} <svg class="i" aria-hidden="true"><use href="#i-arrow-up-right"/></svg></a></h3>
      <p class="cell__body">${captions[s.id]}</p>
      ${results(s, false)}
    </article>`).join("")}</div>`;
}

export function benchmarkReport() {
  return `<div class="rail study-report">
    <nav class="study-nav" aria-label="Benchmark workload">${studies.map(s => `<a data-key="${s.id}" href="#${s.id}">${s.label}</a>`).join("")}</nav>
    ${studies.map(study).join("")}
  </div>`;
}
