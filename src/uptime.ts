import type { Env } from "./index";
import { isMonitorKey } from "./secrets";
import { hashToken } from "./server/db";

// Cloud Run schedule plus two minutes for retries and KV propagation.
const minutes: Record<string, number> = {
  health: 1,
  fast: 1,
  smart: 5,
  billing: 5,
  dashboard: 5,
  long: 15,
  image: 2,
  audio: 2,
  video: 2,
};
const key = (name: string) => "uptime:" + name;
const ttl = (name: string) => (minutes[name] + 2) * 60;
type Check = { ok: boolean; ms: number; at: string };

function parse(value: unknown, now: number, maxAge: number): Check | null {
  if (!value || typeof value !== "object") return null;
  const { ok, ms, at } = value as Check;
  if (
    typeof ok !== "boolean" ||
    !Number.isSafeInteger(ms) ||
    ms < 0 ||
    ms > 120_000 ||
    typeof at !== "string"
  )
    return null;
  const timestamp = Date.parse(at);
  if (
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString() !== at ||
    timestamp > now + 10_000 ||
    now - timestamp > maxAge * 1000
  )
    return null;
  return { ok, ms, at };
}

export async function receiveCheck(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (
    !token ||
    !(await isMonitorKey(await hashToken(token), env.MONITOR_KEY_SHA256))
  )
    return new Response(null, { status: 403 });
  const body = await req.json<Record<string, unknown>>().catch(() => null);
  const name = body?.name;
  const check = parse(body, Date.now(), 120);
  if (
    !body ||
    typeof name !== "string" ||
    !Object.hasOwn(minutes, name) ||
    !check ||
    Object.keys(body).length !== 4
  )
    return new Response(null, { status: 400 });
  try {
    await env.STATS.put(key(name), JSON.stringify(check), {
      expirationTtl: ttl(name),
    });
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}

export async function readChecks(
  env: Env,
  generated: Date,
): Promise<Record<string, Check>> {
  const checks: Record<string, Check> = {};
  const names = Object.keys(minutes);
  try {
    const values = await env.STATS.get(names.map(key), "json");
    for (const name of names) {
      const check = parse(
        values.get(key(name)),
        generated.getTime(),
        ttl(name),
      );
      if (check) checks[name] = check;
    }
  } catch {
    // Request analytics must still work if KV is unavailable.
  }
  return checks;
}
