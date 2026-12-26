import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

const { CLASSIFIER_MONITOR_KEY, CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, RELEASE, RUNNER_TEMP } = process.env;
const baseline = `${RUNNER_TEMP}/classifier-before.json`;
if (!CLASSIFIER_MONITOR_KEY || !RELEASE) throw Error("Missing monitor key or release metadata");

async function cloudflare(path, body) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/workers/scripts/classifier-dev/${path}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`, "content-type": "application/json" },
    body: body && JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  const data = await response.json();
  if (!response.ok || !data.success) throw Error(`Cloudflare ${path} failed (${response.status}). Check the deployment manually.`);
  return data.result;
}

function probe(stage) {
  const result = spawnSync(process.execPath, ["scripts/uptime.mjs", "all"], {
    encoding: "utf8", timeout: 180_000, env: { PATH: process.env.PATH, CLASSIFIER_MONITOR_KEY },
  });
  if (![0, 1].includes(result.status)) throw Error("Production monitor failed to run");
  const { checks } = JSON.parse(result.stdout);
  if (!Array.isArray(checks) || !checks.length || checks.some(c => !c.name || typeof c.ok !== "boolean") ||
      new Set(checks.map(c => c.name)).size !== checks.length || checks.every(c => c.ok) !== (result.status === 0))
    throw Error("Invalid production monitor report");
  console.log(stage, JSON.stringify(checks));
  writeFileSync(`${RUNNER_TEMP}/classifier-${stage}.json`, JSON.stringify({ checks }));
  return checks;
}

function version(deployment) {
  if (deployment?.versions.length !== 1 || deployment.versions[0].percentage !== 100)
    throw Error("Expected a single active Worker version. Check production manually.");
  return deployment.versions[0].version_id;
}

async function verify() {
  const { deployment, checks } = JSON.parse(readFileSync(baseline, "utf8"));
  await delay(8_000);
  const after = probe("after");
  const passed = results => results.length === checks.length && checks.every(c => results.some(r => r.name === c.name && r.ok));
  if (passed(after)) return;

  await delay(20_000);
  const retry = probe("retry");
  if (passed(retry)) return;
  const regressions = retry.filter(r =>
    !r.ok && (r.status === 500 || r.status === 503 || (r.status === 200 && ["label", "schema", "billing"].includes(r.code))) &&
    checks.some(c => c.name === r.name && c.ok) &&
    after.some(c => c.name === r.name && !c.ok && c.status === r.status && c.code === r.code)
  ).map(r => r.name);
  if (!regressions.length) throw Error("Live checks failed without a repeatable deployment regression. Review manually.");
  console.error(`::error::Repeated production regression in ${regressions.join(", ")} on ${RELEASE}`);

  const [current, previous] = (await cloudflare("deployments")).deployments;
  const oldId = version(previous);
  const newId = version(current);
  if (previous.id !== deployment || oldId === newId) throw Error("Deployment history changed. Refusing rollback.");
  const [oldMessage, newMessage] = await Promise.all([oldId, newId].map(async id =>
    (await cloudflare(`versions/${id}`)).annotations?.["workers/message"]));
  if (newMessage !== RELEASE || !oldMessage?.startsWith(RELEASE.split(" ")[0] + " run:"))
    throw Error("Unknown release or changed migration/configuration. Refusing automatic rollback.");

  // Never force a rollback over rotated secrets or roll back a newer deployment.
  if ((await cloudflare("deployments")).deployments[0].id !== current.id) throw Error("A new release is live. Refusing rollback.");
  await cloudflare("deployments", {
    strategy: "percentage", versions: previous.versions,
    annotations: { "workers/message": `Restore after failed ${RELEASE}` },
  });
  await delay(10_000);
  if (version((await cloudflare("deployments")).deployments[0]) !== oldId) throw Error("Could not verify restored Worker version");
  const restored = probe("restored");
  if (!passed(restored)) throw Error("Previous version restored but live checks still failing. Investigate immediately.");
  throw Error("Regression rolled back. Live checks passed on the previous version.");
}

if (process.argv[2] === "before") {
  const [current] = (await cloudflare("deployments")).deployments;
  version(current);
  const checks = probe("baseline");
  if (checks.some(c => !c.ok)) console.warn("::warning::Some capabilities were unhealthy before deploy. See baseline.");
  writeFileSync(baseline, JSON.stringify({ deployment: current.id, checks }));
} else if (process.argv[2] === "after") await verify();
else throw Error("Expected before or after");
