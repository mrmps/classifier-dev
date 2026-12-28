import type { Env } from "./index";
import { sql } from "./analytics-query";

export const capabilities = {
  fast: "Fast classification",
  smart: "Smart classification",
  systemone: "System One text",
  long: "Classifier Long",
  image: "Image",
  audio: "Audio",
  video: "Video",
  pdf: "PDF",
} as const;

export type Capability = keyof typeof capabilities;

export const providerLimits = [
  "chunklaya_busy", "typesafe_429", "imajev_429", "jevomni_429",
  "gemini_media_429", "media_429", "media_unavailable", "classifier_long_unavailable",
];

export async function readCapabilities(env: Env, minutes: number) {
  if (!Number.isSafeInteger(minutes) || minutes < 1) throw new RangeError("Invalid window");
  const rows = await sql(env, `SELECT blob12 AS id,
    sum(if(blob4 = '200', _sample_interval, 0)) AS successful,
    sum(if(blob4 != '200', _sample_interval, 0)) AS failed,
    quantileWeighted(0.50)(double2, _sample_interval) AS p50_ms,
    quantileWeighted(0.95)(double2, _sample_interval) AS p95_ms,
    quantileWeighted(0.99)(double2, _sample_interval) AS p99_ms,
    sum(double5 * _sample_interval) AS escalation_failed,
    sum(double15 * _sample_interval) AS escalated,
    sum(if(double9 > 0, _sample_interval, 0)) AS fallback_count,
    sum(double16 * _sample_interval) AS provider_auth_errors,
    sum(double17 * _sample_interval) AS provider_quota_errors,
    sum(double3 * _sample_interval) AS usd
    FROM classifier_events
    WHERE timestamp > toDateTime(now()) - INTERVAL '${minutes}' MINUTE
      AND blob12 != ''
      AND (blob4 = '200' OR blob4 LIKE '5%' OR double16 > 0 OR double17 > 0
        OR (blob4 = '429' AND blob7 IN ('${providerLimits.join("','")}')))
    GROUP BY id`, AbortSignal.timeout(8000));
  return rows.map(row => {
    const id = String(row.id) as Capability;
    if (!Object.hasOwn(capabilities, id)) throw new Error("Unknown capability");
    function metric(key: string) {
      const value = row[key];
      if (value == null || !Number.isFinite(Number(value))) throw new Error("Invalid capability metric");
      return Number(value);
    }
    return {
      id, name: capabilities[id], successful: metric("successful"), failed: metric("failed"),
      p50_ms: metric("p50_ms"), p95_ms: metric("p95_ms"), p99_ms: metric("p99_ms"),
      escalation_failed: metric("escalation_failed"), escalated: metric("escalated"),
      fallback_count: metric("fallback_count"), provider_auth_errors: metric("provider_auth_errors"),
      provider_quota_errors: metric("provider_quota_errors"), usd: metric("usd"),
    };
  });
}
