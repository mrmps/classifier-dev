import { accuracy, listPrice, seconds, traceKeys, traceMethods, traceScores } from "../trace-benchmark";

type Metric = keyof typeof traceScores.single;

function chart(title: string, metrics: [Metric, string, string][]) {
  const controls = metrics.map(([key, label], i) =>
    `<button type="button" aria-pressed="${i === 0}" aria-controls="trace-${key}">${label}</button>`);
  const panels = metrics.map(([key, label, explanation], i) => {
    const isAccuracy = key === "both" || key === "task" || key === "outcome";
    const max = isAccuracy ? traceScores.n : Math.max(...traceKeys.map(k => traceScores[k][key]));
    const rows = traceKeys.map(k => {
      const [name, variant] = traceMethods[k];
      const n = traceScores[k][key];
      const value = isAccuracy ? accuracy(n, max) : key === "perThousand" ? listPrice(n) : seconds(n);
      return `<div class="bars__row${k === "adaptive" ? " is-us" : ""}">
        <span class="bars__name">${name}<small>${variant}</small></span>
        <span class="bars__track"><span class="bars__bar" style="--v:${n / max}"></span></span>
        <span class="bars__num">${value}</span>
      </div>`;
    });
    return `<div id="trace-${key}"${i ? " hidden" : ""}>
      <p class="cell__body">${explanation}</p>
      <div class="bars" role="group" aria-label="${label}">${rows.join("")}</div>
    </div>`;
  });
  return `<div class="cell" data-rise data-trace-chart>
    <div class="cell__top"><h3 class="cell__title">${title}</h3>
      <div class="seg" role="group" aria-label="${title}">${controls.join("")}</div>
    </div>
    <div aria-live="polite">${panels.join("")}</div>
  </div>`;
}

export function traceCharts() {
  const sample = `<a class="inline" href="/benchmark#agent-traces">${traceScores.n} redacted traces</a>`;
  return chart("Agent traces", [
    ["both", "Both", `Task and outcome matched AI review across ${sample}.`],
    ["task", "Task type", `The type of work matched AI review across ${sample}.`],
    ["outcome", "Outcome", `The result of the work matched AI review across ${sample}.`],
  ]) + chart("Trace performance", [
    ["median", "Median", "Median time per trace, including retries. Lower is faster."],
    ["p95", "p95", "95% of successful requests finished within this time."],
    ["perThousand", "Cost", "List price per 1,000 traces. Raven-1 was free during the run."],
  ]);
}
