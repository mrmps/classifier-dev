import assert from "node:assert/strict";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { accountApi } from "../src/http/account-api";
import { parseCreditInteger, postgresDatabase } from "../src/server/db";
import { appEnvironment } from "../src/server/environment";
import { performAction } from "../src/server/agents";
import { provisionTestAccount } from "../tests/support/account";
import worker, { type Env } from "../src/index";
import { TypeSafeClient } from "@typesafe-ai/sdk";

// Check the full account path: disabled routing, auth, oversize rejection,
// typed answers, no training writes, idempotency and provider-failure refunds.
const pg = new PGlite({ parsers: { 20: parseCreditInteger, 1700: parseCreditInteger } });
const db = postgresDatabase(queries => pg.transaction(async tx => {
  const results = [];
  for (const query of queries) {
    const result = await tx.query<Record<string, unknown>>(query.sql, query.params);
    results.push({ results: result.rows, meta: { changes: result.affectedRows ?? 0 } });
  }
  return results;
}));
const evidence: unknown[] = [];
const model = "classifier-long";
const questions = {
  arrived: { type: "noul", instructions: "Was the shipment delivered?" },
  outcome: { type: "choice", instructions: "Which outcome?", criteria: { delivered: null, lost: null } },
  severity: { type: "score", instructions: "How severe was the delay?", criteria: ["on time", "one day late", "later"] },
} as const;
const state = "Shipment delivered on time.\n" + "Warehouse had no other updates.\n".repeat(55_000);
const citation = [{ text: "Shipment delivered", start: 0, end: 18, score: 0.95 }];
const answers = {
  arrived: { type: "noul", noul: 0.98, evidence: citation },
  outcome: { type: "choice", choice: "delivered", confidence: 0.98, probabilities: { delivered: 0.98, lost: 0.02 }, evidence: citation },
  severity: { type: "score", score: 0.1, confidence: 0.9, legend: { 0: "on time", 1: "one day late", 2: "later" }, probabilities: { 0: 0.9, 1: 0.1, 2: 0 }, evidence: citation },
};
let calls = 0, writes = 0, malformed = false;
const fixture = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(request) {
  calls++;
  assert.equal(request.headers.get("authorization"), "Bearer test-secret");
  assert.deepEqual(await request.json(), { model, state, questions });
  return Response.json({ model, answers, usage: { input_tokens: malformed ? -1 : 1100, output_tokens: 20 } });
} });
const pending: Promise<unknown>[] = [];
const ctx = { waitUntil(p: Promise<unknown>) { pending.push(p); } } as ExecutionContext;
const env = appEnvironment({ APP_DB: db, APP_ACCOUNTS_ENABLED: "true", SPENDING_ENABLED: "true",
  PRIVACY_SALT: "local-e2e-privacy", API_KEY_ENCRYPTION_KEY: "test-only-key-encryption-secret-32-characters",
  TRAINING_DATA: { put() { writes++; } },
  STATS: { get: async () => null, put: async () => {} },
} as unknown as Env & { APP_DB: typeof db });
try {
  const directory = new URL("../migrations/postgres/", import.meta.url);
  for (const name of (await readdir(directory)).filter(name => name.endsWith(".sql")).sort())
    await pg.exec(await readFile(new URL(name, directory), "utf8"));
  await provisionTestAccount(new Request("http://localhost/auth/demo"), env);
  const key = String((await performAction("local-demo", { type: "enroll", client: "Codex" }, env)).secret);
  const baseURL = "https://classifier.dev";
  const request = async (input: string, init?: RequestInit) => {
    const http = new Request(input, init);
    const response = await accountApi(http, env, ctx) ?? await worker.fetch(http, env, ctx);
    assert.ok(response);
    while (pending.length) await Promise.all(pending.splice(0));
    const row = await db.prepare("SELECT status,actual_nano::text AS nano,input_tokens::integer AS tokens FROM app_usage WHERE id=?")
      .bind(response.headers.get("x-request-id")).first();
    evidence.push({ status: response.status, ledger: row });
    if (response.ok) {
      assert.equal(response.headers.get("x-classifier-data-sharing"), "off");
      const { usage } = await response.clone().json() as any;
      assert.deepEqual(row, { status: "completed", nano: String(42 * usage.input_tokens), tokens: usage.input_tokens });
    } else if (row) assert.equal(row.status, "refunded");
    return response;
  };
  const send = async (body: object, token = key, id = crypto.randomUUID()) =>
    (await request(baseURL + "/v1/systemone", { method: "POST", body: JSON.stringify(body), headers: {
      authorization: "Bearer " + token, "idempotency-key": id, "content-type": "application/json" } })).status;
  const listed = async () => {
    const fetch = globalThis.fetch;
    try {
      globalThis.fetch = (async (url: string | URL) => {
        assert.equal(String(url), "https://api.typesafe.ai/v1/models");
        return Response.json({ models: [{ name: "jev-latest" }] });
      }) as typeof fetch;
      env.TYPESAFE_API_KEY = "local-fixture";
      const response = await worker.fetch(new Request(baseURL + "/v1/models"), env, ctx);
      assert.equal(response.status, 200);
      const { models } = await response.json() as { models: { name: string }[] };
      evidence.push({ models: models.map(m => m.name) });
      return models.some(m => m.name === model);
    } finally { globalThis.fetch = fetch; }
  };
  const payload = { state: "sample", questions, model };
  assert.equal(await listed(), false);
  assert.equal(await send(payload), 503);
  env.CLASSIFIER_LONG_URL = fixture.url + "v1/systemone";
  env.CLASSIFIER_LONG_KEY = "test-secret";
  assert.equal(await listed(), true);
  assert.equal(await send(payload, "classifier_agent_invalid"), 401);
  assert.equal(await send(payload), 402);
  await db.prepare("UPDATE app_accounts SET paid_balance=balance WHERE id='local-demo'").run();
  assert.equal(await send({ ...payload, model: "jev-latest", state }), 413);
  assert.equal(await send({ ...payload, media: ["file"] }), 400);
  assert.equal(calls, 0);
  const client = new TypeSafeClient({ baseURL, apiKey: key, fetch: request, retry: { maxRetries: 0 }, timeout: 35000 });
  const id = crypto.randomUUID();
  const result = await client.systemOne({ model, state, questions: { ...questions, arrived: { ...questions.arrived, criteria: null } } }, { headers: { "idempotency-key": id, "x-classifier-share-data": "true" } });
  assert.deepEqual(result.answers, answers);
  assert.equal(await send(payload, key, id), 409);
  malformed = true;
  assert.equal(await send({ state, model, questions }), 502);
  assert.equal(calls, 2);
  if (process.env.CLASSIFIER_LONG_URL && process.env.CLASSIFIER_LONG_KEY) {
    env.CLASSIFIER_LONG_URL = process.env.CLASSIFIER_LONG_URL;
    env.CLASSIFIER_LONG_KEY = process.env.CLASSIFIER_LONG_KEY;
    const real = await client.systemOne({ model, state, questions });
    assert.equal(real.model, model);
    for (const [k, a] of Object.entries(real.answers)) assert.equal(a.type, questions[k as keyof typeof questions].type);
    evidence.push({ live: true, usage: real.usage });
  }
  assert.equal(writes, 0);
  assert.equal((await db.prepare("SELECT COUNT(*)::integer AS n FROM app_usage WHERE status='pending'").first())?.n, 0);
  console.log("Classifier Long SDK, auth, billing, privacy and failure paths passed.");
} finally {
  await mkdir("captures", { recursive: true });
  await writeFile("captures/classifier-long.json", JSON.stringify({ calls, writes, evidence }, null, 2));
  fixture.stop(true);
  await pg.close();
}
