import { type Measurement, publicRuns, publicTable, traceOutcomes, codingColumns, codingMethod, codingRows, codingRuns, cost, measurements, ms, speedColumns, speedRows, studies } from "../benchmarks";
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
  return scores(s, view);
}

function scores(s: { label: string; n: number; rows: Measurement[] }, view: "home" | "report" | "direct") {
  const home = view === "home";
  const headers = ["Service", "Accuracy", "Median", ...(home ? ["Cost / 1M"] : ["p95", "Cost / 1k"])];
  const rows = s.rows.filter(r => view === "direct" || !r.sameBackend);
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
  return `<details id="coding-agents" class="coding-runs previous-study"><summary>Earlier samples from OpenHands and mini-SWE-agent</summary>
    <h3>Did the patch pass independent tests?</h3>
    <p>These December 2026 runs used the former flat trace price. The 88 mini-SWE-agent sessions also appear in the 163 above. Failed requests count as misses. Prices cover successful answers.</p>
    ${codingRuns.map(run => `<h4>${run.label}</h4><p>${run.note}</p>
      ${table(codingColumns, codingRows(run), run.label)}
      <div class="study-tools"><a class="inline" href="${run.source}">Dataset</a><a class="inline" download href="${run.csv}">Download CSV</a></div>`).join("")}
    <details><summary>How we scored coding agents</summary><p>${codingMethod}</p></details>
  </details>`;
}

function publicStudy(run: typeof publicRuns[number]) {
  const [headers, ...rows] = publicTable(run);
  const [outcomeHeaders, ...outcomeRows] = traceOutcomes;
  return `<section class="public-study" id="${run.id}">
    <h3>${run.label} · ${run.n.toLocaleString("en-US")} ${run.workload === "agent-traces" ? "sessions" : "examples"}</h3>
    <p>${run.description}</p>
    ${table(headers, rows, run.label)}
    ${run.id === "verified" ? `<p class="study-finding">Of the 44 patches that passed and 119 that failed, how many did each service identify correctly?</p>
      ${table(outcomeHeaders, outcomeRows, "Correct predictions by actual patch outcome")}` : ""}
    <div class="study-tools">
      <details><summary>Method and counts</summary><p>${run.rows.map(r => `${r.name} ${r.correct}/${run.n} (${r.failed} failed requests)`).join(" · ")}</p><p>${run.method}</p></details>
      <a class="inline" href="${esc(run.source)}">Dataset</a>
      <a class="inline" download href="${run.csv}">Download CSV</a>
    </div>
  </section>`;
}

function study(s: Study) {
  const video = s.id === "video";
  const speed = s.id === "speed";
  const text = s.id === "text-classification";
  const comparison = video ? "Compare Auto with direct Gemini calls" : "Compare all APIs, including direct Jev";
  const primary = publicRuns.filter(r => r.workload === s.id);
  const previous = `<h3>${s.question}</h3><p>${s.sample}</p>
    ${video ? "" : speed ? table(["Batch", "Median", "p95", "Stories/s"], speedRows.filter(r => r[1] === "Fast").map(([batch, , ...metrics]) => [batch, ...metrics]), "Classifier Auto by batch size") : results(s, "report")}
    <p class="study-finding">${s.finding}</p>
    ${video || speed || text ? `<details><summary>${comparison}</summary>${results(s, "direct")}</details>` : ""}
    ${details(s)}`;
  const archive = s.id === "agent-traces" ? "AI review of 434 redacted sessions" : text ? "Earlier AG News sample" : "Earlier mixed image sample";
  return `<article class="study" data-study="${s.id}" id="${s.id}">
    <h2 class="t-title">${s.label}</h2>
    ${primary.map(publicStudy).join("")}
    ${s.id === "agent-traces" ? codingResults() : ""}
    ${primary.length ? `<details class="previous-study"><summary>${archive}</summary>${previous}</details>` : previous}
  </article>`;
}

function headlineTable(s: Study) {
  if (s.id === "agent-traces") {
    const [headers, ...rows] = traceOutcomes;
    return table(headers, rows.map(([service, passed, failed, value]) =>
      [service, passed, failed, scoreBar(value, parseFloat(value))]), "Correct predictions by actual patch outcome");
  }
  if (s.id === "text-classification") {
    const runs = publicRuns.filter(r => r.workload === s.id);
    return table(["Service", ...runs.map(r => r.label)], runs[0].rows.map(service => [
      service.name, ...runs.map(r => `<strong>${accuracy(r.rows.find(row => row.name === service.name)!.correct, r.n)}</strong>`),
    ]), "Text classification accuracy by dataset", "text-results");
  }
  if (s.id === "images") {
    const run = publicRuns.find(r => r.id === "mmstar")!;
    return scores(run, "home");
  }
  return results(s, "home");
}

const highlights = [
  ["agent-traces", "SWE-bench Verified · 163 runs", "Which patches passed independent tests? Counts show how many each service correctly identified from the trace alone."],
  ["images", "MMStar · 1,500 questions", "Auto cost 94% less per answer. Gemini got 70 more questions right. We measured latency under different loads."],
  ["audio", "ESC-10 · 100 recordings", "Auto identified 16 more sounds than Gemini at 91% lower cost per successful call."],
  ["text-classification", "8,472 examples", "Accuracy on the full AG News topic test and SST-2 sentiment validation set."],
];

export function benchmarkExplorer() {
  return `<div class="cells cells--2 study-grid">${highlights.map(([id, sample, takeaway]) => {
    const s = studies.find(item => item.id === id)!;
    return `<article class="cell" data-study="${id}">
      <h3 class="cell__title"><a href="/benchmark#${id}">${s.label} <svg class="i" aria-hidden="true"><use href="#i-arrow-up-right"/></svg></a><small>${sample}</small></h3>
      <p class="cell__body">${takeaway}</p>
      ${headlineTable(s)}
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
