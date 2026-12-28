import {
  createStartHandler,
  defaultStreamHandler,
} from "@tanstack/react-start/server";
import worker, { type Env } from "./index";
import { AppError, type AppEnv } from "./server/db";
import { withModels } from "./http/models";
import { accountApi } from "./http/account-api";
import { isAppRequest } from "./http/dispatch";
import { appEnvironment } from "./server/environment";
import { autumnWebhook } from "./http/autumn-webhook";
import { syncAutumnAccounts } from "./server/billing-sync";
import { sweepAutoTopUps } from "./server/auto-top-up";
import { syncComplimentaryProAccounts } from "./server/complimentary-pro";
import {
  mayRenderPublicHtml,
  publicNavigationAuth,
} from "./server/public-navigation-auth";
export { RateLimiter, QuotaCoordinator, FreeBudget } from "./index";
export { LongContextJob } from "./long-context-job";
export { DashboardBatches } from "./server/dashboard-batches";

const start = createStartHandler(defaultStreamHandler);
export default {
  async fetch(
    request: Request,
    bindings: Env & Partial<AppEnv>,
    ctx: ExecutionContext,
  ) {
    const env = appEnvironment(bindings);
    try {
      const path = new URL(request.url).pathname;
      if (path === "/webhooks/autumn") return await autumnWebhook(request, env);
      const account = await accountApi(request, env, ctx);
      if (account) return account;
      if (isAppRequest(request)) {
        const response = await start(request);
        response.headers.set("Cache-Control", "no-store");
        return response;
      }
    } catch (error) {
      return Response.json(
        {
          error:
            error instanceof AppError
              ? error.message
              : "Unable to complete this request.",
        },
        {
          status: error instanceof AppError ? error.status : 500,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }
    const auth = mayRenderPublicHtml(request)
      ? await publicNavigationAuth(request, env)
      : { signedIn: false, setCookies: [] };
    const response = await withModels(request, routed => worker.fetch(routed, env, ctx, {
      viewer: { signedIn: auth.signedIn },
    }), false, env.SPENDING_ENABLED === "true");
    if (!auth.signedIn && auth.setCookies.length === 0) return response;

    const headers = new Headers(response.headers);
    if (
      auth.signedIn &&
      response.headers.get("Content-Type")?.startsWith("text/html")
    ) {
      headers.set("Cache-Control", "private, no-store");
    }
    for (const cookie of auth.setCookies) headers.append("Set-Cookie", cookie);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
  async scheduled(
    controller: ScheduledController,
    bindings: Env & Partial<AppEnv>,
    ctx: ExecutionContext,
  ) {
    const env = appEnvironment(bindings);
    if (env.APP_ACCOUNTS_ENABLED === "true") {
      ctx.waitUntil(syncAutumnAccounts(env));
      ctx.waitUntil(syncComplimentaryProAccounts(env));
      ctx.waitUntil(sweepAutoTopUps(env));
    }
    return worker.scheduled(controller, env, ctx);
  },
};
