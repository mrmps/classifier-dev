import { type Measurement, rebench, publicRuns, publicTable, traceOutcomes, codingColumns, codingMethod, codingRows, codingRuns, cost, measurements, ms, speedColumns, speedRows, studies } from "../benchmarks";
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
  const headers = ["Service", "Accuracy", "Median", ...(home ? [] : ["p95"]), "Cost / 1k"];
  const rows = s.rows.filter(r => view === "direct" || !r.sameBackend);
  return table(headers, rows.map(r => [
    r.name, scoreBar(accuracy(r.correct, s.n), 100 * r.correct / s.n), ms(r.medianMs),
    ...(home ? [] : [ms(r.p95Ms)]), cost(r.usdPer1000),
  ]), s.label, "scores");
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
    <p>These December 2026 runs used the former flat trace price. The 88 mini-SWE-agent sessions also appear in the 163-session development sample. Failed requests count as misses. Prices cover successful answers.</p>
    ${codingRuns.map(run => `<h4>${run.label}</h4><p>${run.note}</p>
      ${table(codingColumns, codingRows(run), run.label)}
      <div class="study-tools"><a class="inline" href="${run.source}">Dataset</a><a class="inline" download href="${run.csv}">Download CSV</a></div>`).join("")}
    <details><summary>How we scored coding agents</summary><p>${codingMethod}</p></details>
  </details>`;
}

function traceChart() {
  const rows = [...rebench.rows].sort((a, b) => b.correct - a.correct);
  const maxCost = Math.max(...rows.map(r => r.usdPer1000));
  const n = rebench.n;
  const auto = rows.find(r => r.name === "Classifier Auto")!;
  const jev = rows.find(r => r.name === "TypeSafe Jev 1.16")!;
  const saving = Math.round(100 * (1 - auto.usdPer1000 / jev.usdPer1000));
  const previous = rebench.previous;
  const difference = auto.correct - jev.correct;
  const points = rows.map(r => {
    const pct = 100 * r.correct / n;
    return `<div class="comparison-row${r.name === "Classifier Auto" ? " ours" : ""}">
      <strong>${r.name}</strong>
      <span class="study-estimate"><b>${accuracy(r.correct, n)}</b> <small>${r.ci.map(x => x.toFixed(1)).join("–")}%</small></span>
      <span class="study-interval" aria-hidden="true" style="--point:${pct}%;--lo:${r.ci[0]}%;--hi:${r.ci[1]}%"></span>
      <span class="study-expense"><i aria-hidden="true" style="width:calc((100% - 8ch) * ${r.usdPer1000 / maxCost})"></i>${cost(r.usdPer1000)}</span>
      <span class="study-wait">${ms(r.medianMs)}</span>
    </div>`;
  }).join("");
  return `<section id="rebench" class="public-study">
    <h3>SWE-rebench · ${n.toLocaleString("en-US")} OpenHands sessions</h3>
    <p>${rebench.description}</p>
    <div class="comparison">
      <div class="comparison-row comparison-key"><span>Service</span><span>Accuracy · 95% CI</span>
        <span class="study-scale"><span>0%</span><span>50%</span><span>100%</span></span><span>Cost / 1k</span><span>Median</span></div>
      ${points}
    </div>
    <p class="study-finding">Auto cost ${saving}% less per session than direct Jev. ${difference === 0 ? "Both made the same number of correct predictions." : `${difference > 0 ? "Auto" : "Jev"} made ${Math.abs(difference)} more correct predictions.`} The network changed between runs, so the latency figures are descriptive.</p>
    <p class="study-note">Dots show accuracy. Lines show 95% confidence intervals. All four services answered every issue.</p>
    <div class="study-tools">
      <details><summary>Compare Auto versions</summary>
        <p>We ran both versions on the same issues. The new version selects evidence at the edge for eligible coding sessions.</p>
        ${table(["Version", "Accuracy", "Median", "Cost / 1k"], [auto, previous].map(r => [
          r.name, accuracy(r.correct, n), ms(r.medianMs), cost(r.usdPer1000),
        ]), "Auto before and after changing evidence selection")}
        <p>The earlier <a class="inline" href="/site/data/rebench-20270101.csv">development sample</a> used a separate set of issues. We excluded them from this comparison.</p>
      </details>
      <details><summary>Outcomes and coverage</summary>
        ${table(["Service", "Passed", "Failed", "Answers", "p95"], rows.map(r => [
          r.name, r.passed + "/" + n/2, r.failedPatches + "/" + n/2, String(n - r.failed), ms(r.p95Ms),
        ]), "Correct predictions by patch outcome, coverage and latency")}
        <p>Passed and failed count correct predictions in each group. Rate limits by service were ${rows.map(r => r.name + " " + r.throttled).join(", ")}. Auto’s accuracy minus Jev’s was ${(100 * (auto.correct - jev.correct) / n).toFixed(1)} percentage points. The paired 95% interval runs from ${jev.autoDifference[0]} to ${jev.autoDifference[1]} points.</p>
      </details>
      <details><summary>Method and prompt</summary><p>${rebench.method}</p><pre>${esc(JSON.stringify(rebench.questions, null, 2))}</pre></details>
      <a class="inline" href="${rebench.source}">Dataset</a>
      <a class="inline" download href="${rebench.csv}">Download CSV</a>
    </div>
  </section>`;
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
    ${s.id === "agent-traces" ? `${traceChart()}
      <details class="previous-study"><summary>Development sample and long-input checks</summary>
        ${primary.filter(r => r.id !== rebench.id).map(publicStudy).join("")}
      </details>` : primary.map(publicStudy).join("")}
    ${s.id === "agent-traces" ? codingResults() : ""}
    ${primary.length ? `<details class="previous-study"><summary>${archive}</summary>${previous}</details>` : previous}
  </article>`;
}

const highlights = [
  [rebench, "Agent traces", "Predict whether a patch passed independent tests from an OpenHands session. Half the patches passed."],
  [publicRuns.find(r => r.id === "mmstar")!, "Images", "Answer multiple-choice questions about images. We measured latency under different loads."],
  [publicRuns.find(r => r.id === "ag-news")!, "News topics", "Classify the full test set into four topics. Latency is per batch of 16 stories."],
  [publicRuns.find(r => r.id === "sst-2")!, "Sentiment", "Identify positive and negative movie reviews on the full validation set. Batches contain up to 16 reviews."],
] as const;

export function benchmarkExplorer() {
  return `<div class="cells cells--2 study-grid">${highlights.map(([run, title, takeaway]) => {
    const id = run.workload;
    const sample = (run.id === rebench.id ? "SWE-rebench" : run.label) + " · " + run.n.toLocaleString("en-US");
    return `<article class="cell" data-study="${id}">
      <h3 class="cell__title"><a href="/benchmark#${run.id === "sst-2" ? run.id : id}">${title} <svg class="i" aria-hidden="true"><use href="#i-arrow-up-right"/></svg></a><small>${sample}</small></h3>
      <p class="cell__body">${takeaway}</p>
      ${scores(run, "home")}
    </article>`;
  }).join("")}</div>
  <div class="study-more">
    <a class="inline" data-study="audio" href="/benchmark#audio">Audio classification ↗</a>
    <a class="inline" data-study="speed" href="/benchmark#speed">Batch speed and throughput ↗</a>
    <a class="inline" data-study="video" href="/benchmark#video">Video classification ↗</a>
  </div>`;
}

export function benchmarkReport() {
  const small = (s: Study) => !("n" in s) || s.id === "video" || s.id === "audio";
  return `<div class="rail study-report">
    <nav class="study-nav" aria-label="Benchmark workload">${studies.map(s => `<a data-key="${s.id}" href="#${s.id}">${s.label}</a>`).join("")}</nav>
    ${studies.filter(s => !small(s)).map(study).join("")}
    ${studies.filter(small).map(s =>
      `<details class="study-archive"><summary>${s.label} · ${"n" in s ? s.n + " samples" : s.sample.split(".")[0]}</summary>${study(s)}</details>`
    ).join("")}
  </div>`;
}
