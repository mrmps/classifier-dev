// Failures to catch: one media outage hidden by healthy text traffic, a false
// recovery on missing telemetry, duplicate incidents, leaking analytics data,
// broken webhooks silencing email, and previews writing incident state.
import { Database } from "bun:sqlite";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import worker, { type Env } from "../src/index";

const kv = new Map<string, string>();
const env = {
  REPORT_KEY: "preview-fixture",
  AE: {},
  BETTER_STACK_WEBHOOK_URL: "https://incidents.betterstack.com/api/v1/incoming-webhook/test",
  STATS: {
    get: async (k: string) => kv.get(k) ?? null,
    put: async (k: string, value: string) => kv.set(k, value),
    list: async ({ prefix }: { prefix: string }) => ({
      keys: [...kv.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })),
    }),
    delete: async (k: string) => kv.delete(k),
  },
} as unknown as Env;
const sample = {
  id: "audio", successful: 0, failed: 2, p50_ms: 150, p95_ms: 210, p99_ms: 310,
  escalated: 0, escalation_failed: 0, fallback_count: 0, provider_auth_errors: 2, provider_quota_errors: 0, usd: 0,
};
let rows = [sample], down = false, rejectWebhook = true;
const posts: { id: string; title: string; detail: string; status: string }[] = [];
const email: string[] = [];
// Feed provider and caller refusals with the same status through the real filter.
// A successful Smart HTTP response can conceal a failed reasoning request.
const db = new Database(":memory:");
db.exec(`CREATE TABLE classifier_events(timestamp INTEGER DEFAULT (unixepoch()), _sample_interval INTEGER DEFAULT 1,
  blob12 TEXT, blob4 TEXT, blob7 TEXT DEFAULT '', double2 REAL DEFAULT 1, double3 REAL DEFAULT 0,
  double5 REAL DEFAULT 0, double9 REAL DEFAULT 0, double15 REAL DEFAULT 0, double16 REAL DEFAULT 0, double17 REAL DEFAULT 0)`);
let useEvents = false;
const nativeFetch = globalThis.fetch;
globalThis.fetch = (async (input, init) => {
  const url = String(input);
  const body = String(init?.body);
  if (url.includes("/analytics_engine/sql")) {
    if (down) return new Response("PRIVATE", { status: 503 });
    if (useEvents && body.includes("provider_auth_errors")) {
      const sql = body.replace(/quantileWeighted\([^)]+\)\([^)]+\)/g, "max(double2)")
        .replace(/toDateTime\(now\(\)\) - INTERVAL '(\d+)' MINUTE/g, "(unixepoch()-60*$1)");
      return Response.json({ data: db.query(sql).all() });
    }
    if (body.includes("provider_auth_errors"))
      return Response.json({ data: body.includes("'1440'") ? rows.map(r => ({ ...r, successful: 5000, usd: 2 })) : rows });
    return Response.json({ data: [{ status: "200", model: "jev-1.13.0", reason: "PRIVATE",
      requests: 5000, ms_sum: 3000, usd: 0.01 }] });
  }
  if (url === "https://api.resend.com/emails") {
    email.push(JSON.parse(body).subject);
    return Response.json({});
  }
  assert.equal(url, env.BETTER_STACK_WEBHOOK_URL);
  assert.doesNotMatch(body, /PRIVATE|preview-fixture|incoming-webhook/);
  if (rejectWebhook) return new Response("PRIVATE", { status: 503 });
  posts.push(JSON.parse(body).alert);
  return Response.json({});
}) as typeof fetch;
const server = Bun.serve({
  hostname: "127.0.0.1", port: 0,
  fetch: req => worker.fetch(req, env, { waitUntil() {} } as ExecutionContext),
});
const check = (send = true) => nativeFetch(`http://127.0.0.1:${server.port}/alerts?send=${+send}`, {
  headers: { authorization: "Bearer preview-fixture" },
});
try {
  assert.match(await (await check(false)).text(), /audio/i);
  assert.equal(kv.size, 0);
  assert.equal(email.length, 0);
  const failed = await check();
  assert.equal(failed.status, 500);
  assert.doesNotMatch(await failed.text(), /PRIVATE|incoming-webhook/);
  assert.equal(email.length, 1);
  rejectWebhook = false;
  assert.equal((await check()).status, 200);
  assert.equal((await check()).status, 200);
  assert.equal(email.length, 1);
  const audio = () => posts.filter(p => p.id.includes("audio"));
  assert.deepEqual(audio().map(p => p.status), ["firing"]);
  assert.match(audio()[0].detail, /auth/i);
  down = true;
  assert.equal((await check()).status, 200);
  down = false;
  rows = [];
  assert.equal((await check()).status, 200);
  assert.equal(audio().length, 1);
  rows = [{ ...sample, failed: 0, successful: 30, provider_auth_errors: 0 }];
  assert.equal((await check()).status, 200);
  assert.deepEqual(audio().map(p => p.status), ["firing", "resolved"]);
  rows = [{ ...rows[0], id: "video", p95_ms: 24000, p99_ms: 26000, fallback_count: 6,
    provider_quota_errors: 5, usd: 2 }];
  assert.equal((await check()).status, 200);
  const detail = posts.filter(p => p.id.includes("video")).map(p => p.detail).join(" ");
  for (const condition of [/quota/i, /fallback/i, /p95/i, /spend/i]) assert.match(detail, condition);
  useEvents = true;
  db.exec(`INSERT INTO classifier_events(blob12, blob4, double16, double17, double5) VALUES
    ('systemone','401',1,0,0),('systemone','402',1,0,0),('systemone','403',1,0,0),
    ('systemone','401',0,0,0),('systemone','429',0,1,0),('smart','200',0,0,1)`);
  assert.equal((await check()).status, 200);
  const system = posts.find(p => p.id.includes("systemone"));
  assert.match(system?.detail ?? "", /4 of 4 requests failed.*auth errors 3, quota errors 1/i);
  const smart = () => posts.filter(p => p.id.includes("smart")).map(p => p.status);
  assert.deepEqual(smart(), ["firing"]);
  db.exec("UPDATE classifier_events SET double5=0");
  assert.equal((await check()).status, 200);
  assert.deepEqual(smart(), ["firing"], "a confident first answer never tested the reasoning provider");
  db.exec("UPDATE classifier_events SET double15=1 WHERE blob12='smart'");
  assert.equal((await check()).status, 200);
  assert.deepEqual(smart(), ["firing", "resolved"]);
  const report = await nativeFetch(`http://127.0.0.1:${server.port}/report`, {
    headers: { authorization: "Bearer preview-fixture" },
  });
  assert.equal(report.status, 200);
  const digest = await report.text();
  assert.match(digest, /99\.95%/);
  assert.match(digest, /System One text.*0\.000%.*below target/);
  assert.match(digest, /Smart classification.*100\.000%/);
  assert.match(digest, /Video.*no requests/);
  assert.match(digest, /estimated spend/);
  await mkdir("captures", { recursive: true });
  await writeFile("captures/customer-alerts.json", JSON.stringify({ posts, email }, null, 2));
  console.log("Customer alert delivery, deduplication and recovery passed");
} finally {
  server.stop(true);
  globalThis.fetch = nativeFetch;
}
