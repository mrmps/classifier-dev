import panel from "./rebench.json";
import results from "./public-results.json";
import { accuracy, traceBenchmark, traceKeys, traceMethods, traceScores } from "./trace-benchmark";

export type Measurement = {
  name: string;
  correct: number;
  medianMs: number;
  p95Ms: number;
  usdPer1000: number;
  failed: number;
  sameBackend?: boolean;
};
type Study = {
  id: string;
  label: string;
  question: string;
  sample: string;
  finding: string;
  method: string;
  source?: string;
  n: number;
  rows: Measurement[];
};

export const codingMethod = "December 2026, under the former flat trace price. We predicted whether a patch would pass independent tests using the complete message history. We withheld grading metadata and balanced outcomes, so scores reflect this sample. We called Auto’s trace backend directly as classifier-long with state and sharing disabled. Jev received the same array and Gemini received compact JSON. Three workers rotated call order without retries. Accuracy includes failures as misses. Latency and cost cover successful requests only. Direct costs use $0.042 per million input tokens for Jev and $0.10 for Gemini. We omit rates and accuracy when only one request succeeded.";

export const codingRuns = [
  {
    label: "mini-SWE-agent",
    n: 88,
    note: "88 SWE-bench Verified sessions from 10 repositories. We paired all 44 resolved runs with 44 unresolved runs selected by issue ID hash. Four Classifier requests returned HTTP 503. On the 84 sessions all three answered, both Classifier and Jev scored 73 correct and Gemini scored 62.",
    source: "https://huggingface.co/datasets/tarsur385/qwen3-30b-a3b-instruct-2507-swebench-verified-mini-swe-agent/tree/58389eb5426db5a3ae6159faa37498072b4735ff",
    csv: "/site/data/mini-traces-20261228.csv",
    rows: [
      { name: "Classifier Auto", correct: 73, answered: 84, medianMs: 361.56, p95Ms: 574.22, usdPer1000: 1.0 },
      { name: "TypeSafe Jev 1.16", correct: 76, answered: 88, medianMs: 149.58, p95Ms: 442.29, usdPer1000: 0.340774 },
      { name: "Gemini Decision 2", correct: 64, answered: 88, medianMs: 332.94, p95Ms: 790.89, usdPer1000: 0.858934 },
    ],
  },
  {
    label: "OpenHands",
    n: 50,
    note: "50 SWE-rebench sessions from 47 repositories. We selected 25 resolved and 25 unresolved issues in the 125–165 kB band by trajectory ID hash. Gemini counted 26,699 to 56,598 input tokens. Jev exceeded its token limit on 49 sessions. A single answer cannot support a meaningful comparison.",
    source: "https://huggingface.co/datasets/nebius/SWE-rebench-openhands-trajectories/tree/35455389ab51bf5e2306bfd436ef72d0f98bf882",
    csv: "/site/data/large-traces-20261228.csv",
    rows: [
      { name: "Classifier Auto", correct: 31, answered: 50, medianMs: 668.1, p95Ms: 1383.89, usdPer1000: 1.0 },
      { name: "TypeSafe Jev 1.16", correct: 1, answered: 1, medianMs: 348.13, p95Ms: 348.13, usdPer1000: 1.103928 },
      { name: "Gemini Decision 2", correct: 30, answered: 50, medianMs: 842.38, p95Ms: 1619.0, usdPer1000: 4.203898 },
    ],
  },
];

export const codingColumns = ["Service", "Answered", "Accuracy", "Median", "Cost / 1k"];
export function codingRows(run: typeof codingRuns[number]) {
  return run.rows.map(r => [
    r.name, `${r.answered}/${run.n}`,
    ...(r.answered > 1 ? [accuracy(r.correct, run.n), ms(r.medianMs), cost(r.usdPer1000)] : ["—", "—", "—"]),
  ]);
}

const traces = {
  codingRuns, codingMethod,
  id: "agent-traces", label: "Agent traces",
  question: "What did the agent work on, and did it finish?",
  sample: "434 redacted sessions. Task measures agreement with an independent AI reviewer on what the user asked for. Outcome measures agreement on whether the agent finished.",
  finding: "Classifier Auto matched the reviewer on 60 more tasks. Raven matched 11 more outcomes. Auto returned the median result in 426 ms.",
  method: "Each method chose from 15 tasks and 4 outcomes. We tested the trace route directly as classifier-long. It selects passages. The separate attachment route combines answers across windows. Two workers timed each session including retries. Prices use commercial rates. Raven was free through OpenRouter during this run. The sample mixes session lengths and does not establish performance at a specific token count.",
  n: traceScores.n,
  rows: traceKeys.map(key => {
    const r = traceScores[key];
    return { name: traceMethods[key][0], task: r.task, outcome: r.outcome, correct: r.both, medianMs: r.median * 1000, p95Ms: r.p95 * 1000, usdPer1000: r.perThousand, failed: r.failures };
  }),
};

export const textStudy: Study = {
  id: "text-classification", label: "Text",
  question: "Which news desk should receive this story?",
  sample: "1,720 AG News test stories, evenly split across world, sports, business and science & technology.",
  finding: "Auto cost 48% less per story than Gemini Decision 2. Median request time was 179 ms versus 326 ms. Gemini classified 44 more stories correctly.",
  method: "We sampled 430 AG News test stories per topic without replacement (seed 20261228). Auto used Jev 1.13 and agreed with direct Jev on 1,709 stories. Each service got the same stories in the same batches of 1, 4, 5, 9 and 24. We scored individual stories against the dataset labels. Latency is per request, cost per 1,000 stories. Classifier reported usage and direct Jev used the same 257,049 tokens at $0.042 per million. Gemini Decision 2 ran afterward with JSON text and 208,417 tokens at $0.10 per million. All 600 requests succeeded.",
  source: "https://huggingface.co/datasets/fancyzhx/ag_news/tree/eb185aade064a813bc0b7f42de02595523103ca4",
  n: 1720,
  rows: [
    { name: "Classifier Auto", correct: 1538, medianMs: 178.6, p95Ms: 366.4, usdPer1000: 0.006276778, failed: 0 },
    { name: "TypeSafe Jev 1.13", sameBackend: true, correct: 1543, medianMs: 70.5, p95Ms: 118.8, usdPer1000: 0.006276778, failed: 0 },
    { name: "Gemini Decision 2", correct: 1582, medianMs: 325.7, p95Ms: 836.8, usdPer1000: 0.01211727, failed: 0 },
  ],
};

export const speed = {
  id: "speed", label: "Speed",
  question: "How much does batching help?",
  sample: "40 requests per batch size per API on AG News. Three requests in flight at a time.",
  finding: "Batching 24 stories raised Auto throughput from 16 to 285 stories per second. Median request time increased by 16 ms.",
  method: "Auto used Jev 1.13. One client ran shuffled blocks without warmups or retries. Gemini ran after Fast and direct Jev. Median and p95 measure the full request. Throughput divides completed stories by elapsed wall time for each block. Network location and service load affect both.",
  rows: [
    { batch: 1, api: "Fast", medianMs: 169.5, p95Ms: 266.4, itemsPerSecond: 15.94 },
    { batch: 1, api: "Jev direct", medianMs: 63.9, p95Ms: 106.8, itemsPerSecond: 39.87 },
    { batch: 1, api: "Gemini", medianMs: 224.8, p95Ms: 465.5, itemsPerSecond: 11.92 },
    { batch: 4, api: "Fast", medianMs: 191.1, p95Ms: 292.1, itemsPerSecond: 55.25 },
    { batch: 4, api: "Jev direct", medianMs: 67.0, p95Ms: 153.8, itemsPerSecond: 152.54 },
    { batch: 4, api: "Gemini", medianMs: 273.4, p95Ms: 659.2, itemsPerSecond: 36.36 },
    { batch: 5, api: "Fast", medianMs: 164.6, p95Ms: 396.6, itemsPerSecond: 73.22 },
    { batch: 5, api: "Jev direct", medianMs: 66.7, p95Ms: 111.2, itemsPerSecond: 201.58 },
    { batch: 5, api: "Gemini", medianMs: 439.8, p95Ms: 1288.9, itemsPerSecond: 21.95 },
    { batch: 9, api: "Fast", medianMs: 178.7, p95Ms: 333.5, itemsPerSecond: 133.71 },
    { batch: 9, api: "Jev direct", medianMs: 71.3, p95Ms: 114.1, itemsPerSecond: 341.12 },
    { batch: 9, api: "Gemini", medianMs: 318.8, p95Ms: 670.1, itemsPerSecond: 73.0 },
    { batch: 24, api: "Fast", medianMs: 185.9, p95Ms: 448.9, itemsPerSecond: 284.9 },
    { batch: 24, api: "Jev direct", medianMs: 84.5, p95Ms: 122.3, itemsPerSecond: 783.6 },
    { batch: 24, api: "Gemini", medianMs: 336.0, p95Ms: 656.8, itemsPerSecond: 191.1 },
  ],
};

const mediaMethod = "We sent the same bytes and ten choices to each API, alternating call order with up to three workers. Client time includes upload and response parsing. We counted failures as misses and used successful calls for latency and cost. Auto uses reported charges and Gemini uses input tokens at $0.10 per million.";

const video: Study = {
  id: "video", label: "Video",
  question: "Does routing video through Auto preserve the model’s answers?",
  sample: "100 silent UCF101 clips from 2 to 17 seconds. Ten actions, including archery, pitching and bench presses.",
  finding: "Auto used Gemini Decision 2 for video and returned the same label as a direct call on all 100 clips. Both paths classified 96 correctly.",
  method: `This compares API delivery with the same model. We selected ten source groups per action by path hash across the train, validation and test splits (80, 5 and 15 clips). This is a sample of ten classes, separate from the official UCF101 test. We used full clips at 12 fps in H.264. ${mediaMethod}`,
  source: "https://huggingface.co/datasets/sayakpaul/ucf101-subset/tree/b9984b8d2a95e4a1879e1b071e9433858d0bc24a",
  n: 100,
  rows: [
    { name: "Classifier Auto", correct: 96, medianMs: 965.7, p95Ms: 1878.3, usdPer1000: 0.06135599, failed: 0 },
    { name: "Gemini Decision 2", sameBackend: true, correct: 96, medianMs: 748.8, p95Ms: 1691.5, usdPer1000: 0.05522, failed: 0 },
  ],
};

const audio: Study = {
  id: "audio", label: "Audio",
  question: "Which sound stands out in this recording?",
  sample: "100 five-second ESC-10 recordings across 10 sounds, including dogs, chainsaws and rain.",
  finding: "Auto used Liquid d1.3 and identified 16 more sounds than Gemini at 91% lower cost per successful call. One failed request counted as a miss.",
  method: `We sampled two clips per class per fold by filename hash from Karol J. Piczak’s ESC-10, with no repeated source recordings. We converted them to mono 16 kHz WAV. Gemini missed six helicopters, five fires and five roosters. This test covers environmental sounds only. One Auto request returned HTTP 503 after 12.15 seconds without a reported charge. ${mediaMethod}`,
  source: "https://github.com/karoldvl/ESC-50/tree/33c8ce9eb2cf0b1c2f8bcf322eb349b6be34dbb6",
  n: 100,
  rows: [
    { name: "Classifier Auto", correct: 97, medianMs: 971.6, p95Ms: 2187, usdPer1000: 0.002823, failed: 1 },
    { name: "Gemini Decision 2", correct: 81, medianMs: 840.4, p95Ms: 2250.7, usdPer1000: 0.031, failed: 0 },
  ],
};

const images: Study = {
  id: "images", label: "Images",
  question: "Can the model answer a question about a photo or diagram?",
  sample: "234 identical JPEGs. One multiple-choice question per image from MMStar, MMBench and CV-Bench.",
  finding: "Auto cost about $8 per million questions versus $122 for Gemini at this image size. The scores were within two answers. Different concurrency levels limit the timing comparison.",
  method: "Auto used Liquid d1.3. We selected 100 unique images per dataset by file hash, up to 512 px per side. Jev rejected 66 images because of their dimensions, leaving 64 MMStar, 74 MMBench dev and 96 CV-Bench images. With those 66 resized for Jev, scores on all 300 were Auto 259, Gemini 256 and Jev 258. Direct runs on December 27 used 28 concurrent requests for Gemini and 12 for Jev versus 3 for Auto on December 28. Timings are descriptive. Auto uses metered charges. Direct costs use standard rates of $0.10 and $0.042 per million input tokens respectively, excluding promotions.",
  n: 234,
  rows: [
    { name: "Classifier Auto", correct: 202, medianMs: 444, p95Ms: 777, usdPer1000: 0.008054, failed: 0 },
    { name: "Gemini Decision 2", correct: 201, medianMs: 866, p95Ms: 2191, usdPer1000: 0.121581, failed: 0 },
    { name: "TypeSafe Jev 1.16", correct: 200, medianMs: 1212, p95Ms: 2933, usdPer1000: 0.037425, failed: 0 },
  ],
};

export const studies = [traces, textStudy, images, speed, video, audio];
export const ms = (n: number) => n >= 1000 ? (n / 1000).toFixed(2) + " s" : Math.round(n) + " ms";
export const cost = (n: number) => "$" + (n >= 0.5 ? n.toFixed(2) : n.toPrecision(3));
export const speedColumns = ["Batch", "API", "Median", "p95", "Stories/s"];
export const speedRows = speed.rows.map(r =>
  [String(r.batch), r.api, ms(r.medianMs), ms(r.p95Ms), r.itemsPerSecond.toFixed(1)]);

export const measurements = (id: string) => {
  const key = id === "text-classification" || id === "speed" ? "text" : id;
  return key === "agent-traces" ? "" : `/site/data/${key}-20261228.csv`;
};

const codingText = codingRuns.map(run => [
  run.label, run.note, [codingColumns, ...codingRows(run)].map(row => "    " + row.join(" | ")).join("\n"),
  run.source, "https://classifier.dev" + run.csv,
].join("\n\n")).join("\n\n");

const textMethod = "We shuffled each split with seed 20261228 and sent the same batches of 16 texts to each API, with 8 in the last SST-2 batch. Auto routed to Jev 1.13. Direct Jev received structured items and Gemini received JSON text. Three requests ran concurrently. Timing is per batch. We report cost per 1,000 texts. The CSV repeats batch charges for each item. Count each batch once.";

export const rebench = {
  ...panel, id: "rebench", workload: "agent-traces",
  description: `Can a service tell whether a patch passed independent tests? We sampled one session per issue across ${panel.repositories} repositories. Half the patches passed, so always predicting failure scores 50%.`,
  method: `January 1, 2027. We froze a second sample from the same public dataset. We sorted OpenHands sessions by the SHA-256 of each JSON trajectory ID, skipping previous evaluation issues and repeats until we had ${panel.n / 2} per outcome. We withheld grades and removed system messages. We included tool calls as text, kept the first two and last 98 messages on long runs and shortened message middles to fit 48 kB. These are excerpts. Public issues may appear in training data. All services received the same question and message text. Auto extracts the issue, recent edits, test output and final actions in the Worker for eligible patch questions. It asks Jev for a decision and citations. We also ran the previous Auto selector on the same issues. Direct Jev used the message array, Gemini used JSON text and Raven-1 used numbered tool IDs. Each service ran with two requests in flight. We recorded ${panel.rows.find(r => r.name === "Classifier Auto")!.disconnects} interrupted Auto attempts. The client also disconnected during the Gemini run. We resumed on the same issues, including retries after rate limits. Network conditions changed between runs, so these times cannot isolate model speed. Timing and cost cover successful attempts only. We could not verify charges for interrupted calls. We used Auto’s billing header, OpenRouter’s Raven-1 charge and list prices per million input tokens of $0.042 for Jev and $0.10 for Gemini. The 95% intervals use 10,000 paired bootstrap samples of whole repositories. They measure sampling uncertainty within this workload.`,
};

export const publicRuns = [
  rebench,
  {
    ...results.verified, id: "verified", workload: "agent-traces",
    description: "Each service read the agent’s messages and tool output, then predicted whether the patch passed independent tests. Accuracy measures those predictions, not the agent’s solve rate.",
    method: "January 1, 2027. We used all 163 graded mini-SWE-agent sessions in this collection to develop and evaluate the selector. Scores may be optimistic. All services received the same question and message content without the independent grade. Auto shortened messages and asked Jev to check the final changes and cite evidence. Direct Jev received the original array, Gemini received compact JSON and Raven-1 received tool IDs and the exit record as an assistant message prefixed with Exit. We interleaved services, rotating their order with up to two requests in flight per service. Costs use Auto’s billing header, OpenRouter’s reported Raven-1 charge and token estimates at $0.042 per million for Jev and $0.10 for Gemini.",
  },
  {
    ...results.openhands, id: "openhands", workload: "agent-traces",
    description: "Predict patch outcomes on longer sessions. 49 of 64 patches passed. Direct Jev answered one request and returned HTTP 400 on the other 63.",
    method: "January 1, 2027. After choosing the selector, we took the first 64 distinct issues with text messages and 125–165 kB of compact JSON, excluding the previous coding samples. All services received the same question and trajectory, with null fields omitted for Raven-1 and JSON text for Gemini. Auto ranked non-overlapping excerpts. We ran two requests at a time per service. Accuracy counts unanswered requests as misses. We omit accuracy, timing and cost for a single answer. Prices follow the same method as the mini-SWE-agent run. The public data may overlap provider training.",
  },
  {
    ...results.ag_news, id: "ag-news", workload: "text-classification",
    description: "Classify all 7,600 test stories as world, sports, business or science and technology.",
    method: textMethod,
  },
  {
    ...results.sst2, id: "sst-2", workload: "text-classification",
    description: "Identify positive or negative sentiment in all 872 validation examples from the Stanford Sentiment Treebank. The GLUE test labels are private.",
    method: textMethod,
  },
  {
    ...results.mmstar, id: "mmstar", workload: "images",
    description: "Answer all 1,500 multiple-choice questions across six visual reasoning categories, including science, math and fine-grained perception.",
    method: "We used identical JPEGs up to 512 pixels per side, preserving aspect ratio. We scored exact matches on A–D choices. Some questions share an image. Auto used Liquid d1.3 with up to three requests in flight, including 100 matched responses from an earlier run. Direct Gemini ran separately on December 27 with up to 28 requests in flight. These timings reflect different loads.",
  },
];

export function publicTable(run: typeof publicRuns[number]) {
  if (run.id === "openhands") {
    return [["Service", "Answered", "Accuracy", "Median", "Cost / 1k"], ...run.rows.map(r => [
      r.name, `${run.n - r.failed}/${run.n}`,
      ...(run.n - r.failed > 1 ? [accuracy(r.correct, run.n), ms(r.medianMs), cost(r.usdPer1000)] : ["—", "—", "—"]),
    ])];
  }
  return [["Service", "Accuracy", "Median", "p95", "Cost / 1k"], ...run.rows.map(r =>
    [r.name, accuracy(r.correct, run.n), ms(r.medianMs), ms(r.p95Ms), cost(r.usdPer1000)])];
}

export const traceOutcomes = [
  ["Service", "Passed", "Failed", "Accuracy"],
  ...results.verified.rows.map(r => [r.name, r.passed + "/44", r.failedPatches + "/119", accuracy(r.correct, results.verified.n)]),
];

function publicText(id: string) {
  return publicRuns.filter(r => r.workload === id).flatMap(run => [
    run.label + " · " + run.n.toLocaleString("en-US") + " examples", run.description,
    ...(run.id === "verified" ? ["Correct predictions by actual test outcome", traceOutcomes.map(row => "    " + row.join(" | ")).join("\n")] : []),
    ...(run.id === rebench.id ? [rebench.rows.map(r => `${r.name} · 95% interval ${r.ci.join("–")}% · ${r.correct}/${run.n} correct · ${r.throttled} rate limits`).join("\n")] : []),
    publicTable(run).map(row => "    " + row.join(" | ")).join("\n"),
    ...(run.id === rebench.id ? [`Previous Auto on these issues · ${accuracy(rebench.previous.correct, run.n)} · ${ms(rebench.previous.medianMs)} · ${cost(rebench.previous.usdPer1000)} per 1k`] : []),
    run.method, run.source, "Measurements: https://classifier.dev" + run.csv,
  ]);
}

export const studyText = studies.map(s => {
  const table = "n" in s
    ? [["API", s === traces ? "Agreement" : "Accuracy", "Correct", "Median", "p95", "USD/1k", "Failed"],
      ...s.rows.map(r => [r.name, accuracy(r.correct, s.n), String(r.correct), ms(r.medianMs), ms(r.p95Ms), cost(r.usdPer1000), String(r.failed)])]
    : [speedColumns, ...speedRows];
  const primary = publicText(s.id);
  return [s.label.toUpperCase(), ...primary, ...(primary.length ? ["Earlier comparison"] : []), s.question, s.sample, table.map(row => "    " + row.join(" | ")).join("\n"), s.finding, s.method, ...("source" in s && s.source ? [s.source] : []), s === traces ? [traceBenchmark, codingMethod, codingText].join("\n\n") : "Measurements: https://classifier.dev" + measurements(s.id)].join("\n\n");
}).join("\n\n");
