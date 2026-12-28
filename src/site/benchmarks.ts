import { cost, measurements, ms, speedColumns, speedRows, studies } from "../benchmarks";
import { accuracy, traceBenchmark, traceKeys, traceMethods, traceScores } from "../trace-benchmark";
import { esc } from "../ui";

function table(headers: string[], rows: string[][], name: string, type = "") {
  return `<table class="study-table ${type}" aria-label="${esc(name)}">
    <thead><tr>${headers.map(h => `<th scope="col">${h}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map((v,i) => i ? `<td>${v}</td>` : `<th scope="row">${v}</th>`).join("")}</tr>`).join("")}</tbody>
  </table>`;
}

function results(s: typeof studies[number], full: boolean) {
  if (!("n" in s)) return table(speedColumns, full ? speedRows : speedRows.filter(r => ["1","24"].includes(r[0])), s.label, "timing");
  const trace = s.id === "agent-traces";
  const headers = ["Service", trace ? "Both labels" : "Accuracy", "Median", ...(full ? ["p95"] : []), "Cost / 1k"];
  return table(headers, s.rows.map(r => {
    const score = accuracy(r.correct, s.n);
    return [r.name, `<span class="study-score"><i style="--score:${score}"></i><strong>${score}</strong></span>`,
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

function study(s: typeof studies[number], full: boolean) {
  const heading = full ? `<h2 class="t-title">${s.label}</h2>` : "";
  return `<article class="study" data-study="${s.id}"${full ? ` id="${s.id}"` : ""}>
    ${heading}<h3>${s.question}</h3><p>${s.sample}</p>
    ${results(s, full)}
    <p class="study-finding">${s.finding}</p>
    ${full ? details(s) : `<a class="inline" href="/benchmark#${s.id}">View results and methodology ↗</a>`}
  </article>`;
}

export function benchmarkExplorer() {
  return `<fieldset class="study-picker"><legend class="sr-only">Benchmark workload</legend>
    <div class="study-nav">${studies.map((s,i) => `<label data-key="${s.id}"><input type="radio" name="study" value="${s.id}"${i ? "" : " checked"}>${s.label}</label>`).join("")}</div>
    ${studies.map(s => study(s,false)).join("")}
  </fieldset>`;
}

export function benchmarkReport() {
  return `<div class="rail study-report">
    <nav class="study-nav" aria-label="Benchmark workload">${studies.map(s => `<a data-key="${s.id}" href="#${s.id}">${s.label}</a>`).join("")}</nav>
    ${studies.map(s => study(s,true)).join("")}
  </div>`;
}
