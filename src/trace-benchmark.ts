import run from "./trace-benchmark.json";

export const traceMethods = {
  single: ["Classifier Long", "/v1/systemone"],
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
${accuracy(run.all.single.both, run.all.n)} of sessions for Classifier Long and ${accuracy(run.all.raven.both, run.all.n)} for Raven-1.`;

export const traceBenchmark = `Detailed results

${table(run.all)}

We tested text and tool records on December 28, 2026 UTC. One AI reviewer
labeled every session without seeing predictions. A second independently
reviewed ${run.reviewedTwice}. These labels reflect the visible work. Contributors did
not confirm the outcomes. We excluded files and media, limited sessions
per contributor and sampled extra sessions from less common tools. The
mix differs from the full inventory. Training overlap is unknown.

Each method received the same two questions and label choices.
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
Long selected passages from the whole trace. This benchmark used the
earlier full trace API, which combined decisions across windows.

We ran each method with two client workers under varying load. Times
include retries. The median and 95th percentile measure time per session. Cost is
the estimated list price per 1,000 successful sessions. OpenRouter charged
$0 for Raven-1 during the run. Its published rates are at
https://www.langchain.com/blog/raven-1-evaluating-agent-trajectories

Held-out traces

The last ${run.fresh.n} sessions are part of the total above. Both reviewers
labeled them. The same contributors appear in the earlier sample.

${table(run.fresh)}

Try the API at https://classifier.dev/developers#trace-classification`;
