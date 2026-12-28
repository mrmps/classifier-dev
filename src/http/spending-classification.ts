import { isMonitorKey } from "../secrets";
import { classifierLongEnabled, isClassifierLong, validateClassifierLong, LONG_REQUEST_BYTES } from "../classifier-long";
import { imajevEnabled, isImageRequest } from "../imajev";
import { isJevomniRequest } from "../jevomni";
import { scrapeOptions, scrapeArticle, SCRAPE_NANODOLLARS, SCRAPE_PRICE, type Article } from "../scrape";
import { classificationPricing, withResponsePricing } from "../classification-usage";
import worker, { type Env } from "../index";
import { newMeter } from "../cost";
import { AppError, hashToken, now, type AppEnv } from "../server/db";
import { isMediaRequest, usesHostedMedia } from "../media";
import { MEDIA_CONTEXT, mediaCharge, CLASSIFIER_LONG_CHARGE, classificationCharge, classificationInputTokens, longContextCharge } from "../lib/classification-pricing";
import { isLongContextRequest, longContextInputTokens, LongContextError, LONG_CONTEXT_MAX_INPUTS, LONG_CONTEXT_MAX_DECISIONS, LONG_CONTEXT_MAX_TOKENS } from "../long-context";
import { refundTokenReservation, settleTokenReservation } from "../server/token-ledger";
import { Permit } from "../spending/permit";
import { boundedRequest, boundedText } from "../spending";
import { SMART_PAYMENT_MESSAGE, SpendingError, errorResponse, fingerprint, policy } from "../spending/policy";
import { writeAccountAnalytics } from "../server/analytics/write";
import { maybeAutoTopUp } from "../server/auto-top-up";
import { CREDITS_PER_DOLLAR, rateLimitMultiplier } from "../lib/billing";
import { typeSafeDecisionCount, unsupportedSystemOneInput } from "../typesafe-compat";
import { FUNDED_BALANCE_SQL, FUNDED_WORKSPACE_SQL } from "../server/usage";
import { readTier } from "../query";

export async function spendingClassification(request: Request, env: AppEnv & Partial<Env>, source: "API" | "MCP", ctx: ExecutionContext): Promise<Response> {
  const requestStarted = Date.now();
  try {
    if (env.APP_ACCOUNTS_ENABLED !== "true") throw new AppError(503, "Account credentials are disabled.");
    const systemOne = new URL(request.url).pathname === "/v1/systemone";
    const extended = systemOne && classifierLongEnabled(env);
    let text: string, size = 0;
    if (extended) ({ text, size } = await boundedText(request, LONG_REQUEST_BYTES));
    else {
      request = await boundedRequest(request);
      text = await request.clone().text();
    }
    const requestReadAt = Date.now();
    let body: Record<string, unknown>;
    try { body = JSON.parse(text); } catch { throw new AppError(400, "Send valid JSON."); }
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new AppError(400, "Send a JSON object.");
    const classifierLong = systemOne && isClassifierLong(body);
    if (classifierLong) {
      if (!extended) throw new SpendingError(503, "classifier_long_unavailable", "Classifier Long is not enabled.");
      text = "";
      validateClassifierLong(body);
    } else if (extended) {
      if (size > 1_000_000)
        throw new SpendingError(413, "payload_too_large", "The maximum request body is 1 MB.");
      request = new Request(request.url, { method: "POST", headers: request.headers, body: text, signal: request.signal });
    }
    const tier = systemOne ? "fast" : readTier(body.tier);
    const smart = tier === "smart";
    const unsupported = systemOne ? unsupportedSystemOneInput(body, !!env.GEMINI_DECISION_API_KEY || imajevEnabled(env)) : null;
    if (unsupported) throw new SpendingError(400, unsupported.code, unsupported.error);
    const scrape = scrapeOptions(body);
    if (scrape && new URL(request.url).pathname === "/v1/systemone") throw new SpendingError(400, "invalid_request", "Use /v1/classify for URL classification.");
    if (scrape && !env.CONTEXT_API_KEY) throw new SpendingError(503, "scrape_unavailable", "URL scraping is temporarily unavailable.");
    let longContext = new URL(request.url).pathname !== "/v1/systemone" && isLongContextRequest(body);
    if (longContext) {
      if (["inputs", "items", "input"].filter(key => Object.hasOwn(body, key)).length > 1)
        throw new SpendingError(400, "invalid_request", "Use only one of inputs, items or input for long context.");
      if (Object.hasOwn(body, "items") && !Object.hasOwn(body, "dimensions"))
        throw new SpendingError(400, "invalid_request", "items requires dimensions; use input or inputs for label classification.");
    }
    const inputs = body.inputs ?? body.items ?? body.input;
    const items = classifierLong ? Object.keys(body.questions as object).length : systemOne ? typeSafeDecisionCount(text) : Array.isArray(inputs) ? inputs.length : 1;
    if (items < 1 || items > 10000) throw new AppError(400, "Invalid item count.");
    const limits = policy(env);
    const id = crypto.randomUUID();
    const idem = request.headers.get("idempotency-key");
    if (idem && idem.length > 200) throw new AppError(400, "Idempotency keys may contain at most 200 characters.");
    const keyHash = await hashToken(request.headers.get("authorization")!.replace(/^Bearer\s+/i, ""));
    const maxCredits = Math.ceil(limits.paidRequest / 10000);
    const decisions = items * (body.dimensions && typeof body.dimensions === "object" ? Math.max(1, Object.keys(body.dimensions).length) : 1);
    let contextTokens: number | undefined;
    if (longContext) {
      const documents = typeof inputs === "string" ? [inputs] : inputs;
      if (!Array.isArray(documents) || !documents.length || documents.some(input => typeof input !== "string" || !input.trim()))
        throw new SpendingError(400, "long_context_input", "Long context requires nonempty text inputs.");
      if (documents.length > LONG_CONTEXT_MAX_INPUTS)
        throw new SpendingError(400, "too_many_inputs", `Long context supports at most ${LONG_CONTEXT_MAX_INPUTS} inputs per request.`);
      if (decisions > LONG_CONTEXT_MAX_DECISIONS)
        throw new SpendingError(400, "too_many_decisions", `Long context supports at most ${LONG_CONTEXT_MAX_DECISIONS} decisions per request.`);
      if (smart) throw new SpendingError(400, "bad_tier", "Long context supports the fast tier only.");
      let count: number;
      try { count = longContextInputTokens(documents); }
      catch (error) {
        if (error instanceof LongContextError) throw new SpendingError(error.status, error.code, error.message);
        throw error;
      }
      if (count > LONG_CONTEXT_MAX_TOKENS)
        throw new SpendingError(400, "long_context_too_large", `Long context supports at most ${LONG_CONTEXT_MAX_TOKENS.toLocaleString("en-US")} original context tokens per request.`);
      contextTokens = count;
    }
    const media = systemOne && usesHostedMedia(body, env);
    const paidMedia = systemOne && isMediaRequest(body);
    const requiresFunding = smart || longContext || classifierLong || !!scrape || paidMedia;
    const trial = !systemOne && (body.model === "laya" || body.model === "kev" || body.model === "chunklaya");
    const quotedCharge = media ? mediaCharge(MEDIA_CONTEXT) : classifierLong ? CLASSIFIER_LONG_CHARGE
      : contextTokens !== undefined ? longContextCharge(contextTokens)
      : classificationCharge(trial ? 0 : 65536 * decisions, smart ? decisions : 0);
    const classificationBound = scrape && longContextCharge(LONG_CONTEXT_MAX_TOKENS).nanodollars > quotedCharge.nanodollars
      ? longContextCharge(LONG_CONTEXT_MAX_TOKENS).nanodollars : quotedCharge.nanodollars;
    const quote = Number((classificationBound + BigInt(scrape ? SCRAPE_NANODOLLARS : 0) + 9999n) / 10000n);
    if ((scrape && classificationBound + BigInt(SCRAPE_NANODOLLARS) > BigInt(limits.paidRequest)) || quote > maxCredits) throw new SpendingError(402, "request_spending_limit", "This request exceeds the workspace request allowance. Split the batch.");
    const idempotencyHash = idem ? await fingerprint(env, `account-idempotency:${idem}`) : null;
    const reserveStarted = Date.now();
    const result = await env.APP_DB.prepare(`WITH owner AS (
      SELECT a.id,a.balance,a.paid_balance,a.billing_plan,${FUNDED_WORKSPACE_SQL} AS funded,k.id AS agent_id,
        COALESCE(a.id=?::text,FALSE) AS sponsored,
        CASE WHEN ?::boolean THEN ${FUNDED_BALANCE_SQL} ELSE balance END AS available
      FROM app_accounts a JOIN app_agents k ON k.account_id=a.id
      WHERE k.token_hash=? AND k.status IN ('pending','connected') AND NOT a.billing_hold FOR UPDATE OF a
    ), admission AS (
      SELECT *, CASE WHEN sponsored AND (balance<=0 OR balance-paid_balance<?::bigint)
        THEN GREATEST(?::bigint,?::bigint-(balance-paid_balance),1-balance) ELSE 0 END AS internal_credits
      FROM owner
    ), held AS (
      INSERT INTO app_usage(id,account_id,agent_id,items,credits,status,created_at,paid_credits,usage_type,metering_mode,idempotency_key,classifications)
      SELECT ?,id,agent_id,?,?::bigint,'pending',?,
        GREATEST(0,?::bigint-(available+internal_credits-paid_balance)),?,'tokens',?,?
      FROM admission WHERE sponsored OR (balance>0 AND ((funded AND NOT ?::boolean) OR available>=?) AND (NOT ?::boolean OR funded))
      ON CONFLICT DO NOTHING RETURNING *
    ), credited AS (
      INSERT INTO app_transactions(id,account_id,idempotency_key,kind,amount_cents,credits,created_at)
      SELECT h.id,h.account_id,'classification-grant:'||h.id,'internal_credit',0,o.internal_credits,h.created_at
      FROM held h JOIN admission o ON o.id=h.account_id WHERE o.internal_credits>0
    ), debited AS (
      UPDATE app_accounts a SET balance=a.balance+o.internal_credits-h.credits,paid_balance=a.paid_balance-h.paid_credits
      FROM held h JOIN admission o ON o.id=h.account_id WHERE a.id=h.account_id RETURNING a.id
    ), agent AS (
      UPDATE app_agents a SET used=a.used+h.credits FROM held h,debited d WHERE a.id=h.agent_id AND d.id=h.account_id RETURNING a.id
    ) SELECT h.account_id,h.agent_id,h.credits,(o.funded OR o.sponsored) AS funded,o.billing_plan
      FROM held h JOIN admission o ON o.id=h.account_id JOIN agent k ON k.id=h.agent_id`)
      .bind(tier === "fast" && !requiresFunding ? env.SPONSORED_CLASSIFICATION_WORKSPACE_ID || null : null, requiresFunding, keyHash, quote, CREDITS_PER_DOLLAR, quote,
        id, items, quote, now(), quote, `${source} · ${scrape ? "URL classification" : "Classification"}`, idempotencyHash, decisions,
        classifierLong || !!scrape, quote, requiresFunding)
      .first<{ account_id: string; agent_id: string; credits: number; funded: boolean; billing_plan: string }>();
    if (!result) {
      const reason = await env.APP_DB.prepare(`SELECT k.status,a.billing_hold,
        ${FUNDED_WORKSPACE_SQL} AS funded,
        (SELECT id FROM app_usage WHERE account_id=a.id AND idempotency_key=?) AS request_id
        FROM app_agents k JOIN app_accounts a ON a.id=k.account_id WHERE k.token_hash=?`)
        .bind(idempotencyHash, keyHash).first<{ status: string; billing_hold: boolean; funded: boolean; request_id: string | null }>();
      if (!reason) throw new SpendingError(401, "invalid_api_key", "This workspace API key is not valid.");
      if (!["pending", "connected"].includes(reason.status)) throw new SpendingError(403, "inactive_api_key", "This workspace API key is paused or revoked.");
      if (reason.request_id) throw new SpendingError(409, "duplicate_request", "This workspace already admitted the idempotency key.", { requestId: reason.request_id });
      if (paidMedia && !reason.funded) throw new SpendingError(402, "media_payment_required", "Media classification requires paid credits or an active paid subscription.");
      if (smart && !reason.funded) throw new SpendingError(403, "smart_requires_paid", SMART_PAYMENT_MESSAGE);
      if (scrape && !reason.funded) throw new SpendingError(402, "scrape_payment_required", "URL scraping requires paid credits or an active paid subscription.");
      if ((longContext || classifierLong) && !reason.funded) throw new SpendingError(402, "long_context_payment_required", "Long context requires a funded workspace: add paid credits or use an active paid subscription. Signup credit alone does not qualify.");
      throw new SpendingError(402, "insufficient_balance", reason.billing_hold ? "Workspace billing is awaiting review; funds remain held." : "The workspace cannot fund a new request. Add funds to clear any debt or cover the free-credit reservation, or wait for in-flight reservations to settle.", { reservationUsd: quote / 100000 });
    }
    const meter = newMeter();
    meter.synthetic = await isMonitorKey(keyHash, env.MONITOR_KEY_SHA256);
    const permit = result.funded ? new Permit(limits.paidRequest - (scrape ? SCRAPE_NANODOLLARS : 0), Date.now() + 90000) : undefined;
    if (permit) { meter.permit = permit; meter.beforeCall = async () => {}; }
    const started = Date.now();
    const admissionMs = started - requestStarted;
    let response: Response;
    let article: Article | undefined;
    let scrapeCharged = false;
    try {
      if (scrape) {
        article = await scrapeArticle(scrape, env.CONTEXT_API_KEY!, request.signal, charged => { scrapeCharged = charged; });
        const { url: _url, include: _include, ...classification } = body;
        body = { ...classification, input: article.markdown };
        longContext = isLongContextRequest(body);
        if (longContext) {
          contextTokens = longContextInputTokens([article.markdown]);
          if (contextTokens > LONG_CONTEXT_MAX_TOKENS) throw new SpendingError(413, "scrape_too_large", "The article exceeds 250,000 tokens; use the whole-document API for larger documents.");
        }
        request = new Request(request.url, { method: "POST", headers: request.headers, body: JSON.stringify(body), signal: request.signal });
      }
      response = await worker.fetch(request, env as Env, ctx, { meter, ...(classifierLong ? { longBody: body, spending: true } : {}), account: { id: result.account_id, multiplier: rateLimitMultiplier(result.billing_plan, result.funded, keyHash, env.API_KEY_RATE_LIMIT_MULTIPLIERS) }, funded: result.funded });
      if (permit?.error && !(response.ok && permit.error.code === "request_spending_limit")) response = errorResponse(permit.error);
    } catch (error) {
      response = error instanceof SpendingError ? errorResponse(error) : Response.json({ error: "Classification failed." }, { status: 502 });
    }
    const payload = response.ok ? await response.clone().json().catch(() => null) as { usage?: { escalated?: unknown } } | null : null;
    const escalations = !response.ok || longContext || new URL(request.url).pathname === "/v1/systemone" ? 0 : payload?.usage?.escalated;
    const inputTokens = contextTokens ?? (trial ? 0 : classificationInputTokens(meter.tokens));
    const inferenceCharge = response.ok && inputTokens !== null && typeof escalations === "number" && Number.isSafeInteger(escalations) && escalations >= 0 && escalations <= decisions
      ? media ? mediaCharge(inputTokens, meter.tokens[0]?.model) : classifierLong ? CLASSIFIER_LONG_CHARGE
        : contextTokens !== undefined ? longContextCharge(contextTokens) : classificationCharge(inputTokens, escalations)
      : null;
    const charge = scrape
      ? (response.ok && inferenceCharge === null ? null : { version: "2026-09-24-url-v1", nanodollars: (inferenceCharge?.nanodollars ?? 0n) + BigInt(scrapeCharged ? SCRAPE_NANODOLLARS : 0) })
      : inferenceCharge;
    const settle = async () => {
      const actual = meter.permit;
      actual?.close();
      await actual?.drain();
      const tokens = actual?.tokens ?? [];
      const upstreamInputTokens = tokens.length && tokens.every(t => t.inputTokens !== null)
        ? tokens.reduce((sum, t) => sum + t.inputTokens!, 0) : null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          if (!scrapeCharged && (!response.ok || (!longContext && (!actual || (actual.used === 0 && !actual.tokens.some(row => row.provider === "runpod")))))) await refundTokenReservation(env.APP_DB, id);
          else await settleTokenReservation(env.APP_DB, id, charge, {
            inputTokens: longContext ? upstreamInputTokens : inputTokens,
            outputTokens: tokens.length && tokens.every(t => t.outputTokens !== null) ? tokens.reduce((sum, t) => sum + t.outputTokens!, 0) : null,
          });
          if (charge !== null) await env.APP_DB.prepare("UPDATE app_usage SET escalations=? WHERE id=? AND status='completed'").bind(escalations, id).run();
          writeAccountAnalytics(env, { accountId: result.account_id, keyId: result.agent_id, requestId: id, source,
            tier: tier ?? "fast", status: response.ok ? "success" : "error", httpStatus: response.status, items,
            inputTokens: longContext ? upstreamInputTokens : inputTokens, longContext: meter.longContext,
            outputTokens: tokens.every(t => t.outputTokens !== null) ? tokens.reduce((sum, t) => sum + t.outputTokens!, 0) : null,
            cachedInputTokens: null, model: tokens.map(t => t.model).join(","), providerCostUsd: actual?.unknown || scrapeCharged || tokens.some(t => t.provider === "runpod") ? null : (actual?.used ?? 0) / 1e9,
            retailCostUsd: charge ? Number(charge.nanodollars) / 1e9 : response.ok ? null : 0, latencyMs: Date.now() - started, escalations: typeof escalations === "number" ? escalations : 0 });
          // The settled charge may have taken the balance below the owner's
          // auto top-up threshold; the claim statement enforces every limit.
          if (response.ok) { try { await maybeAutoTopUp(env, result.account_id); } catch { /* the sweep retries */ } }
          return;
        } catch { /* Durable pending funds remain unavailable until reconciliation. */ }
      }
    };
    ctx.waitUntil(settle());
    const headers = new Headers(response.headers);
    if (systemOne && (classifierLong || media || isImageRequest(body) || isJevomniRequest(body))) headers.append("server-timing", `request_read;dur=${requestReadAt - requestStarted}, account_prepare;dur=${reserveStarted - requestReadAt}, account_reserve;dur=${started - reserveStarted}, account_admit;dur=${admissionMs}, api;dur=${Date.now() - requestStarted}`);
    if (charge) {
      headers.set("x-billed-input-tokens", classifierLong ? "0" : String(inputTokens));
      headers.set("x-smart-escalations", String(escalations));
      headers.set("x-usage-cost-usd", (Number(charge.nanodollars) / 1e9).toFixed(9));
    }
    headers.set("x-request-id", id); headers.set("x-billing-status", "pending"); headers.set("cache-control", "no-store");
    const resultResponse = new Response(response.body, { status: response.status, headers });
    if (scrape) {
      const payload = await resultResponse.json() as Record<string, unknown>;
      const pricing = classificationPricing(meter, typeof escalations === "number" ? escalations : 0, contextTokens);
      headers.delete("content-length");
      return Response.json({ ...payload,
        ...(article ? { article: { url: article.url, title: article.title,
          ...(scrape.include.includes("markdown") ? { markdown: article.markdown } : {}),
          ...(scrape.include.includes("html") ? { html: article.html } : {}) } } : {}),
        pricing: { ...pricing, rate_version: "2026-09-24-url-v1", scrape_requests: scrapeCharged ? 1 : 0,
          usd_per_scrape: SCRAPE_PRICE, scrape_usd: scrapeCharged ? SCRAPE_PRICE : 0,
          classification_usd: response.ok ? inferenceCharge ? Number(inferenceCharge.nanodollars) / 1e9 : null : 0,
          estimated_usd: charge ? Number(charge.nanodollars) / 1e9 : null,
          total_usd: charge ? Number(charge.nanodollars) / 1e9 : null, billing_status: "pending" },
      }, { status: response.status, headers });
    }
    return response.ok && new URL(request.url).pathname !== "/v1/systemone"
      ? withResponsePricing(resultResponse, {
          ...classificationPricing(meter, typeof escalations === "number" ? escalations : 0, contextTokens),
          total_usd: charge ? Number(charge.nanodollars) / 1e9 : null,
          billing_status: "pending",
        })
      : resultResponse;
  } catch (error) {
    if (error instanceof SpendingError) return errorResponse(error);
    throw error;
  }
}
