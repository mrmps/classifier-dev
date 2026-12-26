import type { Env } from "./index";
import { sql } from "./report";
import { capabilities, providerLimits } from "./capabilities";
import { sitePage } from "./site/shell";
import { readChecks } from "./uptime";

export type ServiceStatus = "operational" | "degraded" | "outage" | "unknown";
type Row = Record<string, unknown>;
type Component = {
  id: string;
  name: string;
  status: ServiceStatus;
  requests: number;
  successful: number;
  failed: number;
  rejected: number;
  rejections: Record<string, number>;
  failures: Record<string, number>;
  avg_ms: number | null;
  last_request_at: string | null;
};
type PublicComponent = Omit<
  Component,
  "requests" | "successful" | "failed" | "rejected"
> & {
  requests: number | null;
  successful: number | null;
  failed: number | null;
  rejected: number | null;
};
export type StatusSnapshot = {
  status: ServiceStatus;
  generated_at: string;
  window_minutes: number;
  source: "request_analytics";
  checks: Awaited<ReturnType<typeof readChecks>>;
  estimates: true;
  unavailable: string[];
  components: PublicComponent[];
  history: {
    at: string;
    status: ServiceStatus;
    requests: number;
    failed: number;
    escalation_failed: number;
    counts_partial: boolean;
    services: Record<
      string,
      { successful: number; failed: number; causes?: string[] }
    >;
  }[];
};
const WINDOW = 15;
const n = (value: unknown) => {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim()))
    throw new Error("Missing status aggregate");
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0)
    throw new Error("Invalid status aggregate");
  return number;
};
const date = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed =
    typeof value === "number"
      ? new Date(value * 1000)
      : new Date(String(value).replace(" ", "T").replace(/Z?$/, "Z"));
  if (!Number.isFinite(parsed.getTime()))
    throw new Error("Invalid status timestamp");
  return parsed.toISOString();
};
const health = (ok: number, failed: number): ServiceStatus =>
  failed ? (ok ? "degraded" : "outage") : ok ? "operational" : "unknown";
const combine = (states: ServiceStatus[]): ServiceStatus =>
  states.some((s) => s === "degraded" || s === "outage")
    ? "degraded"
    : states.includes("operational")
      ? "operational"
      : "unknown";

function bounds(cutoff: Date, minutes: number) {
  const stamp = (ms: number) =>
    new Date(ms).toISOString().slice(0, 19).replace("T", " ");
  return `timestamp > toDateTime('${stamp(cutoff.getTime() - minutes * 60_000)}') AND timestamp <= toDateTime('${stamp(cutoff.getTime())}')`;
}
function requestQuery(cutoff: Date, minutes: number, history: boolean) {
  return `SELECT ${history ? "toStartOfInterval(timestamp, INTERVAL '15' MINUTE) AS bucket," : ""}
    blob12 AS capability, blob4 AS status, blob7 AS reason, double5 AS failed_per_request, double15 AS escalated_per_request,
    double16 AS provider_auth, double17 AS provider_quota, sum(_sample_interval) AS requests,
    sum(double2 * _sample_interval) AS ms_sum,
    sum(double5 * _sample_interval) AS escalation_failed,
    sum(double15 * _sample_interval) AS escalated, max(timestamp) AS latest
    FROM classifier_events WHERE ${bounds(cutoff, minutes)}
    GROUP BY ${history ? "bucket, " : ""}capability, status, reason, failed_per_request, escalated_per_request, provider_auth, provider_quota`;
}
function chatQuery(cutoff: Date, minutes: number, history: boolean) {
  return `SELECT ${history ? "toStartOfInterval(timestamp, INTERVAL '15' MINUTE) AS bucket," : ""}
    blob2 AS outcome, sum(_sample_interval) AS requests,
    sum(double2 * _sample_interval) AS ms_sum, max(timestamp) AS latest
    FROM classifier_chat_events WHERE ${bounds(cutoff, minutes)}
    GROUP BY ${history ? "bucket, " : ""}outcome`;
}
const rejectionNames = new Map([
  ["smart_requires_paid", "Paid plan required for Smart"],
  ["proxy_requires_payment", "Paid access required"],
  ["rate_limit_day", "Daily limit reached"],
  ["request_spending_limit", "Spending limit reached"],
  ["free_ip_concurrency", "Concurrency limit reached"],
  ["label_set_limit", "Label set limit reached"],
  ["too_few_labels", "Too few labels"],
  ["too_many_labels", "Too many labels"],
]);

function component(
  id: string,
  name: string,
  rows: Row[],
  chat = false,
): Component {
  const rejections: Record<string, number> = {};
  const failures: Record<string, number> = {};
  let successful = 0,
    failed = 0,
    rejected = 0,
    ms = 0,
    latest: string | null = null;
  for (const row of rows) {
    const count = n(row.requests);
    const ok = chat ? row.outcome === "completed" : row.status === "200";
    const error = chat
      ? row.outcome === "failed" || row.outcome === "unavailable"
      : /^5\d\d$/.test(String(row.status)) ||
        n(row.provider_auth) > 0 ||
        n(row.provider_quota) > 0 ||
        (row.status === "429" && providerLimits.includes(String(row.reason)));
    if (ok) successful += count;
    else if (error) {
      failed += count;
      const label = chat
        ? "Chat unavailable"
        : n(row.provider_auth)
          ? "Provider authentication failed"
          : n(row.provider_quota) || row.status === "429"
            ? "Provider limit reached"
            : row.status === "502"
              ? "Upstream error"
              : "Service error";
      failures[label] = (failures[label] ?? 0) + count;
    } else {
      rejected += count;
      const label = chat
        ? "Stopped or rejected"
        : (rejectionNames.get(String(row.reason)) ??
          (row.status === "429"
            ? "Rate limit reached"
            : row.status === "400"
              ? "Invalid request"
              : "Other rejection"));
      rejections[label] = (rejections[label] ?? 0) + count;
    }
    if (ok || error) {
      ms += n(row.ms_sum);
      const at = date(row.latest);
      if (at && (!latest || at > latest)) latest = at;
    }
  }
  return {
    id,
    name,
    status: health(successful, failed),
    requests: successful + failed + rejected,
    successful,
    failed,
    rejected,
    rejections,
    failures,
    avg_ms: successful + failed ? ms / (successful + failed) : null,
    last_request_at: latest,
  };
}
function escalation(rows: Row[]): Component {
  let successful = 0,
    failed = 0,
    latest: string | null = null;
  for (const row of rows) {
    const ok = n(row.escalated),
      errors = n(row.escalation_failed);
    successful += ok;
    failed += errors;
    const at = date(row.latest);
    if (ok + errors > 0 && at && (!latest || at > latest)) latest = at;
  }
  return {
    id: "escalation",
    name: "Smart escalation",
    status: failed ? "degraded" : health(successful, 0),
    requests: successful + failed,
    successful,
    failed,
    rejected: 0,
    rejections: {},
    failures: failed ? { "Reasoning failed": failed } : {},
    avg_ms: null,
    last_request_at: latest,
  };
}

export async function readStatus(env: Env): Promise<StatusSnapshot> {
  const generated = new Date();
  const checking = readChecks(env, generated);
  const queries = [
    {
      name: "classification",
      query: requestQuery(generated, WINDOW, false),
      chat: false,
      history: false,
    },
    {
      name: "chat",
      query: chatQuery(generated, WINDOW, false),
      chat: true,
      history: false,
    },
    {
      name: "classification_history",
      query: requestQuery(generated, 1440, true),
      chat: false,
      history: true,
    },
    {
      name: "chat_history",
      query: chatQuery(generated, 1440, true),
      chat: true,
      history: true,
    },
  ];
  const unavailable: string[] = [];
  const rows = await Promise.all(
    queries.map(async ({ name, query, chat, history }) => {
      try {
        const result = await sql(env, query, AbortSignal.timeout(8000));
        // Validate before exposing totals; a malformed source is unknown, never green.
        component("api", "", result, chat);
        if (!chat) escalation(result);
        for (const row of result)
          if (history && !date(row.bucket)) throw new Error("Missing bucket");
        return result;
      } catch {
        unavailable.push(name);
        return [];
      }
    }),
  );
  const [requests, chat, requestHistory, chatHistory] = rows as [
    Row[],
    Row[],
    Row[],
    Row[],
  ];
  const services = (requests: Row[], chat: Row[]) => [
    component("api", "Classification API", requests),
    ...Object.entries(capabilities).map(([id, name]) => {
      const matching = requests.filter((row) => row.capability === id);
      const c = component(id, name, matching);
      if (
        id === "smart" &&
        c.status === "operational" &&
        escalation(matching).failed
      )
        c.status = "degraded";
      return c;
    }),
    escalation(requests),
    component("chat", "Chat assistant", chat, true),
  ];
  const components = services(requests, chat);
  const interval = 900_000;
  const lastBucket = Math.floor(generated.getTime() / interval) * interval;
  const firstBucket =
    Math.floor((generated.getTime() - 86_400_000) / interval) * interval;
  const history = Array.from(
    { length: (lastBucket - firstBucket) / interval + 1 },
    (_, i) => {
      const at = new Date(firstBucket + i * interval).toISOString();
      const r = requestHistory.filter((row) => date(row.bucket) === at),
        c = chatHistory.filter((row) => date(row.bucket) === at);
      const group = services(r, c);
      const api = group[0]!,
        assistant = group.at(-1)!,
        smart = group.at(-2)!;
      return {
        at,
        services: Object.fromEntries(
          group
            .filter((x) => x.successful || x.failed)
            .map((x) => [
              x.id,
              {
                successful: x.successful,
                failed: x.failed,
                ...(x.failed ? { causes: Object.keys(x.failures) } : {}),
              },
            ]),
        ),
        status:
          api.status === "outage"
            ? "outage"
            : api.failed + assistant.failed + smart.failed > 0
              ? "degraded"
              : unavailable.includes("classification_history") ||
                  unavailable.includes("chat_history")
                ? "unknown"
                : combine([api.status, assistant.status, smart.status]),
        requests: api.requests + assistant.requests,
        failed: api.failed + assistant.failed,
        escalation_failed: smart.failed,
        counts_partial:
          unavailable.includes("classification_history") ||
          unavailable.includes("chat_history"),
      };
    },
  );
  const observedStatus =
    components[0]!.status === "outage"
      ? "outage"
      : combine(components.map((c) => c.status));
  const status =
    observedStatus === "degraded" || observedStatus === "outage"
      ? observedStatus
      : unavailable.includes("classification") || unavailable.includes("chat")
        ? "unknown"
        : observedStatus;
  const checks = await checking;
  const checkFailed = Object.values(checks).some((c) => !c.ok);
  return {
    checks,
    status:
      status === "outage"
        ? status
        : checkFailed || status === "degraded"
          ? "degraded"
          : env.MONITOR_KEY_SHA256 && Object.keys(checks).length < 9
            ? "unknown"
            : status === "unknown" &&
                !unavailable.includes("classification") &&
                !unavailable.includes("chat") &&
                Object.keys(checks).length === 9
              ? "operational"
              : status,
    generated_at: generated.toISOString(),
    window_minutes: WINDOW,
    source: "request_analytics",
    estimates: true,
    unavailable: unavailable.sort(),
    components: components.map((c) =>
      unavailable.includes(c.id === "chat" ? "chat" : "classification")
        ? {
            ...c,
            requests: null,
            successful: null,
            failed: null,
            rejected: null,
          }
        : c,
    ),
    history,
  };
}

const count = (n: number) => Math.round(n).toLocaleString("en-US");
const time = (at: string) => at.slice(11, 16) + " UTC";
const duration = (ms: number) =>
  ms >= 1000 ? (ms / 1000).toFixed(2) + " s" : count(ms) + " ms";
const problems = (c: PublicComponent) =>
  Object.entries({ ...c.failures, ...c.rejections })
    .sort((a, b) => b[1] - a[1])
    .map(([label, n]) => count(n) + " × " + label);
const traffic = (c: PublicComponent) => {
  if (c.requests === null) return "Traffic unavailable";
  const total = (c.successful ?? 0) + (c.failed ?? 0);
  if (!total) return c.rejected ? problems(c).join(" · ") : "No traffic";
  const rate = (100 * (c.successful ?? 0)) / total;
  return `${count(c.successful!)} of ${count(total)} succeeded · ${rate === 100 ? "100" : rate > 99.99 ? ">99.99" : rate.toFixed(2)}%`;
};

const monitors: Record<string, string> = {
  health: "API connectivity",
  billing: "Usage metering",
  dashboard: "Login redirect & balance",
};
const labels = {
  operational: "Operational",
  degraded: "Degraded",
  outage: "Requests failing",
  unknown: "No traffic",
};
function view(s: StatusSnapshot) {
  const checks = s.checks ?? {};
  const rows = [
    ...s.components.map((c) => ({
      id: c.id,
      name: c.name,
      component: c as PublicComponent | undefined,
    })),
    ...Object.entries(monitors).map(([id, name]) => ({
      id,
      name,
      component: undefined,
    })),
  ].map((row) => {
    const c = row.component;
    const probe = row.id === "escalation" ? "smart" : row.id;
    const check = checks[probe];
    const expected = !["api", "systemone", "chat"].includes(probe);
    const state =
      c?.status === "outage"
        ? "outage"
        : c?.status === "degraded" || (check && !check.ok)
          ? "degraded"
          : check?.ok
            ? "operational"
            : (c?.status ?? "unknown");
    const label =
      check && !check.ok
        ? "Check failed"
        : state !== "unknown"
          ? labels[state]
          : expected
            ? "Check overdue"
            : c?.requests === null
              ? "Unavailable"
              : "No traffic";
    const observation = check
      ? `${check.ok ? "Passed" : "Failed"} at ${time(check.at)} · ${duration(check.ms)}`
      : expected
        ? "No fresh check"
        : c?.last_request_at
          ? "Traffic at " + time(c.last_request_at)
          : "Traffic only";
    return { ...row, state, label, observation, check };
  });
  const failed = rows.filter((r) => ["outage", "degraded"].includes(r.state));
  const affected = failed.filter(
    (r) =>
      !(
        r.id === "api" &&
        failed.some(
          (other) =>
            other.component?.failed && Object.hasOwn(capabilities, other.id),
        )
      ) &&
      !(r.id === "escalation" && failed.some((other) => other.id === "smart")),
  );
  const passed = Object.values(checks).filter((check) => check.ok).length;
  const headline =
    s.status === "outage"
      ? "Classification requests failing"
      : affected.length
        ? affected.map((r) => r.name).join(", ") + " affected"
        : s.status === "unknown"
          ? "Service health unconfirmed"
          : passed === 9
            ? "All checks passing"
            : "No failures observed in traffic";
  return { rows, headline, passed };
}

export function statusText(s: StatusSnapshot) {
  const { headline, rows } = view(s);
  return [
    `# classifier.dev status\n\n${headline}\nUpdated ${s.generated_at}. Customer traffic over 15 minutes excludes rejections from success rates.`,
    ...rows.map(({ name, label, observation, component: c }) =>
      [
        `## ${name}\n${label}`,
        observation,
        ...(c
          ? [traffic(c), ...(c.successful || c.failed ? problems(c) : [])]
          : []),
      ].join(" · "),
    ),
    ...(s.unavailable.length
      ? ["Unavailable: " + s.unavailable.join(", ")]
      : []),
  ].join("\n\n");
}

export function statusHtml(s: StatusSnapshot, signedIn = false) {
  const { headline, rows, passed } = view(s);
  const api = s.components[0]!;
  const summary =
    api.requests === null
      ? "Classification traffic unavailable"
      : api.successful || api.failed
        ? traffic(api) +
          (api.avg_ms == null ? "" : " · " + duration(api.avg_ms) + " average")
        : "No eligible API requests";
  const lastFailure = s.history
    .filter((b) => b.failed || b.escalation_failed)
    .at(-1);
  const lastIssues = rows.filter((r) => lastFailure?.services?.[r.id]?.failed);
  const recent =
    lastFailure && lastIssues.length
      ? `Latest failures · ${lastFailure.at.slice(0, 10)} at ${time(lastFailure.at)} · ${lastIssues
          .filter(
            (r) =>
              r.id !== "api" ||
              !lastIssues.some((other) =>
                Object.hasOwn(capabilities, other.id),
              ),
          )
          .map((r) => {
            const sample = lastFailure.services[r.id]!;
            return (
              r.name +
              " · " +
              count(sample.failed) +
              " of " +
              count(sample.successful + sample.failed) +
              " failed" +
              (sample.causes?.length
                ? " (" + sample.causes.join(", ") + ")"
                : "")
            );
          })
          .join(" · ")} in 15 minutes`
      : "";
  const render = ({
    id,
    name,
    component: c,
    state,
    label,
    observation,
    check,
  }: (typeof rows)[number]) => {
    const title = `<strong>${name}</strong><span class="state ${state}"><i></i>${label}</span>`;
    if (!c)
      return `<div class="service support">${title}<span>${observation}</span></div>`;
    const history = s.history.map((b) => ({
      at: b.at,
      sample: b.services?.[id],
    }));
    const incidents = history.filter((b) => b.sample?.failed).reverse();
    const bars = history
      .map(({ at, sample }) => {
        const color = sample
          ? health(sample.successful, sample.failed)
          : "unknown";
        return `<i class="${color}" title="${time(at)} · ${sample ? count(sample.successful) + " succeeded, " + count(sample.failed) + " failed" : "No data"}"></i>`;
      })
      .join("");
    const missing = s.unavailable.includes(
      id === "chat" ? "chat_history" : "classification_history",
    );
    const reason = problems(c);
    const note =
      id === "smart"
        ? "The Smart check requires a correct answer from the reasoning model without fallback."
        : id === "escalation"
          ? "These are individual reasoning attempts. A failed attempt can still return a first-pass answer with HTTP 200. This shares the Smart check."
          : id === "api"
            ? "Includes all classification routes. See API connectivity below for the health endpoint."
            : "";
    const detail =
      c.requests === null
        ? "Traffic unavailable"
        : c.successful || c.failed
          ? traffic(c) +
            (c.rejected ? " · " + count(c.rejected) + " rejected" : "")
          : reason.length
            ? reason[0] + (reason.length > 1 ? " + more" : "")
            : "No traffic";
    return `<details><summary class="service">${title}<span class="observation">${observation}</span>
      <span class="status-history" role="img" aria-label="Last 24 hours · ${missing ? "History unavailable" : incidents.length + " intervals with failures"}">${bars}</span>
      <span class="traffic">${detail}</span></summary>
      <div class="breakdown">
      ${note ? `<p>${note}</p>` : ""}
      <p>${check ? "Latest check · " + observation + ". " : ""}${c.avg_ms == null ? "" : "Average response · " + duration(c.avg_ms) + ". "}${c.last_request_at ? "Latest eligible request · " + time(c.last_request_at) + "." : ""}</p>
      ${reason.length ? `<p>Last 15 minutes · ${reason.join(" · ")}</p>` : ""}
      ${missing ? "History unavailable" : incidents.length ? `<h3>Failures in the last 24 hours</h3><ul>${incidents.map(({ at, sample }) => `<li>${at.slice(0, 10)} · ${time(at)} · ${count(sample!.failed)} of ${count(sample!.failed + sample!.successful)} failed ${sample!.causes?.join(", ") ?? ""}</li>`).join("")}</ul>` : history.some((b) => b.sample) ? "No failures recorded in the last 24 hours." : "No eligible traffic in the last 24 hours."}
      </div></details>`;
  };
  return sitePage({
    title: "Status, classifier.dev",
    path: "/status",
    kind: "status",
    signedIn,
    desc: "Current service checks, classification success rates and failures by service.",
    body: `<div class="rail status">
    <header class="cell">
    <div class="status-tools"><h1>Service status</h1><span>Updated ${time(s.generated_at)}</span><a class="inline" href="/status">Refresh</a><a class="inline" href="/v1/status">JSON</a></div>
    <h2 class="headline ${s.status}"><i aria-hidden="true"></i>${headline}</h2>
    <p>${passed} of 9 checks passing · ${Object.keys(s.checks ?? {}).length < 9 ? "Some checks are missing or overdue. " : ""}<span class="refresh-note">Updates every minute</span></p>
    ${recent ? `<p>${recent}</p>` : ""}
    ${s.unavailable.length ? "<p>Some request data is unavailable. Missing data appears in gray.</p>" : ""}
    ${s.status === "outage" || s.status === "degraded" ? '<p>Expand affected services for details. Retry temporary errors with backoff. <a class="inline" href="/contact">Report a problem →</a></p>' : ""}
    </header>
    <section class="cell"><h2>Classification &amp; chat</h2>
    <p>API in the last 15 minutes · ${summary}${api.rejected ? " · " + count(api.rejected) + " rejected separately" : ""}</p>
    <div class="service columns"><span>Service</span><span>Status</span><span>Latest signal</span><span>Last 24 hours</span><span>Last 15 minutes</span></div>
    ${rows
      .filter((r) => r.component)
      .map(render)
      .join("")}
    <div class="legend">${Object.entries({ ...labels, unknown: "No data" })
      .map(
        ([state, label]) =>
          `<span class="state ${state}"><i></i>${label}</span>`,
      )
      .join("")}<span>15-minute intervals · oldest to newest</span></div>
    </section>
    <section class="cell"><h2>Platform checks</h2>${rows
      .filter((r) => !r.component)
      .map(render)
      .join("")}</section>
    <section class="cell guide"><h2>Reading this page</h2>
    <p>Checks run independently every 30 seconds to 15 minutes. A failed check includes a retry. System One text and chat rely on customer traffic alone.</p>
    <p>History shows customer requests only. Counts are estimates and can lag a few minutes. Rejections and stopped chats are excluded from success rates. Expand a service for reasons and failure times.</p>
    <p>For a 403, check plan access. For a 429, check rate limits before retrying. If issues persist, <a class="inline" href="/contact">send us the request ID →</a></p></section>
    </div><script defer src="/site/status.js"></script>`,
  });
}
