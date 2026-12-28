import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { sessionEncryption } from "@workos/authkit-session";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { convertV4MiniflareOptions, Miniflare, Response as WorkerResponse } from "miniflare";

const root = resolve(process.argv[2] ?? "dist");
const artifact = process.argv[3] ?? "captures/dashboard";
const pg = new PGlite();
for (const file of (await readdir("migrations/postgres")).filter((name) => name.endsWith(".sql")).sort()) {
  await pg.exec(await readFile(`migrations/postgres/${file}`, "utf8"));
}
const password = "dashboard-browser-fixture-only-123456789";
const user = { id: "user_dashboard_fixture", firstName: "Jamie", lastName: "Example", email: "jamie@example.invalid", emailVerified: true };
const identityId = `workos:${user.id}`;
const key = "classifier_agent_dashboard_fixture";
const at = new Date().toISOString();
await pg.query(`INSERT INTO app_accounts(id,email,name,balance,paid_balance,reset_at,created_at,period_start,default_key_provisioned,signup_granted_at)
  VALUES($1,$2,'Jamie Example',1205000,1200000,$3,$3,$3,true,$3)`, [identityId, user.email, at]);
await pg.query("INSERT INTO app_workspaces(account_id,kind,mode,created_at) VALUES($1,'personal','hosted',$2)", [identityId, at]);
await pg.query("INSERT INTO app_memberships(identity_account_id,workspace_id,role,joined_at) VALUES($1,$1,'owner',$2)", [identityId, at]);
await pg.query("INSERT INTO app_autumn_customers(account_id,customer_id,identity_verified_at) VALUES($1,'fixture',$2)", [identityId, at]);
await pg.query(`INSERT INTO app_agents(id,account_id,name,client,status,last_used,token_hash,prefix,created_at)
  VALUES('fixture-key',$1,'Example API key','API','connected',$2,$3,'classifier_agent_test',$2)`,
  [identityId, at, createHash("sha256").update(key).digest("hex")]);

const { privateKey, publicKey } = await generateKeyPair("RS256");
const jwt = await new SignJWT({ sid: "session_current" }).setProtectedHeader({ alg: "RS256", kid: "fixture" })
  .setSubject(user.id).setExpirationTime("1h").sign(privateKey);
const cookie = await sessionEncryption.sealData({ accessToken: jwt, refreshToken: "fixture", user }, { password });
const jwk = { ...await exportJWK(publicKey), kid: "fixture", alg: "RS256" };
let otherSession = true;
let organizationEnabled = false;
let orgName = "Fixture organization";
let domainPortalRequested = false;
let calls = { database: 0, workos: 0, analytics: 0 };
const serverRoot = resolve(root, "server");
const modules = (await readdir(serverRoot, { recursive: true })).filter((name) => /\.(js|wasm)$/.test(name))
  .sort((a, b) => a === "index.js" ? -1 : b === "index.js" ? 1 : a.localeCompare(b))
  .map((path) => ({ type: path.endsWith(".wasm") ? "CompiledWasm" : "ESModule", path: resolve(serverRoot, path) }));
const mf = new Miniflare(convertV4MiniflareOptions({
  host: "127.0.0.1", port: 0, workers: [{
    name: "dashboard-fixture", modules, modulesRoot: serverRoot,
    compatibilityDate: "2026-08-01", compatibilityFlags: ["nodejs_compat"],
    durableObjects: { LIMITER: { className: "RateLimiter", useSQLite: true }, DASHBOARD_BATCHES: { className: "DashboardBatches", useSQLite: true } },
    kvNamespaces: ["STATS"],
    assets: { directory: resolve(root, "client"), routerConfig: { has_user_worker: true }, run_worker_first: ["/app", "/app/*", "/_server/*", "/login", "/auth/*"] },
    bindings: {
      DATABASE_URL: "postgres://fixture:fixture@fixture.neon.tech/fixture",
      PRIVACY_SALT: "dashboard-batch-fixture", WORKOS_API_KEY: "sk_test_fixture", WORKOS_CLIENT_ID: "client_fixture",
      WORKOS_REDIRECT_URI: "http://localhost/api/auth/callback", WORKOS_COOKIE_PASSWORD: password,
      API_KEY_ENCRYPTION_KEY: "public-browser-fixture-encryption-key",
      CLASSIFIER_LONG_URL: "https://trace.fixture.invalid/v1/systemone", CLASSIFIER_LONG_KEY: "trace-fixture",
      APP_ACCOUNTS_ENABLED: "true", SPENDING_ENABLED: "true", TYPESAFE_API_KEY: "provider-fixture", AI_GATEWAY_DISABLED: "true", BILLING_SIGNING_KEY: "billing-fixture",
      AUTUMN_SECRET_KEY: "autumn-fixture", AUTUMN_PRO_PLAN_ID: "plan-fixture",
      CLOUDFLARE_ACCOUNT_ID: "0".repeat(32), CF_ANALYTICS_TOKEN: "analytics-fixture",
    },
    outboundService: async (request) => {
      const url = new URL(request.url);
      if (url.hostname.endsWith(".neon.tech")) {
        calls.database++;
        const body = await request.json();
        await delay(35);
        try {
          const results = await pg.transaction(async (tx) => {
            const results = [];
            for (const query of body.queries ?? [body]) {
              const result = await tx.query(query.query, query.params);
              results.push({
                fields: result.fields, rowCount: result.affectedRows ?? result.rows.length,
                rows: result.rows.map((row) => result.fields.map(({ name }) => {
                  const value = row[name];
                  if (value === null) return null;
                  if (typeof value === "object") return JSON.stringify(value);
                  if (typeof value === "boolean") return value ? "t" : "f";
                  return String(value);
                })),
              });
            }
            return results;
          });
          return WorkerResponse.json(body.queries ? { results } : results[0]);
        } catch (error) {
          return WorkerResponse.json({ message: error.message, code: error.code }, { status: 400 });
        }
      }
      if (url.hostname === "api.workos.com") {
        calls.workos++;
        await delay(65);
        if (url.pathname.includes("/jwks/")) return WorkerResponse.json({ keys: [jwk] });
        const list = (data) => WorkerResponse.json({ object: "list", data, list_metadata: { before: null, after: null } });
        if (url.pathname.endsWith("/organization_memberships"))
          return list(organizationEnabled ? [{
            object: "organization_membership", id: "om_fixture", organization_id: "org_fixture",
            organization_name: orgName, user_id: user.id, status: "active", role: { slug: "owner" },
            created_at: at, updated_at: at, custom_attributes: {},
          }] : []);
        if (url.pathname.endsWith("/roles")) return list([{
          object: "role", slug: "owner", name: "Owner", type: "EnvironmentRole", permissions: ["classifier:workspace:own"],
        }]);
        if (url.pathname === "/organizations/org_fixture") {
          if (request.method !== "GET") orgName = (await request.json()).name;
          return WorkerResponse.json({ object: "organization", id: "org_fixture", name: orgName,
            domains: [{ object: "organization_domain", id: "domain_fixture", domain: "example.invalid", state: "verified" }],
            created_at: at, updated_at: at });
        }
        if (url.pathname === "/portal/generate_link") {
          const body = await request.json();
          assert.equal(body.organization, "org_fixture");
          assert.equal(body.intent, "domain_verification");
          assert.equal(new URL(body.return_url).pathname, "/app/organization");
          domainPortalRequested = true;
          return WorkerResponse.json({ link: "https://portal.example.invalid/" });
        }
        if (url.pathname === `/user_management/users/${user.id}`)
          return WorkerResponse.json({ object: "user", id: user.id, email: user.email, email_verified: true,
            first_name: user.firstName, last_name: user.lastName, created_at: at, updated_at: at });
        if (url.pathname === "/user_management/invitations") return list([]);
        if (url.pathname.endsWith(`/users/${user.id}/sessions`)) {
          const session = { object: "session", user_id: user.id, ip_address: null, user_agent: null,
            auth_method: "email_code", status: "active", expires_at: new Date(Date.now() + 3_600_000).toISOString(),
            started_at: at, created_at: at, updated_at: at, ended_at: null };
          return list([{ ...session, id: "session_current" }, ...(otherSession ? [{ ...session, id: "session_other" }] : [])]);
        }
        if (url.pathname === "/user_management/sessions/revoke") {
          const body = await request.json();
          assert.deepEqual(body, { session_id: "session_other" });
          otherSession = false;
          return WorkerResponse.json({});
        }
      }
      if (url.hostname === "api.cloudflare.com") {
        calls.analytics++;
        await delay(110);
        const sql = await request.text();
        if (process.env.DASHBOARD_CHECK_FEATURES?.startsWith("usage-") && sql.includes("GROUP BY dimension"))
          await delay(1_500);
        const metrics = {
          requests: 1250, items: 1410, inputTokens: 407223, outputTokens: 0,
          retailCostUsd: 0.0171, latencyMs: 113, errors: 3, sampleInterval: 1,
        };
        return WorkerResponse.json({ data: [sql.includes("GROUP BY bucket")
          ? { ...metrics, bucket: at }
          : sql.includes("GROUP BY dimension")
            ? { ...metrics, dimension: sql.includes(" AS dimension") && sql.includes("IF(double8<100") ? "100to499"
                : sql.includes("blob10 AS dimension") ? "429" : sql.includes("blob7 AS dimension") ? "jev-1.13.0" : "fixture-key" }
            : sql.includes("ORDER BY timestamp DESC")
              ? { ...metrics, timestamp: at, requestId: "fixture-request", keyId: "fixture-key",
                  source: "API", tier: "fast", status: "error", httpStatus: "429", model: "jev-1.13.0" } : metrics] });
      }
      if (url.hostname === "trace.fixture.invalid") {
        const { state, questions } = await request.json();
        assert.equal(state[0].role, "user");
        assert.equal(questions.outcome.type, "choice");
        const text = state.at(-1).content;
        return WorkerResponse.json({ model: "classifier-long", usage: { input_tokens: 100, output_tokens: 5 },
          answers: { outcome: { type: "choice", choice: "completed", confidence: 1,
            probabilities: { completed: 1, partial: 0, failed: 0, unclear: 0 },
            evidence: [{ text, start: 0, end: text.length, score: 1 }] } } });
      }
      if (url.hostname === "api.typesafe.ai") {
        const body = await request.json();
        if (JSON.stringify(body.state ?? "").includes("fixture slow request")) await delay(1800);
        const answers = Object.fromEntries(Object.entries(body.questions ?? {}).map(([id, question]) => {
          const labels = Object.keys(question.criteria ?? {});
          return [id, { type: "choice", choice: labels[0], confidence: 1,
            probabilities: Object.fromEntries(labels.map((label, index) => [label, index === 0 ? 1 : 0])) }];
        }));
        return WorkerResponse.json({ answers, model: "jev-1.13.0", usage: { input_tokens: 100, output_tokens: 0 } });
      }
      return WorkerResponse.json({ error: "Unexpected outbound request in dashboard fixture" }, { status: 502 });
    },
  }],
}));

const browserPath = process.env.AGENT_BROWSER_BIN ?? "agent-browser";
const session = `classifier-dashboard-${process.pid}`;
const run = promisify(execFile);
const browser = async (...args) => (await run(browserPath, ["--session", session, ...args])).stdout;
const ready = async (title) => browser("wait", "--fn", `document.querySelector("main h1")?.textContent === ${JSON.stringify(title)}`);
const screenshot = (name) => browser("screenshot", resolve(artifact, name + ".png"));
const metrics = [];
try {
  await mkdir(artifact, { recursive: true });
  const origin = (await mf.ready).origin;
  const anonymous = await fetch(origin + "/app", { redirect: "manual", headers: { accept: "text/html" } });
  assert.ok([302, 307].includes(anonymous.status), `${anonymous.status}: ${await anonymous.text()}`);
  assert.ok(anonymous.headers.get("location")?.startsWith("/login"));
  await browser("open", origin + "/site/public/brand/favicon.svg");
  await browser("cookies", "set", "wos-session", cookie);
  await browser("set", "viewport", "1440", "960");
  for (const [path, title, name] of [
    ["/app/keys", "API keys", "api-keys"],
    ["/app", "Home", "home"],
    ["/app/usage", "Usage", "usage"],
    ["/app/team", "Team", "members"],
  ]) {
    const samples = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      calls = { database: 0, workos: 0, analytics: 0 };
      await browser("open", origin + path);
      await ready(title);
      const timing = await browser("eval", "Math.round(performance.getEntriesByType('navigation')[0].responseStart)");
      const scripts = await browser("eval", "performance.getEntriesByType('resource').filter(entry => entry.initiatorType === 'script' || entry.name.endsWith('.js')).reduce((sum, entry) => sum + entry.encodedBodySize, 0)");
      samples.push({ ttfbMs: Number(timing.trim()), scriptBytes: Number(scripts.trim()), ...calls });
    }
    if (name === "usage" && process.env.DASHBOARD_CHECK_FEATURES === "usage-progressive") {
      await browser("wait", "--text", "Loading breakdown…");
      await browser("wait", "--fn", "document.querySelector('.recharts-surface')?.clientHeight > 0");
      assert.match(await browser("get", "text", "main"), /Loading breakdown…/);
      await screenshot("usage-progressive");
    }
    if (name === "usage" && process.env.DASHBOARD_CHECK_FEATURES === "usage-baseline") {
      await browser("wait", "--text", "Loading usage…");
      await screenshot("usage-progressive");
    }
    if (name === "usage") await browser("wait", "--fn", "document.querySelector('button[aria-label=\"Export usage CSV\"]')?.matches(':enabled')");
    if (name === "home") await browser("wait", "--fn", "document.body.innerText.includes('$0.0171')");
    if (["usage", "home"].includes(name)) await browser("wait", "--fn", "document.querySelector('.recharts-surface')?.clientHeight > 0");
    await screenshot(name);
    metrics.push({ path, samples });
  }
  await browser("open", origin + "/app/keys");
  await ready("API keys");
  calls = { database: 0, workos: 0, analytics: 0 };
  await browser("click", 'a[href="/app/settings"]');
  await ready("Settings");
  metrics.push({ navigation: "API keys → Settings", ...calls });
  await browser("set", "viewport", "390", "844");
  await browser("open", origin + "/app/keys");
  await ready("API keys");
  await screenshot("api-keys-mobile");
  if (process.env.DASHBOARD_CHECK_FEATURES === "security-baseline") {
    await browser("set", "viewport", "1440", "960");
    await browser("open", origin + "/app/settings");
    await ready("Settings");
    await screenshot("account-security");
    await browser("set", "viewport", "390", "844");
    await screenshot("account-security-mobile");
  }
  if (process.env.DASHBOARD_CHECK_FEATURES === "security") {
    await browser("set", "viewport", "1440", "960");
    await browser("open", origin + "/app/settings");
    await ready("Settings");
    await browser("wait", "--text", "Current session");
    await screenshot("account-security");
    await browser("find", "role", "button", "click", "--name", "Sign out session", "--exact");
    await browser("click", '[role="alertdialog"] button:last-of-type');
    await browser("wait", "--text", "Session signed out.");
    assert.equal(otherSession, false);
    await browser("wait", "--text", "Current session");
    await browser("set", "viewport", "390", "844");
    await screenshot("account-security-mobile");
    organizationEnabled = true;
    await pg.query(`INSERT INTO app_accounts(id,email,name,balance,reset_at,created_at,period_start,default_key_provisioned)
      VALUES('workos:org_fixture',$1,$2,0,$3,$3,$3,true)`, [user.email, orgName, at]);
    await pg.query("INSERT INTO app_workspaces(account_id,kind,mode,created_at) VALUES('workos:org_fixture','organization','hosted',$1)", [at]);
    await browser("cookies", "set", "classifier_workspace", "workos%3Aorg_fixture");
    await browser("set", "viewport", "1440", "960");
    await browser("open", origin + "/app/organization");
    await ready("Organization");
    await browser("wait", "--fn", "document.querySelector('main')?.innerText.includes('example.invalid')");
    await screenshot("organization-domains");
    await browser("find", "label", "Workspace name", "fill", "Renamed fixture organization");
    await browser("find", "role", "button", "click", "--name", "Save", "--exact");
    await browser("wait", "--text", "Organization name saved.");
    assert.equal(orgName, "Renamed fixture organization");
    await browser("network", "route", "https://portal.example.invalid/**", "--body", "Fixture for the WorkOS portal");
    await browser("find", "role", "button", "click", "--name", "Manage domains in WorkOS");
    await browser("wait", "--url", "https://portal.example.invalid/");
    assert.equal(domainPortalRequested, true);
    metrics.push({ feature: "same-account session sign-out, workspace rename and domain verification" });
  }
  if (["requests", "activity-baseline"].includes(process.env.DASHBOARD_CHECK_FEATURES)) {
    await browser("set", "viewport", "1440", "960");
    await browser("open", origin + "/app/activity");
    await ready("Activity");
    await browser("wait", "--text", "Example API key");
    await screenshot("activity");
    if (process.env.DASHBOARD_CHECK_FEATURES === "requests") {
      await browser("find", "role", "button", "click", "--name", "View request fixture-request");
      await browser("wait", "--text", "429");
      await browser("wait", "--text", "113 ms");
      await screenshot("request-details");
      await browser("press", "Escape");
      await browser("wait", "--fn", "!document.querySelector('[role=dialog]')");
      await browser("find", "role", "tab", "click", "--name", "Diagnostics");
      await browser("wait", "--text", "100–499 ms");
      await browser("wait", "--text", "429");
      await browser("wait", "--text", "jev-1.13.0");
      await screenshot("diagnostics");
      await browser("set", "viewport", "390", "844");
      await screenshot("diagnostics-mobile");
      metrics.push({ feature: "activity details and latency, model, HTTP status breakdowns" });
    }
  }
  const feature = process.env.DASHBOARD_CHECK_FEATURES;
  if (feature === "batches" || feature === "playground") {
    await browser("set", "viewport", "1440", "960");
    await browser("open", origin + "/app/keys");
    await ready("API keys");
    await browser("find", "role", "button", "click", "--name", "Create API key");
    await browser("find", "label", "Key name", "fill", "Playground fixture");
    await browser("click", '[role="dialog"] button[type="submit"]');
    await browser("wait", "--text", "Keep this key private.");
  }
  if (feature === "playground") {
    await browser("open", origin + "/models");
    await ready("Classifier Auto");
    for (const model of ["auto", "fast", "smart", "omni", "long"])
      assert.equal(Number(await browser("get", "count", `main #classifier-${model}`)), 1);
    for (const preset of ["text", "media", "document", "trace"])
      assert.equal(Number(await browser("get", "count", `main #${preset} a[href="/app/playground?preset=${preset}"]`)), 1);
    const sample = JSON.parse(await browser("get", "text", "main #trace pre code"));
    assert.equal(sample.trace[0].role, "user");
    assert(sample.questions && !("state" in sample));
    assert.match(await browser("get", "text", "main #trace"), /POST \/v1\/systemone/);
    await browser("wait", "--fn", "document.fonts.status === 'loaded'");
    await delay(750);
    await screenshot("models-public");
    await browser("set", "viewport", "390", "844");
    assert.equal((await browser("eval", "document.documentElement.scrollWidth <= innerWidth")).trim(), "true");
    await screenshot("models-public-mobile");
    await browser("set", "viewport", "1440", "960");
    await browser("open", origin + "/app/models");
    await ready("Models");
    await browser("wait", "--text", "Agent trace");
    await screenshot("models");
    await browser("find", "role", "button", "click", "--name", "classifier-auto details");
    await browser("wait", "--text", "Request parameter");
    await delay(250);
    await screenshot("model-details");
    await browser("find", "role", "link", "click", "--name", "Open in Playground");
    await ready("Playground");
    await browser("wait", "--text", "Run request");
    await browser("click", "form details > summary");
    await browser("find", "role", "tab", "click", "--name", "Typed decision");
    await browser("find", "role", "button", "click", "--name", "Run request");
    await browser("wait", "--fn", "document.querySelector('[aria-label=Result]').innerText.includes('HTTP 200')");
    assert.match(await browser("get", "text", '[aria-label="Result"]'), /bug/);
    assert.equal(Number(await browser("get", "count", '[aria-label="API endpoint"] [role="tab"]')), 2);
    await screenshot("typed-decision");
    await browser("find", "role", "tab", "click", "--name", "Classification");
    await browser("find", "role", "button", "click", "--name", "Run request");
    await browser("wait", "--fn", "document.querySelector('[aria-label=Result]').innerText.includes('HTTP 200')");
    assert.match(await browser("get", "text", '[aria-label="Result"]'), /bug/);
    const { rows: [usage] } = await pg.query("SELECT COUNT(*) AS count FROM app_usage WHERE account_id=$1", [identityId]);
    assert.equal(Number(usage.count), 2);
    await screenshot("classification");
    await browser("click", '[aria-label="Result format"] button:nth-of-type(2)');
    assert.match(await browser("get", "text", '[aria-label="Result"]'), /"label": "bug"/);
    await browser("set", "viewport", "390", "844");
    await delay(300);
    await screenshot("playground-mobile");
    await browser("set", "viewport", "1440", "960");
    await browser("find", "role", "tab", "click", "--name", "Agent trace");
    await browser("wait", "--text", "Trace messages");
    await browser("find", "role", "button", "click", "--name", "Run request");
    await browser("wait", "--fn", "document.querySelector('[aria-label=Result]').innerText.includes('HTTP 200')");
    assert.match(await browser("get", "text", '[aria-label="Result"]'), /12 passed, 0 failed/);
    await screenshot("playground-trace");
    await browser("click", '[aria-label="Request editor"] button:nth-of-type(2)');
    const traceRequest = JSON.parse(await browser("get", "value", "form textarea"));
    assert.equal(traceRequest.model, "classifier-auto");
    assert.equal(traceRequest.trace[0].role, "user");
    assert.equal(traceRequest.questions.outcome.type, "choice");
    assert(!("state" in traceRequest));
    await browser("set", "viewport", "390", "844");
    await delay(300);
    await screenshot("playground-trace-json-mobile");
    assert.equal((await browser("eval", "document.documentElement.scrollWidth <= innerWidth")).trim(), "true");
    await browser("find", "role", "tab", "click", "--name", "Document");
    await browser("wait", "--text", "Document text");
    await browser("click", '[aria-label="Request editor"] button:nth-of-type(2)');
    const documentRequest = JSON.parse(await browser("get", "value", "form textarea"));
    assert.equal(documentRequest.model, "classifier-auto");
    assert(documentRequest.input && !("trace" in documentRequest));
    await browser("find", "role", "tab", "click", "--name", "Media");
    assert.equal(await browser("get", "count", 'input[type="file"]:required').then(Number), 1);
    await browser("set", "viewport", "1440", "960");
    metrics.push({ feature: "model catalog, classification, typed decisions, agent traces, documents and media", requests: 3 });
  }
  if (feature === "batches") {
    const jsonl = resolve(artifact, "batch-example.jsonl");
    const records = [
      { custom_id: "support", method: "POST", url: "/v1/classify", body: { input: "A test error", labels: ["bug", "praise"] } },
      { custom_id: "decision", method: "POST", url: "/v1/systemone", body: { state: "A test error",
          questions: { route: { type: "choice", instructions: "Route the request", criteria: { bug: null, praise: null } } } } },
      { custom_id: "bad", method: "POST", url: "/v1/classify", body: { input: 123, labels: ["one", "two"] } },
    ];
    await writeFile(jsonl, records.map((record) => JSON.stringify(record)).join("\n") + "\n");
    await browser("open", origin + "/app/files");
    await ready("Files");
    await browser("wait", "--text", "Download example");
    await browser("upload", 'input[type="file"]', jsonl);
    await browser("find", "role", "button", "click", "--name", "Upload file");
    await browser("wait", "--text", "File uploaded.");
    await screenshot("files");
    await browser("find", "role", "button", "click", "--name", "View batches");
    await ready("Batches");
    await browser("wait", "--fn", "[...document.querySelectorAll('button')].some(button => button.textContent === 'Start batch' && !button.disabled)");
    await browser("find", "role", "button", "click", "--name", "Start batch");
    await browser("wait", "--text", "Batch submitted.");
    await browser("open", origin + "/app/keys");
    await ready("API keys");
    await browser("open", origin + "/app/batches");
    await ready("Batches");
    await browser("wait", "--text", "Download results");
    await screenshot("batches");
    const outputPath = resolve(artifact, "batch-results.jsonl");
    await browser("download", 'tbody tr:first-of-type button', outputPath);
    const results = (await readFile(outputPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
    assert.deepEqual(results.map((result) => result.custom_id), ["support", "decision", "bad"]);
    assert.deepEqual(results.map((result) => result.status), [200, 200, 400]);
    await browser("find", "role", "button", "click", "--name", "Manage files");
    await ready("Files");
    await browser("find", "role", "button", "click", "--name", "Delete", "--exact");
    await browser("find", "role", "button", "click", "--name", "Delete file");
    await browser("wait", "--text", "No files uploaded.");
    await browser("wait", "--fn", "!document.querySelector('[role=alertdialog]')");
    const slowFile = resolve(artifact, "cancel-example.jsonl");
    await writeFile(slowFile, [0, 1, 2, 3].map((index) => JSON.stringify({
      custom_id: `slow-${index}`, method: "POST", url: "/v1/classify",
      body: { input: "fixture slow request", labels: ["bug", "praise"] },
    })).join("\n") + "\n");
    await browser("upload", 'input[type="file"]', slowFile);
    await browser("find", "role", "button", "click", "--name", "Upload file");
    await browser("wait", "--text", "File uploaded.");
    await browser("find", "role", "button", "click", "--name", "View batches");
    await ready("Batches");
    await browser("wait", "--fn", "[...document.querySelectorAll('button')].some(button => button.textContent === 'Start batch' && !button.disabled)");
    await browser("find", "role", "button", "click", "--name", "Start batch");
    await browser("wait", "--text", "Cancel batch");
    await browser("find", "role", "button", "click", "--name", "Cancel batch", "--exact");
    await browser("click", '[role="alertdialog"] button:last-of-type');
    await browser("wait", "--fn", "document.querySelector('tbody tr:first-of-type')?.textContent.includes('canceled')");
    const canceled = await browser("get", "text", "tbody tr:first-of-type");
    assert.match(canceled, /[01] \/ 4/);
    await screenshot("batch-canceled");
    await browser("find", "role", "button", "click", "--name", "Manage files");
    await ready("Files");
    await browser("set", "viewport", "390", "844");
    await screenshot("files-mobile");
    metrics.push({ feature: "JSONL upload, mixed batch in a Durable Object alarm, download, delete and cancellation", statuses: results.map((result) => result.status) });
  }
  await writeFile(resolve(artifact, "performance.json"), JSON.stringify({ fixture: { databaseMs: 35, workosMs: 65, analyticsMs: 110 }, metrics }, null, 2));
  console.log(JSON.stringify(metrics));
} finally {
  await browser("close").catch(() => {});
  await mf.dispose();
  await pg.close();
}
