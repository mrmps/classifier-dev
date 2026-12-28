import { accountClassification } from "../http/classification";
import { revealApiKey } from "./api-keys";
import { AppError, type AppEnv } from "./db";
import type { Env } from "../index";

export async function runWorkspaceInference(
  env: AppEnv & Partial<Env>,
  options: {
    workspaceId: string;
    keyId: string;
    endpoint: "classify" | "systemone";
    body: Record<string, unknown>;
    origin: string;
    signal?: AbortSignal;
    idempotencyKey?: string;
  },
  waitUntil: ExecutionContext["waitUntil"],
) {
  const { secret } = await revealApiKey(options.workspaceId, options.keyId, env);
  const headers = new Headers({ "Content-Type": "application/json", Authorization: `Bearer ${secret}` });
  if (options.idempotencyKey) headers.set("Idempotency-Key", options.idempotencyKey);
  const response = await accountClassification(new Request(new URL(`/v1/${options.endpoint}`, options.origin), {
    method: "POST", headers,
    body: JSON.stringify({ ...options.body, share_data: false }),
    signal: options.signal,
  }), env, "API", { waitUntil } as ExecutionContext);
  if (!response) throw new AppError(400, "This API key cannot run a request.");
  return response;
}
