import legacy, { type Env } from "../index";
import { AppError, type AppEnv } from "../server/db";
import { requireApiAccount } from "../server/account-access";
import { accountReadRoutes } from "./account";
import { accountClassification } from "./classification";
import { accountMarket } from "./market";
import { accountMcp } from "./mcp";

/** Account responses, including failures, must remain readable by browser API clients. */
export async function accountApi(request: Request, env: AppEnv & Env, ctx: ExecutionContext): Promise<Response | null> {
  // Preflights carry no key and must not enter account authentication or GET-only routes.
  if (request.method === "OPTIONS") {
    const path = new URL(request.url).pathname;
    return path === "/v1/traces" || path.startsWith("/v1/account/") || path.startsWith("/v1/long-context/jobs/")
      ? legacy.fetch(request, env, ctx) : null;
  }
  let response: Response | null;
  try {
    response = await traceRequest(request, env)
      ?? await accountReadRoutes(request, env)
      ?? await accountMcp(request, env, ctx)
      ?? await accountMarket(request, env, ctx)
      ?? await accountClassification(request, env, "API", ctx);
  } catch (error) {
    response = Response.json({ error: error instanceof AppError ? error.message : "Unable to complete this request." }, {
      status: error instanceof AppError ? error.status : 500,
      headers: { "cache-control": "no-store" },
    });
  }
  if (!response) return null;
  const headers = new Headers(response.headers);
  if (env.WORKER_REVISION) headers.set("x-classifier-revision", env.WORKER_REVISION);
  headers.set("access-control-allow-origin", "*");
  const exposed = headers.get("access-control-expose-headers");
  headers.set("access-control-expose-headers", [exposed, "Location", "Retry-After", "x-request-id", "x-billing-status", "x-billed-input-tokens", "x-smart-escalations", "x-usage-cost-usd"].filter(Boolean).join(", "));
  return new Response(response.body, { status: response.status, headers });
}

// Stream the body without cloning or buffering it in the Worker. The private
// container calls the existing, metered System One API for each decision.
async function traceRequest(request: Request, env: AppEnv & Env) {
  if (new URL(request.url).pathname !== "/v1/traces") return null;
  if (request.method !== "POST") throw new AppError(405, "Use POST to classify a trace.");
  await requireApiAccount(request, env);
  if (!env.CLASSIFIER_LONG_BACKEND || !env.CLASSIFIER_LONG_KEY || env.SPENDING_ENABLED !== "true")
    throw new AppError(503, "Trace classification is unavailable.");
  if (Number(request.headers.get("content-length")) > 100_000_000)
    throw new AppError(413, "Trace exceeds 100 MB.");
  const result = await env.CLASSIFIER_LONG_BACKEND.fetch(new Request("https://inference/v1/traces", {
    method: "POST", body: request.body, redirect: "manual", signal: request.signal,
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + env.CLASSIFIER_LONG_KEY,
      "x-trace-workspace": request.headers.get("authorization")!.replace(/^Bearer\s+/i, "Bearer "),
    },
  }));
  if (result.status >= 300 && result.status < 400) throw new AppError(502, "Unexpected trace service redirect.");
  const headers = new Headers({ "content-type": "application/json", "cache-control": "private, no-store" });
  return new Response(result.body, { status: result.status, headers });
}
