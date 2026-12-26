import type { Env } from "./index";

export async function sql(env: Env, query: string, signal?: AbortSignal) {
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/analytics_engine/sql`,
    {
      method: "POST",
      signal,
      headers: { authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, "content-type": "text/plain" },
      body: query,
    },
  );
  if (!res.ok) throw new Error(`AE ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = (await res.json()) as { data?: Record<string, unknown>[] };
  return j.data ?? [];
}
