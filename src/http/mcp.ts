import { handleMcp, productServer } from "../mcp";
import { accountClassification } from "./classification";
import type { Env } from "../index";
import { requireApiAccount } from "../server/account-access";
import { AppError, type AppEnv } from "../server/db";

/** MCP and REST share the same account authorization and metering boundary. */
export async function accountMcp(
  request: Request,
  env: AppEnv & Partial<Env>,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  if (
    !["/mcp", "/.well-known/mcp"].includes(path) ||
    !/^Bearer\s+classifier_agent_/i.test(
      request.headers.get("authorization") || "",
    )
  )
    return null;
  await requireApiAccount(request, env);
  const { accountMarket } = await import("./market");
  const marketFn = async (body: Record<string, unknown>, original: Request) => {
    try {
      const response = await accountMarket(
        new Request(new URL("/v1/market/compare", request.url), {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: original.headers.get("authorization") || "",
            "cf-connecting-ip": request.headers.get("cf-connecting-ip") || "",
          },
          body: JSON.stringify(body),
        }),
        env,
        ctx ?? ({ waitUntil() {} } as unknown as ExecutionContext),
      );
      if (!response) return { status: 401, body: { error: "Missing credential." } };
      return { status: response.status, body: (await response.json()) as Record<string, unknown> };
    } catch (error) {
      return {
        status: error instanceof AppError ? error.status : 500,
        body: { error: error instanceof AppError ? error.message : "Unable to complete this request." },
      };
    }
  };
  return handleMcp(
    request,
    productServer(async (body, original) => {
      try {
        const response = await accountClassification(
          new Request(new URL("/v1/classify", request.url), {
            method: "POST",
            headers: {
              "content-type": "application/json",
              ...(original.headers.has("x-classifier-share-data") ? { "x-classifier-share-data": original.headers.get("x-classifier-share-data")! } : {}),
              authorization: original.headers.get("authorization") || "",
              "cf-connecting-ip": request.headers.get("cf-connecting-ip") || "",
              ...(original.headers.get("idempotency-key") ? { "idempotency-key": original.headers.get("idempotency-key")! } : {}),
            },
            body: JSON.stringify(body),
          }),
          env,
          "MCP",
          ctx,
        );
        if (!response)
          return { status: 401, body: { error: "Missing credential." } };
        return {
          status: response.status,
          body: { ...await response.json() as Record<string, unknown>, ...(response.headers.has("x-classifier-data-sharing") ? { data_sharing: response.headers.get("x-classifier-data-sharing") } : {}) },
        };
      } catch (error) {
        return {
          status: error instanceof AppError ? error.status : 500,
          body: {
            error:
              error instanceof AppError
                ? error.message
                : "Classification failed.",
          },
        };
      }
    }, marketFn),
  );
}
