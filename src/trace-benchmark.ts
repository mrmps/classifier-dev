import run from "./trace-benchmark.json";

export const traceMethods = {
  adaptive: ["Classifier Long", "experimental second pass"],
  single: ["Classifier Long", "one pass"],
  full: ["Full trace API", "/v1/traces"],
  raven: ["Raven-1", "LangChain"],
} as const;

export const traceKeys = Object.keys(traceMethods) as (keyof typeof traceMethods)[];
export const traceScores = run.all;
export const accuracy = (correct: number, total: number) => `${(100 * correct / total).toFixed(1)}%`;
export const seconds = (n: number) => `${n.toFixed(2)}s`;
export const listPrice = (n: number) => `$${n.toFixed(2)}`;

function table(sample: typeof run.all) {
  const header = ["Method", "Task", "Outcome", "Both", "Median", "p95", "$/1k"];
  const rows = traceKeys.map(key => {
    const [name, variant] = traceMethods[key];
    const r = sample[key];
    return [`${name} (${variant})`, ...[r.task, r.outcome, r.both].map(n => accuracy(n, sample.n)),
      seconds(r.median), seconds(r.p95), listPrice(r.perThousand)];
  });
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map(row => row[i].length)));
  const line = (row: string[]) => "  " + row.map((value, i) => value.padEnd(widths[i])).join("  ").trimEnd();
  return [line(header), "  " + "-".repeat(line(header).length - 2), ...rows.map(line)].join("\n");
}

export const traceIntro = `We asked each method to identify the task and its outcome in ${run.all.n}
redacted SellTraces sessions. Both labels matched the AI review on
${accuracy(run.all.single.both, run.all.n)} of sessions for Classifier Long in one pass and ${accuracy(run.all.raven.both, run.all.n)} for Raven-1.`;

export const traceBenchmark = `AGENT TRACES

${traceIntro}

${table(run.all)}

We tested text and tool records on December 28, 2026 UTC. One AI reviewer
labeled every session without seeing predictions. A second independently
reviewed ${run.reviewedTwice}. These labels reflect the visible work. Contributors did
not confirm the outcomes. We excluded files and media, limited sessions
per contributor and sampled extra sessions from less common tools. The
mix differs from the full inventory. Training overlap is unknown.

Each method received the same two initial questions and label choices.
We counted exact matches to the first reviewer's labels.

  "Which type of work did the user ask for in this session? If requests
  are short, use earlier context, tools and replies."

  build_feature, fix_bug, refactor, write_tests, devops, data_analysis,
  write_docs, writing, explain_or_research, review, design, planning,
  operations, learning, unclear

  "By the end of this session, was the request done? Read the closing
  reply and evidence from tools, errors and checks."

  completed, partial, failed, unclear

Raven-1 received the messages with roles mapped to its format. Classifier
Long selects passages from the whole trace. The full trace API processes
windows and combines the answers.

The experimental workflow ran Long separately. Only an outcome of
"unclear" triggered another call (${run.secondPasses} sessions). We asked Long to
compare the request with the final reply, tools and last three checks,
ignoring earlier errors fixed later. We kept the original task label and
replaced the outcome. The API does not run this second pass.
We counted failures after retries as misses (${run.all.adaptive.failures} in this workflow).

Times include retries on successful sessions. We ran methods under varying
load, with one client worker for the experimental workflow and two for the
others. The median and 95th percentile measure time per session. Cost is
the estimated list price per 1,000 successful sessions. OpenRouter charged
$0 for Raven-1 during the run. Its published rates are at
https://www.langchain.com/blog/raven-1-evaluating-agent-trajectories

HELD-OUT TRACES

The last ${run.fresh.n} sessions are part of the total above. We selected these
sessions after fixing the second-pass rule. They came from contributors
also represented in the first sample. Both reviewers labeled them.

${table(run.fresh)}

Try the API at https://classifier.dev/developers#trace-classification`;
