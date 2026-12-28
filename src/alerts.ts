/**
 * Email alerts and optional Better Stack incidents for customer traffic.
 *
 * The digest runs three times a day, which is the right cadence for "how is it
 * going" and far too slow for "it is broken". This runs every fifteen minutes
 * and stays silent unless a condition fires.
 *
 * Two things keep it quiet enough to be worth reading. It only alerts on
 * conditions with an action attached — a 4xx flood is scanners probing for
 * /wp-admin and means nothing, so 4xx is ignored entirely and only 5xx counts.
 * And it is stateful: each condition emails once when it starts, once when it
 * clears, and a reminder every six hours in between, rather than every quarter
 * of an hour for as long as it lasts.
 */

import type { Env } from "./index";
import { readCapabilities } from "./capabilities";
import { jevAttemptsQuery } from "./jev-observability";
import { sql } from "./report";
import { appEnvironment } from "./server/environment";

const DATASET = "classifier_events";
const WINDOW_MIN = 60;
const RENOTIFY_HOURS = 6;

/** Thresholds, gathered so they are easy to argue with. */
const T = {
  /** Below this share of successes answered by Jev, the primary is effectively down. */
  jevShare: 0.5,
  /** Ignore all of the below unless the window saw at least this many requests. */
  minRequests: 10,
  /** Server-side failures as a share of accepted requests (200 and 5xx). */
  serverErrorRate: 0.05,
  /** Mean latency over the window. */
  latencyMs: 3000,
  /** Spend in the window against the trailing daily average, and a floor so
   *  fractions of a cent cannot trip it. */
  costMultiple: 10,
  costFloorUsd: 1,
  /** Traffic stopping outright, when the day says it should not have. */
  quietBaselinePerHour: 20,
  /** Jev answers in the window before "none came through the gateway" means the gateway is refusing, not idle. */
  gatewayMinJev: 20,
};

/**
 * Is the Jev key still good?
 *
 * TypeSafe publishes no credits or balance endpoint — its API is /v1/systemone
 * and /v1/models, nothing else — so there is no number to watch. What there is
 * is a cheap authenticated call, and a key that has run out stops working. This
 * asks /v1/models every fifteen minutes and reports whatever TypeSafe says
 * back, rather than guessing which status means "out of credit".
 *
 * The value of probing rather than waiting for traffic: it fires at 3am on a
 * quiet host, before a single user meets the fallback chain.
 */
async function probeJev(env: Env): Promise<Alert | null> {
  if (!env.TYPESAFE_API_KEY) return null;
  let res: Response;
  try {
    res = await fetch("https://api.typesafe.ai/v1/models", {
      headers: { authorization: `Bearer ${env.TYPESAFE_API_KEY}` },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    return {
      id: "jev_unreachable",
      severity: "warning",
      title: "cannot reach TypeSafe",
      detail:
        `api.typesafe.ai did not answer: ${(e as Error).message}.\n\nIf this persists, every request is ` +
        `being served by the LLM fallback chain at much lower accuracy.`,
    };
  }
  if (res.ok) return null;

  // Report TypeSafe's own words: it is the only thing that actually knows
  // whether this is a dead key, an exhausted balance or a suspended account.
  let said = (await res.text().catch(() => "")).slice(0, 300);
  try {
    const j = JSON.parse(said) as { detail?: { error_type?: string; message?: string } };
    if (j.detail?.message) said = `${j.detail.error_type ?? "error"}: ${j.detail.message}`;
  } catch { /* not JSON, use the raw text */ }

  if (res.status === 429) {
    return {
      id: "jev_unreachable",
      severity: "warning",
      title: "TypeSafe is rate limiting us",
      detail: `/v1/models returned 429.\n\n${said}`,
    };
  }
  if (res.status === 401 || res.status === 402 || res.status === 403) {
    return {
      id: "jev_credentials",
      severity: "critical",
      title: `TypeSafe is refusing the key (${res.status})`,
      detail:
        `TypeSafe says:\n  ${said}\n\nA ${res.status} here means the key is out of credit, revoked, or ` +
        `wrong. Until it is fixed every classification is answered by the LLM fallback chain, which is ` +
        `markedly less accurate and costs more — and callers get an answer either way, so nothing else ` +
        `will tell you.\n\nCheck the balance and the key, then: npx wrangler secret put TYPESAFE_API_KEY`,
    };
  }
  return {
    id: "jev_unreachable",
    severity: "warning",
    title: `TypeSafe returned ${res.status}`,
    detail: `/v1/models is failing.\n\n${said}`,
  };
}

export type Alert = {
  id: string;
  severity: "critical" | "warning";
  title: string;
  detail: string;
};

type Row = Record<string, unknown>;
const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

const CAPABILITY_MINUTES = 15;

async function checkCapabilities(env: Env, alerts: Alert[], observed: Set<string>) {
  const [latest, day] = await Promise.all([
    readCapabilities(env, CAPABILITY_MINUTES),
    readCapabilities(env, 1440),
  ]);
  for (const row of latest) {
    const total = row.failed + row.successful;
    if (!total) continue;
    const prefix = `capability_${row.id}_`;
    if (row.successful) {
      observed.add(prefix + "availability");
      observed.add(prefix + "fallback");
      if (total >= 20) observed.add(prefix + "latency");
    }
    observed.add(prefix + "cost");
    const add = (issue: string, title: string, detail: string, critical = false) => {
      alerts.push({
        id: prefix + issue,
        severity: critical ? "critical" : "warning",
        title: `${row.name} ${title}`,
        detail: `${row.name} over ${CAPABILITY_MINUTES} min. ${detail}`,
      });
    };
    if (row.provider_auth_errors > 0 || row.provider_quota_errors >= 2 ||
        (row.failed >= 2 && row.failed / total >= 0.01)) {
      add("availability", "has provider or request failures",
        `${row.failed} of ${total} requests failed. Provider auth errors ${row.provider_auth_errors}, quota errors ${row.provider_quota_errors}. Check provider credentials, limits and recent deployments.`,
        !row.successful || row.provider_auth_errors > 0);
    }
    if (row.id === "smart") {
      if (row.escalated > 0) observed.add(prefix + "escalation");
      if (row.escalation_failed > 0)
        add("escalation", "could not complete reasoning",
          `${row.escalation_failed} of ${row.escalation_failed + row.escalated} escalations failed. Check the reasoning provider and spending limits.`);
    }
    if (row.fallback_count >= 3 && row.fallback_count / total >= 0.05)
      add("fallback", "is using fallback", `${row.fallback_count} of ${total} requests used fallback. Check primary provider availability.`);
    const limit = row.id === "long" ? 60000 : row.id === "fast" ? 3000 : 10000;
    if (total >= 20 && row.p95_ms > limit)
      add("latency", "is slow", `p50 ${row.p50_ms} ms, p95 ${row.p95_ms} ms, p99 ${row.p99_ms} ms across ${total} requests. p95 exceeded ${limit} ms.`);
    const baseline = day.find(d => d.id === row.id);
    const average = baseline && baseline.usd * CAPABILITY_MINUTES / 1440;
    if (average !== undefined && row.usd >= T.costFloorUsd && row.usd > average * T.costMultiple)
      add("cost", "spend spiked", `Estimated spend $${row.usd.toFixed(4)} across ${total} requests. The daily average per ${CAPABILITY_MINUTES} min is $${average.toFixed(4)}. Check traffic, input sizes and rates.`);
  }
}

export async function evaluate(env: Env): Promise<{ alerts: Alert[]; checked: boolean; note: string; observed: Set<string> }> {
  const observed = new Set<string>();
  const probed = await probeJev(env).catch(() => null);
  const pre: Alert[] = probed ? [probed] : [];
  if (env.AE) {
    try {
      await checkCapabilities(env, pre, observed);
    } catch {
      pre.push({ id: "capability_analytics", severity: "warning", title: "Customer monitoring is unavailable",
        detail: "Check the capability query and Analytics Engine access. Open incidents remain active until customer traffic confirms recovery." });
    }
  }
  if (env.SPENDING_ENABLED === "true") {
    try {
      if (!env.FREE_BUDGET) throw new Error("Missing spending coordinator");
      const response = await env.FREE_BUDGET.get(env.FREE_BUDGET.idFromName("free-spending"), { locationHint: "wnam" }).fetch("https://budget/status");
      if (!response.ok) throw new Error("Spending coordinator unavailable");
      const budget = await response.json() as { used: number; limit: number; lookups: number; lookupLimit: number };
      if (budget.used >= budget.limit * 0.8) pre.push({ id: "free_budget", severity: "warning", title: "free spending pool is nearly exhausted",
        detail: `$${(budget.used / 1e9).toFixed(2)} spent or reserved of $${budget.limit / 1e9} this UTC day. Free admission stops at the ceiling; funded traffic continues. Review traffic before changing FREE_DAILY_USD.` });
      if (budget.lookups >= budget.lookupLimit * 0.9) pre.push({ id: "spur_budget", severity: "warning", title: "free IP verification is near its lookup ceiling",
        detail: `${budget.lookups} of ${budget.lookupLimit} lookups in the rolling 32-day window. New uncached free callers will be refused at the ceiling. Check the Spur subscription before changing SPUR_MONTHLY_LOOKUPS.` });
      const app = appEnvironment(env);
      if (app.APP_ACCOUNTS_ENABLED === "true") {
        const row = await app.APP_DB.prepare("SELECT count(*) AS count FROM app_usage WHERE metering_mode='tokens' AND (reporting_status='review' OR (status='pending' AND created_at::timestamptz<now()-interval '5 minutes'))").first<{ count: number }>();
        if (Number(row?.count) > 0) pre.push({ id: "billing_review", severity: "warning", title: "billing reservations need review",
          detail: `${row!.count} usage reservations have uncertain outcomes or have remained pending for over five minutes. Funds remain held. Reconcile app_usage request IDs against provider usage before settling or refunding; do not blindly release these reservations.` });
      }
    } catch {
      pre.push({ id: "spending_monitor", severity: "critical", title: "spending monitoring is unavailable", detail: "Check the free-budget Durable Object and account database. Admission remains fail-closed; this alert must clear before assuming spending and billing are healthy." });
    }
  }

  let recent: Row[] = [];
  let baseline: Row[] = [];
  let note = "";
  try {
    recent = await sql(
      env,
      `SELECT blob6 AS model, blob4 AS status, blob7 AS reason, blob9 AS mode,
              sum(_sample_interval) AS requests, sum(double2 * _sample_interval) AS ms_sum, sum(double3 * _sample_interval) AS usd, sum(double5 * _sample_interval) AS escfail, sum(double9 * _sample_interval) AS fallback
       FROM ${DATASET} WHERE timestamp > toDateTime(now()) - INTERVAL '${WINDOW_MIN}' MINUTE
       GROUP BY model, status, reason, mode`,
    );
    baseline = await sql(
      env,
      `SELECT sum(_sample_interval) AS requests, sum(double3 * _sample_interval) AS usd
       FROM ${DATASET} WHERE timestamp > toDateTime(now()) - INTERVAL '24' HOUR`,
    );
  } catch (e) {
    // A broken query is itself worth knowing about, but it cannot be diagnosed
    // from here, so it is reported rather than silently treated as healthy.
    return {
      alerts: [
        ...pre,
        {
          id: "analytics",
          severity: "warning",
          title: "cannot read Analytics Engine",
          detail: `The alert check could not query the dataset, so nothing else in this run was evaluated.\n${(e as Error).message.slice(0, 300)}`,
        },
      ],
      checked: false, observed,
      note: "analytics unavailable",
    };
  }

  const requests = recent.reduce((a, r) => a + num(r.requests), 0);
  // Rejected requests never reached inference. A quota flood must not dilute
  // server failure rates or latency, either overall or for a feature.
  const accepted = recent.filter((r) => String(r.status) === "200" || String(r.status).startsWith("5"));
  const acceptedRequests = accepted.reduce((a, r) => a + num(r.requests), 0);
  const serverErrors = recent.filter((r) => String(r.status).startsWith("5")).reduce((a, r) => a + num(r.requests), 0);
  const msSum = accepted.reduce((a, r) => a + num(r.ms_sum), 0);
  const spend = recent.reduce((a, r) => a + num(r.usd), 0);
  const escFail = recent.reduce((a, r) => a + num(r.escfail), 0);

  // Only automatic text classification belongs in the Jev/fallback share.
  // The historical TypeSafe route label is not a model, and explicit lanes
  // never ask Jev, even when their names start with "jev/".
  const explicitOrUnknown = new Set(["typesafe", "d1.3", "gemini-decision-2", "imajev-4b", "jev-omni", "classifier-long", "dgemma", "jev/laya", "jev/kev", "chunklaya/multilingual"]);
  const answered = recent.filter((r) => String(r.status) === "200" && String(r.model || "") && !explicitOrUnknown.has(String(r.model)));
  const answeredTotal = answered.reduce((a, r) => a + num(r.requests), 0);
  const isJev = (model: unknown) => String(model).split(",").some(name => /^jev($|[-@])/.test(name));
  const byJev = answered
    .filter((r) => isJev(r.model))
    .reduce((a, r) => a + num(r.requests), 0);

  const dayRequests = num(baseline[0]?.requests);
  const daySpend = num(baseline[0]?.usd);
  const perHour = dayRequests / 24;

  const alerts: Alert[] = [...pre];
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

  // The failure this service has actually had: the primary vanishes upstream
  // and the fallback chain answers quietly at much worse accuracy.
  if (answeredTotal >= 5 && byJev / answeredTotal < T.jevShare) {
    const models = answered
      .filter((r) => !isJev(r.model))
      .map((r) => `${r.model} (${num(r.requests)})`)
      .join(", ");
    alerts.push({
      id: "fallback",
      severity: "critical",
      title: "Jev is not answering — serving from the fallback chain",
      detail:
        `Only ${byJev} of ${answeredTotal} answered requests in the last ${WINDOW_MIN}m came from Jev ` +
        `(${pct(byJev / answeredTotal)}).\nAnswering instead: ${models || "unknown"}.\n\n` +
        `Most likely TYPESAFE_API_KEY is rejected or api.typesafe.ai is failing. The fallback chain is ` +
        `far less accurate, so this is worth fixing now rather than at the next digest.`,
    });
  }

  if (acceptedRequests >= T.minRequests && serverErrors / acceptedRequests > T.serverErrorRate) {
    const reasons = recent
      .filter((r) => String(r.status).startsWith("5") && String(r.reason || ""))
      .map((r) => `${r.reason} (${num(r.requests)})`)
      .join(", ");
    alerts.push({
      id: "5xx",
      severity: "critical",
      title: `${pct(serverErrors / acceptedRequests)} of accepted requests are failing server-side`,
      detail:
        `${serverErrors} of ${acceptedRequests} accepted requests in the last ${WINDOW_MIN}m returned 5xx.\n` +
        `Causes: ${reasons || "not recorded"}.\n\nValidation and quota rejections (4xx) are excluded from both counts.`,
    });
  }

  // A new feature can be completely broken while aggregate traffic looks healthy.
  const dimensions = recent.filter((r) => r.mode === "dimensions");
  const dimensionErrors = dimensions.filter((r) => String(r.status).startsWith("5"));
  const dimensionFailures = dimensionErrors.reduce((n, r) => n + num(r.requests), 0);
  const dimensionRequests = accepted.filter((r) => r.mode === "dimensions").reduce((n, r) => n + num(r.requests), 0);
  const dimensionFallback = dimensions.reduce((n, r) => n + num(r.fallback), 0);
  if (dimensionFailures >= 3 && dimensionFailures / dimensionRequests > 0.1) {
    alerts.push({
      id: "dimensions_5xx", severity: "critical",
      title: "Multidimensional classification is failing",
      detail: `${dimensionFailures} of ${dimensionRequests} accepted requests in the last ${WINDOW_MIN}m returned 5xx. ` +
        `Causes: ${dimensionErrors.map((r) => `${r.reason || "unknown"} (${num(r.requests)})`).join(", ")}. Check /admin and the Jev provider.`,
    });
  }
  if (dimensionFallback > 0) {
    alerts.push({
      id: "dimensions_fallback", severity: "warning",
      title: "Multidimensional classification is using the LLM fallback",
      detail: `${dimensionFallback} fields used the fallback in the last ${WINDOW_MIN}m. Check Jev availability. Fallback uses bounded concurrency and the request spending allowance.`,
    });
  }

  // With a gateway key set, every Jev answer should be coming through it for
  // free. When none does, the gateway is refusing or rate-limiting every
  // request and TypeSafe is quietly paid for all of it; the caller sees the
  // same answers, so nothing else reports it.
  const byGateway = answered
    .filter((r) => String(r.model).toLowerCase().includes("jev@vercel"))
    .reduce((a, r) => a + num(r.requests), 0);
  if (env.AI_GATEWAY_API_KEY && env.AI_GATEWAY_DISABLED !== "true" && byJev >= T.gatewayMinJev && byGateway === 0) {
    alerts.push({
      id: "gateway_refused",
      severity: "warning",
      title: "the AI Gateway is refusing every Jev request",
      detail:
        `AI_GATEWAY_API_KEY is set, but none of the ${byJev} Jev answers in the last ${WINDOW_MIN}m came ` +
        `through Vercel's AI Gateway (model jev@vercel); all of them went to TypeSafe directly, which is ` +
        `being paid for every one.\n\nThe gateway is refusing or rate-limiting each request. Check the ` +
        `Vercel AI Gateway dashboard for the team: the credit balance, whether a card is on file (the ` +
        `personal scope needs one), and the key itself. Answers are unaffected; only the bill is.`,
    });
  }

  // The smart tier degrades silently when the escalation model is unreachable:
  // callers get fast-tier answers under a smart-tier label.
  if (escFail > 0) {
    alerts.push({
      id: "escalation",
      severity: "warning",
      title: `${escFail} smart-tier escalations could not reach the reasoning model`,
      detail:
        `Smart-tier answers are falling back to the fast tier without escalation, which is the ` +
        `shape an exhausted OPENROUTER_API_KEY takes. Callers still get an answer, so nothing else ` +
        `reports this.\n\nCheck the OpenRouter account's usage and limits.`,
    });
  }

  if (acceptedRequests >= T.minRequests && msSum / acceptedRequests > T.latencyMs) {
    alerts.push({
      id: "latency",
      severity: "warning",
      title: `mean latency is ${Math.round(msSum / acceptedRequests)}ms`,
      detail: `Over ${acceptedRequests} accepted requests in the last ${WINDOW_MIN}m, against a ${T.latencyMs}ms threshold.`,
    });
  }

  if (spend > T.costFloorUsd && daySpend > 0 && spend > (daySpend / 24) * T.costMultiple) {
    alerts.push({
      id: "cost",
      severity: "warning",
      title: `spend is ${(spend / (daySpend / 24)).toFixed(1)}x the usual hourly rate`,
      detail:
        `$${spend.toFixed(4)} in the last ${WINDOW_MIN}m against a trailing average of ` +
        `$${(daySpend / 24).toFixed(4)}/hour.\n\nEither real demand or someone leaning on the free tier.`,
    });
  }

  if (requests === 0 && perHour >= T.quietBaselinePerHour) {
    alerts.push({
      id: "quiet",
      severity: "critical",
      title: "no requests at all in the last hour",
      detail:
        `The trailing day averages ${perHour.toFixed(0)} requests/hour, so silence is unexpected. ` +
        `Check DNS, the route, and that the worker is deployed.`,
    });
  }

  if (env.JEV_AE) {
    try {
      const attempts = await sql(env, jevAttemptsQuery(WINDOW_MIN));
      for (const provider of ["gateway", "typesafe"]) {
        // Disabled gateway failures are historical, not an active incident.
        if (provider === "gateway" && env.AI_GATEWAY_DISABLED === "true") continue;
        const rows = attempts.filter((r) => r.provider === provider && r.outcome !== "skipped");
        const total = rows.reduce((n, r) => n + num(r.attempts), 0);
        const failures = rows.filter((r) => r.outcome === "failure");
        const failed = failures.reduce((n, r) => n + num(r.attempts), 0);
        if (failed >= 3 && failed / total > 0.05) alerts.push({
          id: `${provider}_attempt_failures`, severity: "warning",
          title: `${provider} is failing ${pct(failed / total)} of Jev attempts`,
          detail: `${failed} of ${total} attempts in the last ${WINDOW_MIN}m failed, including failures recovered by fallback or retry. ` +
            failures.map((r) => `${r.reason} (HTTP ${r.status}: ${num(r.attempts)})`).join(", "),
        });
      }
    } catch {
      alerts.push({ id: "jev_analytics", severity: "warning", title: "cannot read Jev attempt analytics", detail: "Provider failures may be hidden by successful fallback. Check the JEV_AE binding and Analytics Engine query access." });
    }
  }

  return { alerts, checked: true, note, observed };
}

// ---------------------------------------------------------------- state

type State = { since: string; lastSent: string; severity?: Alert["severity"] };

/**
 * Fire on the way in, once more every six hours while it lasts, and once on
 * the way out. Without this the same outage would send ninety-six emails a day.
 */
async function plan(env: Env, firing: Alert[], canRecover: (id: string) => boolean, prefix = "alert:") {
  const now = Date.now();
  const open = new Map<string, State>();
  try {
    const listed = await env.STATS.list({ prefix });
    for (const k of listed.keys) {
      const raw = await env.STATS.get(k.name);
      if (raw) open.set(k.name.slice(prefix.length), JSON.parse(raw) as State);
    }
  } catch {
    /* if state is unreadable, prefer sending to staying silent */
  }

  const toSend: { alert: Alert; kind: "new" | "still" }[] = [];
  for (const a of firing) {
    const prev = open.get(a.id);
    if (!prev || (prev.severity === "warning" && a.severity === "critical")) toSend.push({ alert: a, kind: "new" });
    else if (now - Date.parse(prev.lastSent) > RENOTIFY_HOURS * 3_600_000) toSend.push({ alert: a, kind: "still" });
  }

  const firingIds = new Set(firing.map((a) => a.id));
  const recovered: { id: string; since: string }[] = [];
  for (const [id, st] of open) {
    if (!firingIds.has(id) && canRecover(id)) recovered.push({ id, since: st.since });
  }

  return { toSend, recovered, open, now };
}

/**
 * Record what was said — and only ever after it was actually said. Writing
 * this before delivery meant a Resend failure marked the alert sent and then
 * lost it for six hours, which is the exact silence this module exists to
 * break.
 */
async function commit(
  env: Env,
  p: Awaited<ReturnType<typeof plan>>,
) {
  const stamp = new Date(p.now).toISOString();
  for (const { alert: a } of p.toSend) {
    const prev = p.open.get(a.id);
    const since = prev?.since ?? stamp;
    await env.STATS.put(`alert:${a.id}`, JSON.stringify({ since, lastSent: stamp, severity: a.severity } satisfies State));
  }
  for (const r of p.recovered) await env.STATS.delete(`alert:${r.id}`);
}

// ---------------------------------------------------------------- run

function compose(toSend: { alert: Alert; kind: "new" | "still" }[], recovered: { id: string; since: string }[]) {
  const lines: string[] = [];
  const crit = toSend.filter((t) => t.alert.severity === "critical");

  let subject: string;
  if (toSend.length === 0) subject = `classifier.dev recovered: ${recovered.map((r) => r.id).join(", ")}`;
  else if (toSend.length === 1) subject = `classifier.dev ${crit.length ? "CRITICAL" : "warning"}: ${toSend[0].alert.title}`;
  else subject = `classifier.dev: ${toSend.length} alerts${crit.length ? ` (${crit.length} critical)` : ""}`;

  for (const { alert, kind } of toSend) {
    lines.push(`${alert.severity === "critical" ? "CRITICAL" : "WARNING"}  ${alert.title}`);
    if (kind === "still") lines.push("(still firing — reminder)");
    lines.push("");
    lines.push(alert.detail);
    lines.push("");
    lines.push("—".repeat(58));
    lines.push("");
  }
  for (const r of recovered) {
    lines.push(`RECOVERED  ${r.id}  (started ${r.since.slice(0, 16).replace("T", " ")}Z)`);
  }
  lines.push("");
  lines.push("https://classifier.dev/admin  ·  the dashboard this was read from");
  return { subject, body: lines.join("\n") };
}

// Keep the scoped Better Stack webhook independent from email delivery. Only
// forward capability alerts built from our fixed names and aggregate counts.
async function notifyBetterStack(env: Env, alerts: Alert[], canRecover: (id: string) => boolean) {
  const url = env.BETTER_STACK_WEBHOOK_URL;
  if (!url) return;
  const active = alerts.filter(a => a.id.startsWith("capability_"));
  const prefix = "better-stack:";
  const p = await plan(env, active, canRecover, prefix);
  const post = async (id: string, since: string, alert?: Alert) => {
    const response = await fetch(url, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(5000),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ alert: {
        id: `classifier-dev-${id}`, status: alert ? "firing" : "resolved", since,
        title: alert?.title ?? `Recovered ${id}`, detail: alert?.detail ?? "The alert condition has cleared.",
        severity: alert?.severity,
      } }),
    }).catch(() => null);
    if (!response?.ok) throw new Error(`Better Stack incident delivery failed (${response?.status ?? "network"})`);
  };
  const now = new Date(p.now).toISOString();
  const results = await Promise.allSettled([
    ...p.toSend.map(async ({ alert }) => {
      const since = p.open.get(alert.id)?.since ?? now;
      await post(alert.id, since, alert);
      await env.STATS.put(prefix + alert.id, JSON.stringify({ since, lastSent: now, severity: alert.severity } satisfies State));
    }),
    ...p.recovered.map(async ({ id, since }) => {
      await post(id, since);
      await env.STATS.delete(prefix + id);
    }),
  ]);
  const failure = results.find(r => r.status === "rejected");
  if (failure) throw failure.reason;
}

/**
 * Evaluate, decide what is worth saying, and say it. Returns the text it would
 * have sent so the same path can be previewed without emailing.
 */
export async function runAlerts(env: Env, opts: { send?: boolean; demo?: boolean } = { send: true }) {
  // A demo goes through compose and Resend exactly as a real alert does, so
  // sending one proves the whole path rather than the parts before the email.
  if (opts.demo) {
    const sample: Alert = {
      id: "demo",
      severity: "critical",
      title: "this is a test alert, nothing is wrong",
      detail:
        "Sent deliberately to prove the alerting path works end to end.\n\nA real one looks like this: what " +
        "fired, the numbers behind it, and what to go and check. Alerts email once when a condition starts, " +
        "again every six hours while it lasts, and once when it clears.",
    };
    const { subject, body } = compose([{ alert: sample, kind: "new" }], []);
    if (opts.send === false) return `SUBJECT: ${subject}\n\n${body}\n\n(preview only — not emailed)`;
    await deliver(env, subject, body);
    return `sent test alert: ${subject}`;
  }

  const { alerts, checked, observed } = await evaluate(env);
  const canRecover = (id: string) => {
    if (id.startsWith("capability_") && id !== "capability_analytics")
      return observed.has(id);
    if (id.endsWith("_attempt_failures") && alerts.some(a => a.id === "jev_analytics")) return false;
    return checked;
  };
  if (opts.send === false) return emailAlerts(env, alerts, checked, canRecover, false);
  const [email, incidents] = await Promise.allSettled([
    emailAlerts(env, alerts, checked, canRecover, true),
    notifyBetterStack(env, alerts, canRecover),
  ]);
  if (email.status === "rejected") throw email.reason;
  if (incidents.status === "rejected") throw incidents.reason;
  return email.value;
}

async function emailAlerts(env: Env, alerts: Alert[], checked: boolean, canRecover: (id: string) => boolean, send: boolean) {
  const p = await plan(env, alerts, canRecover);
  // An operator preview describes the current incident, even after its email
  // has been sent. Notification deduplication only governs delivery.
  if (!send && alerts.length) {
    const { subject, body } = compose(alerts.map((alert) => ({ alert, kind: p.open.has(alert.id) ? "still" : "new" })), p.recovered);
    return `SUBJECT: ${subject}\n\n${body}\n\n(preview only — not emailed)`;
  }

  if (!p.toSend.length && !p.recovered.length) {
    return `no alerts${checked ? "" : " (analytics unavailable)"} — ${alerts.length} firing, nothing new to say`;
  }

  const { subject, body } = compose(p.toSend, p.recovered);
  // A preview neither sends nor records: it must not silence the real alert.
  if (!send) return `SUBJECT: ${subject}\n\n${body}\n\n(preview only — not emailed)`;

  await deliver(env, subject, body);
  await commit(env, p);
  return `sent: ${subject}`;
}

async function deliver(env: Env, subject: string, body: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: "classifier.dev <onboarding@resend.dev>",
      to: [env.REPORT_TO],
      subject,
      text: body,
    }),
  });
  if (!res.ok) throw new Error(`resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
