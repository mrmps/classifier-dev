import { codingColumns, codingMethod, codingRows, codingRuns, cost, measurements, ms, speedColumns, speedRows, studies } from "../benchmarks";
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

type Study = typeof studies[number];

function results(s: Study, view: "home" | "report" | "direct") {
  if (!("n" in s)) return table(speedColumns, speedRows, s.label, "timing");
  if ("codingRuns" in s) {
    const columns = ["Service", "Task", "Outcome", "Median"];
    const rows = s.rows.filter((_, i) => traceKeys[i] !== "full").map(r => [
      r.name, `<strong>${accuracy(r.task, s.n)}</strong>`, `<strong>${accuracy(r.outcome, s.n)}</strong>`, ms(r.medianMs),
    ]);
    return table(columns, rows, "Agent sessions matching the independent AI review");
  }
  const home = view === "home";
  const headers = ["Service", "Accuracy", "Median", ...(home ? ["Cost / 1M"] : ["p95", "Cost / 1k"])];
  const rows = s.rows.filter(r => view === "direct" || !("sameBackend" in r && r.sameBackend));
  return table(headers, rows.map(r => [
    r.name, scoreBar(accuracy(r.correct, s.n), 100 * r.correct / s.n), ms(r.medianMs),
    ...(home ? [million(r.usdPer1000)] : [ms(r.p95Ms), cost(r.usdPer1000)]),
  ]), s.label, "scores");
}

function million(perThousand: number) {
  const amount = perThousand * 1000;
  return "$" + amount.toLocaleString("en-US", { maximumFractionDigits: amount < 100 ? 2 : 0 });
}

function details(s: Study) {
  const counts = "n" in s ? s.rows.map(r => `${r.name} ${r.correct}/${s.n} (${r.failed} failed)`).join(" · ") : "";
  const trace = s.id === "agent-traces";
  return `${trace ? `<details><summary>Combined scores and attachment processing</summary>${table(["Service", "Task", "Outcome", "Both"], traceKeys.map(k => [
      traceMethods[k][0], ...(["task","outcome","both"] as const).map(m => accuracy(traceScores[k][m], traceScores.n)),
    ]), "Agreement with AI review by question")}</details>` : ""}
    <div class="study-tools">
      <details><summary>${counts ? "Method and counts" : "How we measured speed"}</summary>
        ${counts ? `<p>${counts}</p>` : ""}<p>${s.method}</p>
        ${trace ? `<pre>${esc(traceBenchmark)}</pre>` : ""}
      </details>
      ${"source" in s && s.source ? `<a class="inline" href="${esc(s.source)}">Dataset</a>` : ""}
      ${trace ? "" : `<a class="inline" download href="${measurements(s.id)}">Download CSV</a>`}
    </div>`;
}

function codingResults() {
  return `<section id="coding-agents" class="coding-runs">
    <h3>Did the patch pass independent tests?</h3>
    <p>We asked each service to predict the result from the session alone. Failed requests count as misses. Prices cover successful answers.</p>
    ${codingRuns.map(run => `<h4>${run.label}</h4><p>${run.note}</p>
      ${table(codingColumns, codingRows(run), run.label)}
      <div class="study-tools"><a class="inline" href="${run.source}">Dataset</a><a class="inline" download href="${run.csv}">Download CSV</a></div>`).join("")}
    <details><summary>How we scored coding agents</summary><p>${codingMethod}</p></details>
  </section>`;
}

function study(s: Study) {
  const video = s.id === "video";
  const speed = s.id === "speed";
  const text = s.id === "text-classification";
  const comparison = video ? "Compare Auto with direct Gemini calls" : "Compare all APIs, including direct Jev";
  return `<article class="study" data-study="${s.id}" id="${s.id}">
    <h2 class="t-title">${s.label}</h2><h3>${s.question}</h3><p>${s.sample}</p>
    ${video ? "" : speed ? table(["Batch", "Median", "p95", "Stories/s"], speedRows.filter(r => r[1] === "Fast").map(([batch, , ...metrics]) => [batch, ...metrics]), "Classifier Auto by batch size") : results(s, "report")}
    <p class="study-finding">${s.finding}</p>
    ${video || speed || text ? `<details><summary>${comparison}</summary>${results(s, "direct")}</details>` : ""}
    ${details(s)}
    ${s.id === "agent-traces" ? codingResults() : ""}
  </article>`;
}

const highlights = [
  ["agent-traces", "434 agent sessions", "Auto matched the AI reviewer on 60 more tasks than Raven. Outcome measures whether the agent finished."],
  ["images", "234 image questions", "Auto cost about $8 per million images versus $122 for Gemini. One answer separated them."],
  ["audio", "100 five-second recordings", "Auto identified 16 more sounds than Gemini at 91% lower cost per successful call."],
  ["text-classification", "1,720 news stories", "Auto cost 48% less per story than Gemini, with a median response time of 179 ms."],
];

export function benchmarkExplorer() {
  return `<div class="cells cells--2 study-grid">${highlights.map(([id, sample, takeaway]) => {
    const s = studies.find(item => item.id === id)!;
    return `<article class="cell" data-study="${id}">
      <h3 class="cell__title"><a href="/benchmark#${id}">${s.label} <svg class="i" aria-hidden="true"><use href="#i-arrow-up-right"/></svg></a><small>${sample}</small></h3>
      <p class="cell__body">${takeaway}</p>
      ${results(s, "home")}
    </article>`;
  }).join("")}</div>
  <div class="study-more">
    <a class="inline" data-study="speed" href="/benchmark#speed">Batch speed and throughput ↗</a>
    <a class="inline" data-study="video" href="/benchmark#video">Video classification ↗</a>
  </div>`;
}

export function benchmarkReport() {
  return `<div class="rail study-report">
    <nav class="study-nav" aria-label="Benchmark workload">${studies.map(s => `<a data-key="${s.id}" href="#${s.id}">${s.label}</a>`).join("")}</nav>
    ${studies.map(study).join("")}
  </div>`;
}
