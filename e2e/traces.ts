// Run with CLASSIFIER_AGENT_KEY and the local trace container on loopback port 8728.
// Uses local PostgreSQL auth and the real, billed inference API on synthetic data.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { accountApi } from "../src/http/account-api";
import { hashToken, postgresDatabase } from "../src/server/db";
import { appEnvironment } from "../src/server/environment";
import type { Env } from "../src/index";

const key = process.env.CLASSIFIER_AGENT_KEY;
if (!key) throw new Error("Set CLASSIFIER_AGENT_KEY for this live run");
const pg = new PGlite();
const db = postgresDatabase(queries => pg.transaction(async tx => {
  const results = [];
  for (const query of queries) {
    const result = await tx.query<Record<string, unknown>>(query.sql, query.params);
    results.push({ results: result.rows, meta: { changes: result.affectedRows ?? 0 } });
  }
  return results;
}));
let calls = 0;
const backend = {
  async fetch(request: Request) {
    calls++;
    assert.equal(request.url, "https://inference/v1/traces");
    assert.equal(request.headers.get("authorization"), "Bearer local-service");
    assert.equal(request.headers.has("cookie"), false);
    assert.ok(request.headers.get("x-trace-workspace") === "Bearer " + key);
    return fetch("http://127.0.0.1:8728/v1/traces", {
      method: "POST", body: request.body, redirect: "error",
      headers: { "content-type": "application/json", authorization: request.headers.get("x-trace-workspace")! },
    });
  },
};
const env = appEnvironment({
  APP_DB: db, APP_ACCOUNTS_ENABLED: "true", SPENDING_ENABLED: "true",
  CLASSIFIER_LONG_KEY: "local-service", CLASSIFIER_LONG_BACKEND: backend,
} as unknown as Env & { APP_DB: typeof db });
const send = async (credential: string, method = "POST") => {
  const response = await accountApi(new Request("https://classifier.dev/v1/traces", {
    method, headers: { authorization: "Bearer " + credential, cookie: "ignored=1" },
    body: method === "POST" ? JSON.stringify({
      trace: [{ role: "user", content: "Check the build." }, { role: "tool", content: "Build failed." }],
      questions: { build: { type: "choice", instructions: "Did the build pass?", criteria: { yes: null, no: null } } },
    }) : undefined,
  }), env, { waitUntil() {} } as ExecutionContext);
  assert.ok(response);
  return response;
};
try {
  await pg.exec("CREATE TABLE app_agents (account_id text, token_hash text, status text)");
  await pg.query("INSERT INTO app_agents VALUES ('test', $1, 'connected')", [await hashToken(key)]);
  assert.equal((await send("classifier_agent_bad")).status, 401);
  assert.equal((await send(key, "GET")).status, 405);
  assert.equal((await send("", "OPTIONS")).status, 204);
  assert.equal(calls, 0);
  const result = await send(key);
  assert.equal(result.status, 200);
  assert.match(result.headers.get("cache-control")!, /no-store/);
  const body = await result.json();
  assert.equal(body.answers.build.choice, "no");
  assert.equal(body.coverage.complete, true);
  await pg.exec("UPDATE app_agents SET status='revoked'");
  assert.equal((await send(key)).status, 401);
  assert.equal(calls, 1);
  await mkdir("captures", { recursive: true });
  await writeFile("captures/traces.json", JSON.stringify({ calls, body }, null, 2));
  console.log("Trace account API, loopback container and live inference passed.");
} finally {
  await pg.close();
}
