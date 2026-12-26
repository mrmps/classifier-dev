// Private Cloud Run service. Scheduler sends one authenticated POST per minute.
// Cloud Tasks runs the midpoint health check without holding an instance open.
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import { check, names } from "../uptime.mjs";

const { QUEUE, SERVICE_URL, INVOKER } = process.env;
const { key, reasoning, pulse, ...beats } = JSON.parse(process.env.MONITOR_CONFIG);
process.env.CLASSIFIER_MONITOR_KEY = key;
if (reasoning) process.env.CLASSIFIER_SMART_MONITOR_KEY = reasoning;
beats.health = pulse;
const interval = { fast: 1, smart: 5, billing: 5, dashboard: 5, long: 15, image: 2, audio: 2, video: 2, health: 1 };

async function request(url, init) {
  const r = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw Error("upstream " + r.status);
  return r;
}

async function midpoint() {
  const token = await request("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
    { headers: { "Metadata-Flavor": "Google" } }).then(r => r.json());
  await request("https://cloudtasks.googleapis.com/v2/" + QUEUE + "/tasks", {
    method: "POST",
    headers: { authorization: "Bearer " + token.access_token, "content-type": "application/json" },
    body: JSON.stringify({ task: {
      scheduleTime: new Date(Date.now() + 30000).toISOString(),
      httpRequest: { httpMethod: "POST", url: SERVICE_URL + "/health",
        oidcToken: { serviceAccountEmail: INVOKER, audience: SERVICE_URL } },
    } }),
  });
}

async function run(name) {
  let result = await check(name);
  if (!result.ok) {
    console.log(JSON.stringify({ ...result, retrying: true }));
    await wait(8000);
    result = await check(name);
  }
  console.log(JSON.stringify(result));
  const [delivery, publication] = await Promise.allSettled([
    heartbeat(result),
    request("https://classifier.dev/internal/uptime", {
      method: "POST",
      headers: { authorization: "Bearer " + key, "content-type": "application/json" },
      body: JSON.stringify({ name, ok: result.ok, ms: result.ms, at: new Date().toISOString() }),
    }),
  ]);
  if (publication.status === "rejected") console.error(JSON.stringify({ publicationFailed: name }));
  if (delivery.status === "rejected") throw delivery.reason;
  return result;
}

async function heartbeat(result) {
  const url = new URL(beats[result.name]);
  if (url.protocol !== "https:" || !["uptime.betterstack.com", "incidents.betterstack.com"].includes(url.hostname))
    throw Error("Bad heartbeat host");
  if (!result.ok) url.pathname += "/fail";
  await request(url, { method: "POST", body: JSON.stringify(result) });
}

createServer(async (req, res) => {
  if (req.method !== "POST" || !["/tick", "/health", "/verify"].includes(req.url))
    return res.writeHead(404).end();
  const minute = new Date(req.headers["x-cloudscheduler-scheduletime"] || Date.now()).getUTCMinutes();
  const due = req.url === "/health" ? ["health"] : names.filter(n => req.url === "/verify" || minute % interval[n] === 0);
  const tasks = due.map(run);
  if (req.url === "/tick") tasks.push(midpoint());
  const results = await Promise.allSettled(tasks);
  const failed = results.flatMap((r, i) => r.status === "rejected" ? [due[i] || "midpoint"] : []);
  if (failed.length) console.error(JSON.stringify({ deliveryFailed: failed }));
  res.writeHead(failed.length ? 502 : 200, { "content-type": "application/json" })
    .end(JSON.stringify({ failed, checks: results.flatMap(r => r.value || []) }));
}).listen(Number(process.env.PORT));
