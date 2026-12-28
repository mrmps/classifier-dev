import { LONG_REQUEST_BYTES } from "../classifier-long";
import { JEV_ACCOUNT_MODEL } from "../cost";
import { CLASSIFIERS, DEFAULT_MODEL, inlineMedia } from "../lib/models";
import { LIQUID_MODEL, MEDIA_MODEL } from "../lib/classification-pricing";
import { isLongContextRequest, LONG_CONTEXT_THRESHOLD } from "../long-context";
import { readTier } from "../query";
import { boundedText } from "../spending";
import { errorResponse, SpendingError } from "../spending/policy";

type Body = Record<string, unknown>;
const bad = (error: string) =>
  Response.json(
    { code: "bad_model", error },
    { status: 400, headers: { "access-control-allow-origin": "*" } },
  );
function validMessage(message: unknown): boolean {
  if (!message || typeof message !== "object" || Array.isArray(message)) return false;
  const { role, content, tool_calls } = message as Body;
  if (typeof role !== "string" || !role.trim()) return false;
  return (typeof content === "string" && !!content.trim()) ||
    (Array.isArray(content) && content.length > 0) ||
    (Array.isArray(tool_calls) && tool_calls.length > 0);
}

function choice(body: Body, media: boolean): Body | Response {
  const labels = body.labels;
  if (
    typeof body.input !== "string" ||
    !Array.isArray(labels) ||
    labels.length < 2 ||
    new Set(labels).size !== labels.length ||
    labels.some((label) => typeof label !== "string" || !label.trim()) ||
    (body.instructions !== undefined &&
      typeof body.instructions !== "string") ||
    Object.keys(body).some(
      (key) =>
        ![
          "input",
          "labels",
          "instructions",
          "model",
          "provider_model",
          "share_data",
          "tier",
          "multi",
        ].includes(key),
    ) ||
    body.multi
  )
    return bad(
      "Send a single input and distinct labels. For typed questions use /v1/systemone.",
    );
  return {
    ...(media ? { media: [body.input], state: "" } : { state: body.input }),
    questions: {
      label: {
        type: "choice",
        instructions: body.instructions || "Choose the most appropriate label.",
        criteria: Object.fromEntries(labels.map((label) => [label, null])),
      },
    },
    share_data: body.share_data,
  };
}

/** Resolve before authorization so paid routes use the same hold, meter and refund path as native calls. */
export async function withModels(
  request: Request,
  next: (r: Request) => Promise<Response>,
  workspace = false,
  enforceLimit = true,
): Promise<Response> {
  const url = new URL(request.url);
  const typed = url.pathname === "/v1/systemone";
  if (
    request.method !== "POST" ||
    !["/", "/v1/classify", "/v1/classify/batch", "/v1/systemone"].includes(
      url.pathname,
    )
  )
    return next(request);
  const started = Date.now();
  let text: string;
  try {
    text = enforceLimit
      ? (
          await boundedText(
            request,
            typed && workspace ? LONG_REQUEST_BYTES : 1_000_000,
          )
        ).text
      : await request.text();
  } catch (e) {
    if (e instanceof SpendingError) return errorResponse(e);
    throw e;
  }
  const forward = (payload: string) => {
    const headers = new Headers(request.headers);
    headers.delete("content-length");
    return next(
      new Request(url, {
        method: "POST",
        headers,
        body: payload,
        signal: request.signal,
        cf: request.cf,
      }),
    );
  };
  let body: Body;
  try {
    body = JSON.parse(text);
  } catch {
    return forward(text);
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return forward(text);
  const trace = Object.hasOwn(body, "trace");
  if (trace) {
    if (!typed || (body.model !== undefined && body.model !== DEFAULT_MODEL && body.model !== CLASSIFIERS[0].version) ||
        Object.keys(body).some(k => !["trace", "questions", "model", "share_data"].includes(k)))
      return bad("Use /v1/systemone with trace and questions. Omit state, provider pins and media. For attachments use /v1/traces.");
    const messages = body.trace;
    if (!Array.isArray(messages) || !messages.length || !messages.every(validMessage))
      return bad("Send trace as a nonempty array of messages with a role and content or tool_calls.");
    body.state = messages;
    delete body.trace;
  }
  const implicit =
    body.model === undefined && body.provider_model === undefined;
  const requested = body.model ?? DEFAULT_MODEL;
  const spec = CLASSIFIERS.find(
    (m) => m.id === requested || m.version === requested,
  );
  if (!spec) {
    if (
      (typeof requested === "string" && requested.startsWith("classifier-")) ||
      body.provider_model !== undefined
    )
      return bad(
        "Unknown classifier or conflicting provider pin. See /v1/models.",
      );
    return forward(text);
  }
  if (
    body.processing !== undefined &&
    body.model === undefined &&
    body.provider_model === undefined
  )
    return forward(text);
  const pin = body.provider_model;
  const tier = readTier(body.tier);
  const auto = spec.id === DEFAULT_MODEL;
  const media = typed
    ? body.images != null || body.media != null
    : inlineMedia(body.input);
  const long = typed
    ? trace || (typeof body.state === "string" && body.state.length > LONG_CONTEXT_THRESHOLD)
    : isLongContextRequest({ ...body, model: undefined });
  const resolved = auto
    ? media
      ? "classifier-omni"
      : long
        ? "classifier-long"
        : tier === "smart"
          ? "classifier-smart"
          : "classifier-fast"
    : spec.id;
  const convert = !typed && (media || spec.id === "classifier-long");
  if (
    (body.model != null || pin !== undefined) &&
    (!tier ||
      (tier === "smart" && resolved !== "classifier-smart") ||
      (resolved === "classifier-smart" &&
        (typed || (body.tier != null && tier !== "smart"))) ||
      (resolved === "classifier-omni") !== media ||
      (!typed && long && !media && !auto && spec.id !== "classifier-long") ||
      body.processing !== undefined)
  )
    return bad(
      "The requested model conflicts with the tier, endpoint or input type.",
    );
  if (
    pin !== undefined &&
    !(resolved === "classifier-fast" && pin === JEV_ACCOUNT_MODEL) &&
    !(
      resolved === "classifier-omni" &&
      (pin === LIQUID_MODEL || pin === MEDIA_MODEL)
    )
  )
    return bad("This model does not support that provider_model.");
  if (media && tier === "smart")
    return bad("Smart is only available for text.");
  if (convert) {
    const converted = choice(body, media);
    if (converted instanceof Response) return converted;
    url.pathname = "/v1/systemone";
    body = converted;
  }
  delete body.model;
  delete body.provider_model;
  if (typed || convert) {
    if (resolved === "classifier-long") body.model = "classifier-long";
    else if (pin !== undefined) body.model = pin;
    else if (!auto && !media) body.model = JEV_ACCOUNT_MODEL;
  } else {
    if (resolved === "classifier-smart") body.tier = "smart";
    if (pin) body.provider_model = pin;
  }
  const response = await forward(
    implicit && !convert && resolved !== "classifier-long" ? text : JSON.stringify(body),
  );
  if (
    response.status !== 200 ||
    !response.headers.get("content-type")?.includes("application/json")
  )
    return response;
  const data = (await response.json()) as {
    model?: string;
    usage?: { models?: { model: string }[]; long_context?: unknown };
    answers?: {
      label?: {
        choice: string;
        confidence: number;
        probabilities: unknown;
        evidence?: unknown;
      };
    };
  };
  const providers = [
    ...new Set(data.usage?.models?.map((row) => row.model) ?? []),
  ];
  const actual = data.usage?.long_context ? "classifier-long" : resolved;
  const cost = response.headers.get("x-usage-cost-usd");
  const answer = convert && data.answers?.label;
  if (convert && !answer)
    return Response.json(
      { error: "Missing classification answer." },
      { status: 502 },
    );
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  return Response.json(
    {
      ...data,
      ...(answer && {
        results: [
          {
            label: answer.choice,
            confidence: answer.confidence,
            scores: answer.probabilities,
            evidence: answer.evidence,
            model: data.model,
          },
        ],
      }),
      classifier: {
        requested,
        ...(trace && { workload: "trace" }),
        resolved: actual,
        version: CLASSIFIERS.find((m) => m.id === actual)!.version,
        provider_model: providers[0] ?? data.model ?? null,
        provider_models: providers.length
          ? providers
          : data.model
            ? [data.model]
            : [],
        cost_usd: cost === null ? (workspace ? null : 0) : Number(cost),
        latency_ms: Date.now() - started,
      },
    },
    { headers },
  );
}
