import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import worker, { type Env } from "../src/index";

const db = new PGlite();
for (const name of ["0007_newsletter", "0009_newsletter_latency"]) {
  await db.exec(await Bun.file(`migrations/postgres/${name}.sql`).text());
}
const env = {
  DATABASE_URL: "postgres://writer@example.invalid/db",
  NEWSLETTER_CONFIRMATION_SECRET: "local-secret-long-enough-for-testing",
  NEWSLETTER_FROM: "updates@example.invalid",
  NEWSLETTER_RESEND_API_KEY: "fake",
  REPORT_TO: "owner@example.invalid",
} as Env;
const tasks: Promise<unknown>[] = [];
const attempts: string[] = [];
const alerts: string[] = [];
let token = "";
let confirmationStatus = 200;
const originalFetch = globalThis.fetch;
globalThis.fetch = (async (url: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body));
  if (url.endsWith("/sql")) return Response.json(await db.query(body.query, body.params));
  assert.equal(url, "https://api.resend.com/emails");
  if (body.to[0] === env.REPORT_TO) {
    assert(!body.text.includes("token="));
    const key = new Headers(init.headers).get("idempotency-key");
    assert(key);
    attempts.push(key);
    if (attempts.length === 1) return new Response("", { status: 429 });
    alerts.push(key);
    return Response.json({ id: "alert" });
  }
  token = body.text.match(/token=([^\s]+)/)[1];
  return Response.json({}, { status: confirmationStatus });
}) as typeof fetch;

async function post(path: string, body: unknown, status: number) {
  const response = await worker.fetch(new Request(`https://classifier.dev/subscribe${path}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }), env, { waitUntil: task => tasks.push(task) } as ExecutionContext);
  await Promise.all(tasks.splice(0));
  assert.equal(response.status, status);
}
const rows = async () => (await db.query(
  "select confirmed_at is not null as confirmed, unsubscribed_at is not null as opted_out, wants from subscriber order by id",
)).rows;

try {
  const email = "test@example.org";
  await post("", { email: "invalid" }, 400);
  assert.deepEqual(await rows(), []);
  await post("", { email, wants: ["private"] }, 202);
  const pending = await rows();
  assert.deepEqual(pending, [{ confirmed: false, opted_out: false, wants: [] }]);
  assert.equal(attempts[0], attempts[1]);
  await post("/confirm", { token }, 200);
  const confirmed = await rows();
  assert.deepEqual(confirmed, [{ confirmed: true, opted_out: false, wants: ["private"] }]);
  assert.equal(alerts.length, 1);
  await post("", { email, wants: ["trained"] }, 202);
  assert.deepEqual(await rows(), confirmed);
  await db.exec("update subscriber set unsubscribed_at = now()");
  await post("", { email }, 202);
  await post("/confirm", { token }, 200);
  const optedOut = await rows();
  assert.deepEqual(optedOut, [{ confirmed: true, opted_out: true, wants: ["private"] }]);
  assert.equal(alerts.length, 3);

  confirmationStatus = 503;
  await post("", { email: "failure@example.org" }, 503);
  assert.deepEqual(await rows(), [...optedOut, ...pending]);
  assert.equal(new Set(alerts).size, 4);
  assert.equal(alerts.length, 4);
  await Bun.write("captures/newsletter.json", JSON.stringify({
    pending, confirmed, optedOut, confirmationStatus, alerts: alerts.length, attempts: attempts.length,
  }, null, 2));
} finally {
  globalThis.fetch = originalFetch;
  await db.close();
}
