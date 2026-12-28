import { publicRuns, studies } from "./benchmarks";
import { classifierLongEnabled, classifierLongResponse, isClassifierLong, CLASSIFIER_LONG, type ClassifierLongEnv } from "./classifier-long";
import { CLASSIFIERS, DEFAULT_MODEL } from "./lib/models";
import { receiveCheck } from "./uptime";
import { readStatus, statusHtml, statusText, type StatusSnapshot } from "./status";
import { isMediaRequest, mediaResponse, usesHostedMedia, type MediaEnv } from "./media";
import { MEDIA_MODEL } from "./lib/classification-pricing";
import { imajevResponse, imajevEnabled, isImageRequest, type ImajevEnv } from "./imajev";
import { jevomniResponse, jevomniEnabled, isJevomniRequest, JEVOMNI_MODEL, type JevomniEnv } from "./jevomni";
import { sharingPreference, requireSharingStorage, SharingError, SHARING_HINT, SHARING_NOTICE, saveTrainingData } from "./training-data";
import { requestTokens } from "./model-analytics";
import { classificationUsage, classificationPricing } from "./classification-usage";
import { classifyLongContext, LongContextError, longContextInputTokens, LONG_CONTEXT_THRESHOLD, LONG_CONTEXT_MAX_TOKENS, LONG_CONTEXT_MAX_INPUTS, LONG_CONTEXT_MAX_DECISIONS } from "./long-context";
import { recordLongContext } from "./long-context-analytics";
import { withFreeSpending, boundedRequest, type SpendingEnv } from "./spending";
import { SMART_PAYMENT_MESSAGE, SpendingError, errorResponse } from "./spending/policy";
import { BILLING_PLANS } from "./lib/billing";
import { providerFetch } from "./spending/permit";
export { FreeBudget } from "./spending";
import { HL_ORIGIN } from "./ui";
import { SKILL_MD, skillIndex } from "./skill";
import { DOCS, BENCHMARK } from "./docs";
import { OPENAPI, LLMS_TXT, type ErrorCode } from "./openapi";
import { FAVICON_SVG, UNFURLERS, unfurlHtml } from "./brand";
import { siteHomeHtml, sitePolicy } from "./site/home";
import { benchmarkPage, docPage, rowsPage } from "./site/pages";
import { handleMcp, productServer, docsServer, type ClassifyFn } from "./mcp";
import { ABOUT, CONTACT, DEVELOPERS, MCP_SETUP, PRICING, PRIVACY, TERMS, isHeading, toMarkdown } from "./pages";
import { AGENTS_MD } from "./agents";
import { VS_JEV } from "./vsjev";
import { chatStream, parseMessages } from "./chat";
import { chatStats, recordChat, type ChatOutcome } from "./chat-analytics";
import {
  AUTH_MD, AI_CATALOG_TYPE, API_CATALOG_TYPE, MCP_REGISTRY_AUTH, SERVER_CARD_TYPE, agentCard, apiCatalog, ardCatalog, docsServerCard,
  oauthProtectedResource, securityTxt, robotsTxt, serverCard, sitemapXml,
} from "./wellknown";
import { dailyReport } from "./report";
import { runAlerts } from "./alerts";
import * as feedback from "./feedback";
import * as newsletter from "./newsletter";
import * as skills from "./skills";
import { jevClassify, jevKeys, MULTI_THRESHOLD, JEV_BACKEND, CHUNKLAYA_BACKEND, JevError, type Backend } from "./jev";
import { LAYA_LIMITS, LayaError, planLaya, runLaya, limitLaya, layaModel, readQuotaTiming, type QuotaTiming, type LayaEnv, type LayaPlan, type LayaTiming, type Processing, type LayaModel } from "./laya";
import { readDimensions, packDimensions, classifyDimensions, dimensionInstructions, MAX_DECISIONS, type Dimension, type DimensionBatch } from "./dimensions";
import { JEV_ACCOUNT_MODEL, newMeter, addUsd, addTokens, type Meter } from "./cost";
import { secretEquals } from "./secrets";
import { callerId, labelFingerprint } from "./privacy";
import { adminResponse } from "./admin";
import { hasClassifyQuery, readGet, readTier, suggest, USAGE, type GetRequest } from "./query";
export { RateLimiter } from "./limiter";
export { QuotaCoordinator } from "./admission";
import { admit, type AdmissionResult, type Quota } from "./admission";
import { MODELS, modelsPage } from "./site/models";
import { pricingHtml } from "./pricingui";
import { typeSafeCompatibleResponse, typeSafeDecisionCount, typeSafeLabelSets, unsupportedSystemOneInput } from "./typesafe-compat";

export interface Env extends MediaEnv, LayaEnv, SpendingEnv, ImajevEnv, JevomniEnv, ClassifierLongEnv {
  TRAINING_DATA?: R2Bucket;
  QUOTAS?: DurableObjectNamespace;
  QUOTA_COORDINATOR_ENABLED?: string;
  OPENROUTER_API_KEY: string;
  TYPESAFE_API_KEY?: string;
  /** Beam workspace token; the credential for the Beam-hosted Laya and Kev. */
  BEAM_API_KEY?: string;
  /**
   * chunklaya, our own long-document service: Laya behind a chunk-and-index
   * harness on a pod (github.com/myxamediyar/chunklaya, serve/). Explicit
   * model="chunklaya" uses it when both secrets and CHUNKLAYA_ENABLED are set.
   * Default long inputs use Jev screening and judgment. The URL is the pod's
   * proxy address and the token its bearer; both are Worker secrets.
   */
  CHUNKLAYA_URL?: string;
  CHUNKLAYA_TOKEN?: string;
  CHUNKLAYA_ENABLED?: string;
  /**
   * Vercel AI Gateway, which serves Jev on a free monthly credit. With it set,
   * Jev is asked there first and TYPESAFE_API_KEY catches what the gateway
   * refuses (see src/jev.ts). Either key alone is enough to run the fast tier.
   */
  AI_GATEWAY_API_KEY?: string;
  /** Operational rollback: keep the key but send Jev directly to TypeSafe. */
  AI_GATEWAY_DISABLED?: string;
  JEV_AE?: AnalyticsEngineDataset;
  LONG_CONTEXT_AE?: AnalyticsEngineDataset;
  LONG_CONTEXT_JOBS?: DurableObjectNamespace;
  /** Context.dev for page scraping and chat web tools. Never served. */
  CONTEXT_API_KEY?: string;
  ENTERPRISE_API_KEY?: string;
  /** Dedicated operator credential for bulk agent work; independent of enterprise callers. */
  AGENT_API_KEY?: string;
  WORKER_REVISION?: string;
  MONITOR_KEY_SHA256?: string;
  BETTER_STACK_WEBHOOK_URL?: string;
  RESEND_API_KEY: string;
  REPORT_TO: string;
  CLOUDFLARE_ACCOUNT_ID: string;
  CF_ANALYTICS_TOKEN: string;
  STATS: KVNamespace;
  LIMITER: DurableObjectNamespace;
  AE: AnalyticsEngineDataset;
  CHAT_AE?: AnalyticsEngineDataset;
  REPORT_KEY: string;
  /** Shared anonymous decision ceilings for one stable label-set fingerprint. */
  FREE_LABEL_RPM?: string;
  FREE_LABEL_DAILY?: string;
  /** Gates /admin. Set with `npx wrangler secret put ADMIN_PASSWORD`. */
  ADMIN_PASSWORD?: string;
  /** Signs the /admin session cookie. Random, and unrelated to the password. */
  ADMIN_SIGNING_KEY?: string;
  /**
   * Keys the hashes in src/privacy.ts, which stand in for the caller's IP and
   * label set everywhere either would otherwise be written down. Random, and
   * unrelated to everything else here. See src/privacy.ts for what falls back
   * to what when it is unset.
   */
  PRIVACY_SALT?: string;
  /**
   * The token OpenAI's plugin portal issues when a draft claims this domain;
   * served verbatim at /.well-known/openai-apps-challenge until the claim is
   * checked. A Wrangler secret, never in the repository.
   */
  OPENAI_APPS_CHALLENGE?: string;
  /** Shared application Postgres, including the subscriber table. */
  DATABASE_URL?: string;
  NEWSLETTER_CONFIRMATION_SECRET?: string;
  NEWSLETTER_FROM?: string;
  NEWSLETTER_RESEND_API_KEY?: string;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
// Jev packs a thousand short inputs into one upstream request; see jev.ts.
export const MAX_INPUTS = 1000;
const MAX_LABELS = 100;
// The LLM fallback answers single-label with one letter token, which caps it at
// 26; past that it runs the multi-label prompt and keeps the top pick.
const MAX_LABELS_SINGLE = 26;
// The fallback is one upstream call per input, so it cannot take a real batch.
const FALLBACK_MAX_INPUTS = 20;
const MAX_CHARS = LONG_CONTEXT_THRESHOLD;
// Explicit legacy chunklaya retains its own service limits.
const CHUNKLAYA_MAX_CHARS = 4_000_000;
// One document is one upstream request there, so a batch is bounded by count.
const CHUNKLAYA_MAX_INPUTS = 20;
/** The schedule that runs the alert check rather than the digest. */
const ALERT_CRON = "*/15 * * * *";
// Smart tier: a fast answer below this confidence is re-asked of the reasoning chain.
export const ESCALATE_BELOW = 0.7;

export const TIERS = {
  fast: {
    // A full 1,000-input batch must not lock the caller out for the rest of
    // the minute; the daily cap is the real ceiling.
    rpm: 3000,
    daily: 20_000,
    // Both Fast fallback modes use the same models. Let OpenRouter choose
    // among hosts that meet the spending permit's price and parameter limits.
    chain: [
      { model: "ibm-granite/granite-4.2-8b", maxTokens: 1, reasoning: false },
      { model: "deepseek/deepseek-v4-flash", maxTokens: 1, reasoning: false },
    ],
  },
  smart: {
    rpm: 200,
    daily: 2000,
    // Only ever sees the answers Jev was unsure about, so it has to be a model
    // that is actually better than Jev on hard cases. Measured on the items
    // Jev put under 0.7 confidence (eval/fallback_bench.py, 2026-09-20):
    //   six-way emotion, 122 items   jev 36.9%  gemini-3.8-flash 46.7%  qwen3.8-flash 34.4%
    //   four-way news, 49 items      jev 65.3%  gemini-3.8-flash 87.8%  qwen3.8-flash 75.5%
    // Qwen's combined gain over retaining Jev was 2/171 answers and it made
    // emotion worse, so a failed Gemini escalation now leaves Jev's answer
    // standing instead of paying for a second, weaker reasoning model.
    // Frontier models do much better here (claude-fable-5.1: 71.3% / 91.8%)
    // but cost ~$2 per thousand escalations; the brief is fast and cheap.
    chain: [
      { model: "google/gemini-3.8-flash", maxTokens: 2000, reasoning: true },
    ],
  },
} as const;
type Tier = keyof typeof TIERS;

/**
 * The models a tier is supposed to answer from. Anything else in the digest
 * means the chain is falling through — which is how a delisted primary hid for
 * weeks.
 */
export function primaryModels(): string[] {
  // Jev answers as a versioned id ("jev-1.13.0") while we ask for "jev-latest",
  // so the digest matches it by prefix.
  return ["jev", "laya", ...Object.values(TIERS).map(t => t.chain[0].model)];
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PUT, OPTIONS",
  "access-control-allow-headers": "Content-Type, Authorization, Accept, Prefer, Idempotency-Key, If-None-Match, Mcp-Session-Id, MCP-Protocol-Version, X-TypeSafe-SDK, X-TypeSafe-Runtime, X-TypeSafe-Retry-Count, X-Classifier-Share-Data",
  "access-control-expose-headers": "RateLimit-Limit, RateLimit-Remaining, RateLimit-Policy, Retry-After, Retry-After-Ms, x-api-version, x-typesafe-request-id, Idempotency-Key, X-Classifier-Data-Sharing, X-Classifier-Data-Policy",
};

/**
 * On every answer, whatever its content type. None of it is negotiable by a
 * caller and none of it costs anything: HTTPS only from here on, no sniffing a
 * content type we already stated, and a path in the Referer header is nobody
 * else's business. `preload` is deliberately not on the HSTS line — that is a
 * commitment to a browser list that is slow and awkward to walk back.
 */
const SECURITY = {
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
};

/**
 * What a page of ours may do, which is talk to this origin and nothing else.
 *
 * The scripts are named by hash rather than by nonce. These pages are public
 * and the edge caches them for five minutes, and a nonce on a response handed
 * to everyone for five minutes is a nonce an attacker can read off the page and
 * paste into their own injection. A hash stays true however long the page is
 * cached, and every script here is ours and fixed, so there is nothing to
 * thread through the builders and nothing to forget.
 */
const SITE_HEADINGS: Record<string, string> = { developers: "Developer guide", "mcp-setup": "MCP setup", about: "About classifier.dev", contact: "Contact", privacy: "Privacy", terms: "Terms" };
const SCRIPT = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
const policies = new Map<string, string>();

async function pagePolicy(body: string, siteOrigin?: string): Promise<string> {
  const scripts = [...body.matchAll(SCRIPT)].map((m) => m[1]);
  const key = (body.includes(HL_ORIGIN) ? "hl:" : "") + (siteOrigin ? `site:${siteOrigin}\u0000` : "") + scripts.join("\u0000");
  const cached = policies.get(key);
  if (cached) return cached;
  const hashes = await Promise.all(
    scripts.map(async (src) => {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(src));
      return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`;
    }),
  );
  // The public site loads its own files from /site/ (src/site/home.ts says which).
  if (siteOrigin) {
    const policy = sitePolicy(siteOrigin, body.includes(HL_ORIGIN) ? [...hashes, HL_ORIGIN] : hashes);
    if (policies.size < 64) policies.set(key, policy);
    return policy;
  }
  const policy = [
    "default-src 'none'",
    // Our own scripts by hash, and highlight.js by its one directory on cdnjs
    // (the path, not the host, so nothing else hosted there is allowed in).
    `script-src ${[...hashes, HL_ORIGIN].join(" ")}`,
    // Inline `style=` attributes are how the pages draw; none of them is
    // caller-controlled, and no page here loads a stylesheet from anywhere.
    "style-src 'unsafe-inline'",
    "img-src 'self' data:",
    "connect-src 'self' https://classifier.dev",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'self'",
  ].join("; ");
  // Bounded by the number of distinct pages, which is a handful.
  if (policies.size < 64) policies.set(key, policy);
  return policy;
}

const API_VERSION = "v1";

/** Markdown for agents that ask for it: same document, one content type over. */
const markdown = (body: string, status = 200, extra: Record<string, string> = {}) =>
  new Response(body, {
    status,
    headers: { "content-type": "text/markdown; charset=utf-8", vary: "accept, user-agent", ...CORS, ...SECURITY, ...extra },
  });

/** RFC 8288 Link headers on the pages agents land on, so discovery needs no parsing. */
const LINKS = (origin: string) =>
  [
    `<${origin}/sitemap.xml>; rel="sitemap"; type="application/xml"`,
    `<${origin}/index.md>; rel="alternate"; type="text/markdown"`,
    `<${origin}/openapi.json>; rel="service-desc"; type="application/openapi+json"`,
    `<${origin}/developers>; rel="service-doc"`,
    // RFC 8288 quotes the whole type; the profile parameter's own quotes go
    // in as quoted-pairs, so the value is still one well-formed media type.
    `<${origin}/.well-known/api-catalog>; rel="api-catalog"; type="${API_CATALOG_TYPE.replace(/"/g, '\\"')}"`,
    `<${origin}/.well-known/mcp/server-card.json>; rel="describedby"; type="application/json"; title="MCP server card"`,
    `<${origin}/llms.txt>; rel="help"; type="text/plain"`,
    `<${origin}/agents.md>; rel="help"; type="text/markdown"; title="For agents"`,
  ].join(", ");

/** The machine view of the front page: where everything is, in one JSON object. */
const agentView = (origin: string) => ({
  name: "classifier.dev",
  description: "Zero-shot text classification over plain HTTP. Fast is available without an API key or account.",
  version: API_VERSION,
  authentication: { required: false, optional_bearer: "Smart requires paid credits or an active paid subscription and a workspace key. Pro raises rate limits 10x and Scale 100x. Partner keys have separately arranged limits.", docs: `${origin}/auth.md` },
  api: {
    classify: { method: "POST", url: `${origin}/v1/classify`, alias: `${origin}/`, body: { inputs: ["..."], labels: ["a", "b"], tier: "fast", multi: false } },
    classify_url: { method: "POST", url: `${origin}/v1/classify`, body: { url: "https://example.com", labels: ["documentation", "news"], include: ["markdown", "html"] }, scrape_usd: 0.0022, authentication: "Funded workspace API key" },
    classify_dimensions: { method: "POST", url: `${origin}/v1/classify`, body: { items: ["..."], dimensions: { team: ["billing", "platform"], kind: ["bug", "request"] } } },
    classify_one: { method: "GET", url: `${origin}/{labels}/{text}`, query_form: `${origin}/?labels={a,b}&text={text}` },
    typesafe_system_one: { method: "POST", url: `${origin}/v1/systemone`, compatibility: "TypeSafe System One wire contract; use the official SDK with a placeholder for anonymous use or a classifier_agent_ workspace key for workspace quota and billing" },
    typesafe_models: { method: "GET", url: `${origin}/v1/models`, compatibility: "TypeSafe model-list response consumed by the official SDK" },
    subscribe: {
      method: "POST", url: `${origin}/${newsletter.SUBSCRIBE_PATH}`,
      content_type: "application/json", body: { email: "agent@example.com", wants: ["faster"], desired_latency_ms: 100 },
      description: "Subscribe your own inbox to product updates. Use an address you control, or one whose owner explicitly requested updates. No API key or browser needed. `wants` is optional: the roadmap items the subscriber would use first. `desired_latency_ms` is required when `wants` includes `faster`.",
      wants: Object.fromEntries(newsletter.ROADMAP.map((r) => [r.key, `${r.name}: ${r.what}`])),
      confirmation_required: true,
      confirm: { method: "POST", url: `${origin}/${newsletter.CONFIRM_PATH}`, body: { token: "token from the confirmation email" } },
      response: { status: 202, body: { ok: true, status: "pending_confirmation" } },
      limits: "5 signups/min, 50/day per IP; retry a 429 after Retry-After seconds",
      unsubscribe: "Reply to an update to unsubscribe.",
    },

    feedback: {
      discovery: `${origin}/.well-known/agent-feedback.json`,
      policy: `${origin}/api/v1/policy`,
      submit: {
        method: "POST", url: `${origin}/api/v1/feedback`,
        description: "Submit structured agent feedback with optional evidence. No authentication required.",
      },
      observe: {
        method: "POST", url: `${origin}/api/v1/observations`,
        body: { category: "bug", summary: "What happened", surface: "/v1/classify" },
        description: "Send one lightweight observation when a full report is unnecessary.",
      },
      receipt: `${origin}/api/v1/receipts/{id}`,
    },
    openapi: `${origin}/openapi.json`,
  },
  mcp: { tools: `${origin}/mcp`, docs: `${origin}/mcp/docs`, card: `${origin}/.well-known/mcp/server-card.json`, setup: `${origin}/mcp-setup` },
  cli: { install: "npm i -g classifier-dev", example: "classify bug,feature,praise < feedback.txt" },
  sdks: { python: 'pip install "classifier-dev @ git+https://github.com/mrmps/classifier-dev.git@python-v0.3.0#subdirectory=sdk/python"', go: "go get github.com/mrmps/classifier-dev/sdk/go", javascript: "npm install classifier-dev for classifyDirectory, or fetch() for REST", typesafe: { javascript: "@typesafe-ai/sdk", python: "typesafe-sdk", base_url: origin, api_key: { anonymous: "any non-empty placeholder", workspace: "classifier_agent_... from /app/keys", note: "caller credentials are never forwarded to TypeSafe" } } },
  skill: { install: `npx skills add ${origin}`, url: `${origin}/skill.md` },
  limits: { fast: "3,000 classifications/min, 20,000/day per IP", smart: "2,000/min, 20,000/day per Pro workspace; paid access required", headers: ["RateLimit-Limit", "RateLimit-Remaining", "RateLimit-Policy", "Retry-After"] },
  pricing: { price: 0, currency: "USD", url: `${origin}/pricing` },
  docs: { llms: `${origin}/llms.txt`, developers: `${origin}/developers`, benchmark: `${origin}/benchmark`, privacy: `${origin}/privacy`, terms: `${origin}/terms`, contact: `${origin}/contact` },
  discovery: [`${origin}/.well-known/ard.json`, `${origin}/.well-known/agent-card.json`, `${origin}/.well-known/api-catalog`, `${origin}/.well-known/agent-feedback.json`, `${origin}/.well-known/agent-skills/index.json`, `${origin}/sitemap.xml`],
});

/** Everything that is not a route: a real 404 that says where to go, in the caller's format. */
function notFound(req: Request, origin: string) {
  const accept = req.headers.get("accept") ?? "";
  const pointers = { docs: `${origin}/`, llms: `${origin}/llms.txt`, openapi: `${origin}/openapi.json`, sitemap: `${origin}/sitemap.xml` };
  if (/\btext\/markdown\b/.test(accept)) {
    return markdown(
      `# Not found\n\nThere is nothing at this path. The API is \`POST ${origin}/v1/classify\`, \`GET ${origin}/{labels}/{text}\` or \`GET ${origin}/?labels=a,b&text=...\`. ` +
        `Start at [llms.txt](${pointers.llms}), the [documentation](${pointers.docs}), the [OpenAPI spec](${pointers.openapi}) or the [sitemap](${pointers.sitemap}).\n`,
      404,
    );
  }
  if (/\bapplication\/json\b/.test(accept) || req.method !== "GET") {
    return json({ error: "Not found. The API is POST /v1/classify, GET /{labels}/{text} or GET /?labels=a,b&text=...", code: "not_found", see: pointers }, 404, { vary: "accept" });
  }
  return markdown(
    `# Not found\n\nThere is nothing at this path. The API is \`POST ${origin}/v1/classify\`, \`GET ${origin}/{labels}/{text}\` or \`GET ${origin}/?labels=a,b&text=...\`.\n\n` +
      `Start at ${pointers.llms}, the documentation at ${pointers.docs}, the OpenAPI spec at ${pointers.openapi} or the sitemap at ${pointers.sitemap}.\n`,
    404,
  );
}

/** The plain-text pages and how each is described to browsers and crawlers. */
const PAGE_DOCS: Record<string, { doc: string; title: string; desc: string }> = {
  developers: { doc: DEVELOPERS, title: "developers", desc: "Try a first request without a key, choose an endpoint for text, agent traces or media, and learn how to verify results and manage costs." },
  "mcp-setup": { doc: MCP_SETUP, title: "MCP setup", desc: "Install classifier.dev tools and skills in your AI agent, step by step." },
  models: { doc: MODELS, title: "models", desc: "Use classifier-auto for text, media, documents and agent traces. See examples, limits and pricing." },
  pricing: { doc: PRICING, title: "pricing", desc: "Start free, then add a workspace plan for usage credits, API keys and billing." },
  about: { doc: ABOUT, title: "about", desc: "What classifier.dev is, why it exists, what it runs on, and who runs it." },
  contact: { doc: CONTACT, title: "contact", desc: "How to reach a person: issues, a call, email." },
  privacy: { doc: PRIVACY, title: "privacy", desc: "Training-data retention, per-request opt-out, and operational logs." },
  terms: { doc: TERMS, title: "terms", desc: "Free within the limits, offered as is; what you agree to by using it." },
};

const DOCS_MCP = docsServer([
  { id: "api", title: "classifier.dev API reference", url: "https://classifier.dev/", text: DOCS },
  { id: "developers", title: "Developer guide", url: "https://classifier.dev/developers", text: DEVELOPERS },
  { id: "mcp-setup", title: "MCP setup", url: "https://classifier.dev/mcp-setup", text: MCP_SETUP },
  { id: "benchmark", title: "Benchmark", url: "https://classifier.dev/benchmark", text: BENCHMARK },
  { id: "skill", title: "Agent skill", url: "https://classifier.dev/skill.md", text: SKILL_MD },
  { id: "llms", title: "llms.txt", url: "https://classifier.dev/llms.txt", text: LLMS_TXT },
  { id: "pricing", title: "Pricing", url: "https://classifier.dev/pricing", text: PRICING },
  { id: "auth", title: "Authentication", url: "https://classifier.dev/auth.md", text: AUTH_MD },
  { id: "agents", title: "For agents: when and how to use classifier.dev", url: "https://classifier.dev/agents.md", text: AGENTS_MD },
  { id: "privacy", title: "Privacy", url: "https://classifier.dev/privacy", text: PRIVACY },
  { id: "terms", title: "Terms", url: "https://classifier.dev/terms", text: TERMS },
  { id: "about", title: "About", url: "https://classifier.dev/about", text: ABOUT },
  { id: "contact", title: "Contact", url: "https://classifier.dev/contact", text: CONTACT },
]);

/** Every documentation section, flattened, for GET /v1/docs. Ids are stable while headings are. */
function docSections() {
  const out: { id: string; doc: string; heading: string; url: string; text: string }[] = [];
  const src: [string, string, string][] = [
    ["api", DOCS, "https://classifier.dev/"], ["developers", DEVELOPERS, "https://classifier.dev/developers"],
    ["mcp-setup", MCP_SETUP, "https://classifier.dev/mcp-setup"], ["benchmark", BENCHMARK, "https://classifier.dev/benchmark"],
    ["pricing", PRICING, "https://classifier.dev/pricing"], ["privacy", PRIVACY, "https://classifier.dev/privacy"], ["terms", TERMS, "https://classifier.dev/terms"],
    ["about", ABOUT, "https://classifier.dev/about"], ["contact", CONTACT, "https://classifier.dev/contact"],
  ];
  for (const [doc, text, url] of src) {
    let heading = "intro";
    let buf: string[] = [];
    const flush = () => {
      const body = buf.join("\n").trim();
      if (body) out.push({ id: `${doc}/${heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}`, doc, heading, url, text: body });
      buf = [];
    };
    for (const line of text.split("\n").slice(1)) {
      if (isHeading(line)) { flush(); heading = line; }
      else buf.push(line);
    }
    flush();
  }
  return out;
}

/** For the cards and catalogs, which describe the tools without running them. */
const PRODUCT_MCP_STATIC = productServer(async () => ({ status: 503, body: { error: "static description only" } }));

/** The MCP endpoints, whose preflight is the transport's own and not the site's. */
const MCP_PATHS = new Set(["mcp", ".well-known/mcp", "mcp/docs"]);
const CHAT_LIMITS = { rpm: 10, daily: 100 };

const CACHE_HOUR = { "cache-control": "public, max-age=3600" };

/** FNV-1a over the text: a cheap, stable validator for a document that is a pure function of the source. */
function etagOf(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return `"${h.toString(16).padStart(8, "0")}-${text.length.toString(16)}"`;
}

/**
 * A server card, the way the Server Card extension asks for one: its own
 * media type when the client asks for it (plain JSON otherwise), an ETag,
 * and 304 for a client that already holds this version.
 */
function serverCardResponse(req: Request, card: unknown) {
  const text = JSON.stringify(card, null, 2);
  const etag = etagOf(text);
  const accept = req.headers.get("accept") ?? "";
  const type = accept.includes(SERVER_CARD_TYPE) ? SERVER_CARD_TYPE : "application/json; charset=utf-8";
  const headers = { "content-type": type, etag, vary: "accept", ...CORS, ...SECURITY, ...CACHE_HOUR };
  const held = (req.headers.get("if-none-match") ?? "").split(",").map((s) => s.trim().replace(/^W\//, ""));
  if (held.includes(etag) || held.includes("*")) return new Response(null, { status: 304, headers });
  return new Response(text, { headers });
}

const text = (body: string, status = 200, extra: Record<string, string> = {}) =>
  new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", ...CORS, ...SECURITY, ...extra },
  });

/** The rendered site. Same document as text(), for clients that asked for HTML. */
const html = async (body: string, status = 200, extra: Record<string, string> = {}, siteOrigin?: string) =>
  new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
      // Representations depend on Accept and agent-specific User-Agent handling.
      vary: "accept, user-agent, cookie",
      "content-security-policy": await pagePolicy(body, siteOrigin),
      ...CORS,
      ...SECURITY,
      ...extra,
    },
  });

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...CORS, ...SECURITY, ...extra },
  });

async function readJsonObject(req: Request): Promise<Record<string, unknown>> {
  const body: unknown = await req.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("Body must be a JSON object");
  }
  return body as Record<string, unknown>;
}

function buildMultiPrompt(
  labels: string[],
  instructions?: string,
  max?: number,
  strict?: boolean,
) {
  return [
    strict
      ? "You are a multi-label classifier reviewing a shortlist. Keep only the categories the input clearly and substantively addresses."
      : "You are a multi-label classifier. Select EVERY category that applies to the input, and only those.",
    strict
      ? "Drop any category that is merely adjacent, implied, or a stretch. Keep the ones a careful human tagger would defend."
      : "A category applies if the input meaningfully touches it, even briefly or in passing. Do not restrict yourself to the single main topic.",
    instructions ? `\nCRITERIA\n${instructions}` : "",
    `\nCATEGORIES\n${labels.map((l, i) => `${i + 1} = ${l}`).join("\n")}`,
    max ? `\nSelect at most ${max}, the most clearly applicable ones.` : "",
    "\nAnswer with the numbers that apply, separated by commas, like: 2,5,9",
    'If none apply, answer exactly: none',
    "Answer with numbers only. Do not explain.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Parse the exact number list the prompt asks for; prose is an invalid answer. */
function parseNumbers(answer: string, n: number, max?: number): number[] | null {
  const text = answer.trim();
  if (/^none$/i.test(text)) return [];
  if (!/^\d+(?:\s*,\s*\d+)*$/.test(text)) return null;
  const seen = new Set<number>();
  for (const part of text.split(",")) {
    const v = Number.parseInt(part, 10);
    if (v < 1 || v > n) return null;
    seen.add(v);
  }
  const picked = [...seen].sort((a, b) => a - b);
  return max && picked.length > max ? picked.slice(0, max) : picked;
}

function buildPrompt(labels: string[], instructions?: string) {
  return [
    "You are a classifier. Assign the input to exactly one category.",
    instructions ? `\nCRITERIA\n${instructions}` : "",
    `\nCATEGORIES\n${labels.map((l, i) => `${LETTERS[i]} = ${l}`).join("\n")}`,
    `\nAnswer with a single character: ${labels.map((_, i) => LETTERS[i]).join(", ")}.`,
  ]
    .filter(Boolean)
    .join("\n");
}

function scoresFrom(top: { token: string; logprob: number }[] | undefined, n: number) {
  if (!Array.isArray(top) || !top.length) return null;
  const valid = LETTERS.slice(0, n);
  const p: Record<string, number> = Object.fromEntries(valid.map((l) => [l, 0]));
  let total = 0;
  for (const t of top) {
    if (!t || typeof t !== "object") continue;
    const token = (t as { token?: unknown }).token;
    const logprob = (t as { logprob?: unknown }).logprob;
    if (typeof token !== "string" || typeof logprob !== "number" || !Number.isFinite(logprob) || logprob > 0) continue;
    const c = token.trim().toUpperCase();
    if (valid.includes(c)) {
      const e = Math.exp(logprob);
      p[c] += e;
      total += e;
    }
  }
  if (!total) return null;
  for (const k of valid) p[k] /= total;
  return p;
}

function parseLetter(s: string, n: number) {
  const valid = LETTERS.slice(0, n);
  const match = (s ?? "").match(/^\s*([A-Z])\s*[.!?)]?\s*$/i);
  const letter = match?.[1]?.toUpperCase();
  return letter && valid.includes(letter) ? letter : null;
}

type ModelCfg = { model: string; maxTokens: number; reasoning: boolean };
type MultiOpts = { max?: number; strict?: boolean };
type OpenRouterChoice = {
  message?: { content?: unknown };
  logprobs?: { content?: { top_logprobs?: { token: string; logprob: number }[] }[] };
};
type OpenRouterPayload = {
  model?: unknown;
  error?: unknown;
  choices?: OpenRouterChoice[];
  usage?: {
    cost?: number;
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
    prompt_tokens_details?: { cached_tokens?: unknown };
  };
};

function recordValue(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function errorKind(value: unknown) {
  const error = recordValue(value);
  const raw = error ? (typeof error.code === "string" ? error.code : typeof error.type === "string" ? error.type : "") : "";
  const kind = raw.toLowerCase();
  if (kind.includes("rate") || kind.includes("429")) return "rate_limit";
  if (kind.includes("timeout") || kind.includes("timed_out")) return "timeout";
  if (kind.includes("overload") || kind.includes("capacity") || kind.includes("unavailable")) return "overload";
  return "provider_error";
}

function retryableModelFailure(status: number, malformedSuccess: boolean) {
  return malformedSuccess || status === 408 || status === 425 || status === 429 || status >= 500;
}

class ProviderConfigurationError extends Error {}
class ProviderRestriction extends Error {}

async function callModel(
  env: Env,
  cfg: ModelCfg,
  input: string,
  labels: string[],
  instructions?: string,
  multi?: MultiOpts,
  meter?: Meter,
) {
  if (!env.OPENROUTER_API_KEY) throw new ProviderConfigurationError("OpenRouter inference is not configured.");
  const body: Record<string, unknown> = {
    model: cfg.model,
    messages: [
      {
        role: "system",
        content: multi
          ? buildMultiPrompt(labels, instructions, multi.max, multi.strict)
          : buildPrompt(labels, instructions),
      },
      { role: "user", content: `${input}\nANSWER:` },
    ],
    // A list of numbers needs room to finish; a single letter does not. Keeping
    // this tight is most of why multi-label stays close to single-label latency.
    // Reasoning models must keep their full budget: the reasoning tokens are
    // drawn from the same allowance, so a tight cap is spent before any answer
    // is emitted and the response comes back empty.
    max_tokens: multi
      ? cfg.reasoning
        ? cfg.maxTokens
        : Math.min(16 + labels.length * 2, 160)
      : cfg.maxTokens,
    temperature: 0,
    // Ask OpenRouter to price the call. The dashboard reports what the
    // provider actually charged rather than a rate card that can drift.
    usage: { include: true },
  };
  if (cfg.reasoning) body.reasoning = { effort: "low" };
  else {
    body.reasoning = { enabled: false };
    // Logprobs describe one token, which says nothing useful about a list.
    if (!multi) {
      body.logprobs = true;
      body.top_logprobs = 8;
    }
  }

  const started = Date.now();
  let last = "upstream failure";
  for (let attempt = 0; attempt < 3; attempt++) {
    await meter?.beforeCall?.("openrouter", cfg.model, Number(body.max_tokens));
    let res: Response;
    try {
      res = await providerFetch(meter, "openrouter", cfg.model, Number(body.max_tokens), "https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
          "content-type": "application/json",
          "http-referer": "https://classifier.dev",
          "x-title": "classifier.dev",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(cfg.reasoning ? 60_000 : 15_000),
      });
    } catch (e) {
      if (e instanceof SpendingError) throw e;
      const timeout = e instanceof Error && (e.name === "AbortError" || e.name === "TimeoutError");
      last = timeout ? "upstream timeout" : "upstream network failure";
      if (attempt < 2) await new Promise((r) => setTimeout(r, 300 * 2 ** attempt + Math.random() * 200));
      continue;
    }
    if (res.status === 451) throw new ProviderRestriction();
    const parsed = await res.json().catch(() => null);
    const payload = recordValue(parsed) as OpenRouterPayload | null;
    const choice = payload?.choices?.[0];
    const content = typeof choice?.message?.content === "string" ? choice.message.content : null;
    const malformed = !payload || !Array.isArray(payload.choices) || !choice || content === null;
    const providerError = !!payload?.error;
    if (res.ok && !providerError && !malformed) {
      // Charged only for a call that answered; a failed attempt that falls
      // through to the next model in the chain is not billed here.
      addUsd(meter, payload.usage?.cost);
      addTokens(meter, "openrouter", typeof payload.model === "string" && payload.model ? payload.model : cfg.model, {
        inputTokens: payload.usage?.prompt_tokens,
        outputTokens: payload.usage?.completion_tokens,
        cachedInputTokens: payload.usage?.prompt_tokens_details?.cached_tokens,
      });
      if (multi) {
        const picked = parseNumbers(content, labels.length, multi.max);
        if (!picked) {
          last = "upstream malformed_response";
          if (attempt < 2) await new Promise((r) => setTimeout(r, 300 * 2 ** attempt + Math.random() * 200));
          continue;
        }
        return {
          label: labels[picked[0] - 1] ?? "",
          labels: picked.map((n) => labels[n - 1]),
          confidence: null as number | null,
          scores: null as Record<string, number> | null,
          unscored: undefined as string | undefined,
          ms: Date.now() - started,
          model: cfg.model,
        };
      }
      const letter = parseLetter(content, labels.length);
      if (!letter) {
        last = "upstream malformed_response";
        if (attempt < 2) await new Promise((r) => setTimeout(r, 300 * 2 ** attempt + Math.random() * 200));
        continue;
      }
      const raw = scoresFrom(choice?.logprobs?.content?.[0]?.top_logprobs, labels.length);
      const idx = letter ? LETTERS.indexOf(letter) : -1;
      const label = idx >= 0 && idx < labels.length ? labels[idx] : labels[0];
      const scores =
        raw
          ? Object.fromEntries(
              Object.entries(raw).map(([l, v]) => [labels[LETTERS.indexOf(l)] ?? l, Number(v.toFixed(4))]),
            )
          : null;
      return {
        label,
        labels: undefined as string[] | undefined,
        confidence: scores ? scores[label] : null,
        scores,
        unscored: undefined as string | undefined,
        ms: Date.now() - started,
        model: cfg.model,
      };
    }
    const kind = providerError ? errorKind(payload?.error) : malformed ? "malformed_response" : "provider_error";
    last = `upstream ${res.status}: ${kind}`;
    if (!retryableModelFailure(res.status, res.ok && (providerError || malformed)) || attempt >= 2) break;
    await new Promise((r) => setTimeout(r, 300 * 2 ** attempt + Math.random() * 200));
  }
  throw new Error(last);
}

/** Walk the tier's chain; the first model that answers wins. */
async function runChain(
  env: Env,
  input: string,
  labels: string[],
  tier: Tier,
  instructions?: string,
  multi?: MultiOpts,
  meter?: Meter,
) {
  let last: unknown;
  for (const cfg of TIERS[tier].chain) {
    try {
      return await callModel(env, cfg, input, labels, instructions, multi, meter);
    } catch (e) {
      if (e instanceof SpendingError || e instanceof ProviderRestriction) throw e;
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error("all models failed");
}

/**
 * Asked to pick from fifty categories at once, a small model returns the ten
 * most *salient* rather than every one that *applies* — it dropped topics the
 * text names outright. Splitting the label set into small groups turns one hard
 * judgement into several easy ones, and the groups run concurrently so the wall
 * clock stays close to a single call.
 */
const MULTI_CHUNK = 12;

async function classifyOne(
  env: Env,
  input: string,
  labels: string[],
  tier: Tier,
  instructions?: string,
  multi?: MultiOpts,
  meter?: Meter,
) {
  if (!multi || labels.length <= MULTI_CHUNK) {
    return runChain(env, input, labels, tier, instructions, multi, meter);
  }

  const groups = Math.ceil(labels.length / MULTI_CHUNK);
  const size = Math.ceil(labels.length / groups);
  const chunks: string[][] = [];
  for (let i = 0; i < labels.length; i += size) chunks.push(labels.slice(i, i + size));

  const started = Date.now();
  // No per-chunk cap: a chunk cannot know what the others found.
  // Every chunk shares the request's meter. Wait for all admitted calls before
  // propagating a failure so settlement cannot run ahead of sibling usage.
  const completed = await Promise.allSettled(
    chunks.map((chunk) => runChain(env, input, chunk, "fast", instructions, {}, meter)),
  );
  const parts = completed.map((part) => {
    if (part.status === "rejected") throw part.reason;
    return part.value;
  });

  const hit = new Set<string>();
  for (const part of parts) for (const l of part.labels ?? []) hit.add(l);
  let picked = labels.filter((l) => hit.has(l));

  // A chunk cannot see its competition, so it over-selects: the sweep buys
  // recall and spends precision. One more pass over just the survivors gets the
  // precision back, because now every candidate is in view at once and they can
  // be judged against each other.
  // A chunk cannot see its competition, so the sweep buys recall and spends
  // precision. One pass over just the survivors gets the precision back, with
  // every candidate finally in view at once.
  //
  // On a 7-case set this pass moved fast-tier F1 from 0.761 to 0.800. Judging
  // each survivor alone as a yes/no question was tried and scored worse (0.612)
  // — isolating a label throws away the comparison that makes the call.
  //
  // When the caller asks for the smart tier, only this pass uses it. The sweep
  // stays on the cheap model: verifying is where judgement pays, and the split
  // measured the same as running smart throughout (0.876 vs 0.879) in a little
  // over half the time.
  if (picked.length > 2) {
    try {
      const verified = await runChain(env, input, picked, tier, instructions, {
        max: multi.max,
      }, meter);
      const keep = new Set(verified.labels ?? []);
      const narrowed = picked.filter((l) => keep.has(l));
      picked = narrowed;
    } catch (error) {
      if (error instanceof ProviderRestriction) throw error;
      // Verification is an improvement, not a requirement; keep the sweep.
    }
  }
  if (multi.max && picked.length > multi.max) picked = picked.slice(0, multi.max);

  return {
    label: picked[0] ?? "",
    labels: picked,
    confidence: null as number | null,
    scores: null as Record<string, number> | null,
    unscored: undefined as string | undefined,
    ms: Date.now() - started,
    model: parts[0]?.model ?? "",
  };
}

type Result = {
  label: string;
  labels?: string[];
  confidence: number | null;
  scores: Record<string, number> | null;
  unscored?: string;
  ms: number;
  model: string;
  escalated?: true;
};

/**
 * Uncertainty is only measurable on the choice-confidence scale: an escalated
 * answer was below ESCALATE_BELOW before it was re-asked, and a null
 * confidence means "no comparable estimate" (multi-label, unscored fallback),
 * not "uncertain" — a multi-label answer with every noul near zero is a
 * confident "none apply".
 */
export function countUncertain(results: readonly Pick<Result, "confidence" | "escalated">[]) {
  return results.filter((r) => r.escalated || (r.confidence !== null && r.confidence < ESCALATE_BELOW)).length;
}

export function summarizeModels(results: readonly { model: string }[]) {
  const modelsUsed = [...new Set(results.map((result) => result.model).filter(Boolean))];
  return {
    model: modelsUsed.length > 1 ? "mixed" : modelsUsed[0] ?? "",
    modelsUsed,
  };
}

/** The LLM chain, one upstream call per input. Fallback for when Jev is unavailable. */
async function llmClassifyMany(
  env: Env,
  inputs: string[],
  labels: string[],
  tier: Tier,
  instructions?: string,
  multi?: MultiOpts,
  meter?: Meter,
): Promise<Result[]> {
  // Single-label past 26 labels has no letter to ride on: run the multi prompt
  // and keep its top pick, so the response shape the caller asked for holds.
  const asMulti = multi ?? (labels.length > MAX_LABELS_SINGLE ? { max: 1 } : undefined);
  const out: Result[] = new Array(inputs.length);
  let next = 0;
  const work = Array.from({ length: Math.min(4, inputs.length) }, async () => {
      while (next < inputs.length) {
        const i = next++;
        const r = await classifyOne(env, inputs[i], labels, tier, instructions, asMulti, meter);
        if (!multi && !r.label) throw new Error("upstream malformed_response");
        out[i] = multi ? r : { ...r, labels: undefined };
      }
    });
  if (meter?.beforeCall) {
    // Do not settle/refund while a sibling provider call is still running.
    const completed = await Promise.allSettled(work);
    const failure = completed.find((entry) => entry.status === "rejected");
    if (failure?.status === "rejected") throw failure.reason;
  } else await Promise.all(work);
  return out;
}

/**
 * Smart tier. Jev is right about as often as the reasoning model, but it also
 * knows when it is unsure, and that is where the reasoning model earns its
 * cost: only the answers below ESCALATE_BELOW are re-asked, in place.
 */
async function escalate(env: Env, inputs: string[], labels: string[], instructions: string | undefined, results: Result[], meter?: Meter) {
  const idx = results.flatMap((r, i) => (r.confidence !== null && r.confidence < ESCALATE_BELOW ? [i] : []));
  let failed = 0;
  let restricted = false;
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(8, idx.length) }, async () => {
      while (!restricted && next < idx.length) {
        const i = idx[next++];
        try {
          const r =
            labels.length > MAX_LABELS_SINGLE
              ? await runChain(env, inputs[i], labels, "smart", instructions, { max: 1 }, meter)
              : await runChain(env, inputs[i], labels, "smart", instructions, undefined, meter);
          if (r.label) results[i] = {
            ...results[i], label: r.label, model: r.model, escalated: true,
            // The first model's probabilities do not describe this answer,
            // even when the reasoning model happens to choose the same label.
            confidence: null, scores: null,
            unscored: "reasoning model does not return comparable probabilities",
          };
        } catch (e) {
          if (e instanceof ProviderRestriction) {
            restricted = true;
            return;
          }
          // The fast answer stands; it was uncertain, not absent. Say so in
          // the logs, because a chain that fails every time looks identical
          // to a batch that was simply confident.
          failed++;
          console.warn(`escalation failed: ${(e as Error).message}`);
        }
      }
    }),
  );
  if (restricted) throw new ProviderRestriction();
  return failed;
}

/**
 * `escalationFailed` counts smart-tier answers that could not reach the
 * reasoning model, so the response can say so instead of quietly returning
 * fast-tier answers under a smart-tier label.
 */
type LayaRequestTiming = LayaTiming & { runMs?: number };
type LayaRun = Promise<Awaited<ReturnType<typeof runLaya>>>;

function startLaya(env: Env, plan: LayaPlan, meter: Meter | undefined, timing: LayaRequestTiming | undefined, signal?: AbortSignal): LayaRun {
  const started = performance.now();
  const keys = jevKeys(env, meter?.synthetic);
  if (!keys?.beam) return Promise.reject(new LayaError("Laya trial is currently unavailable", 503));
  return runLaya(env, keys, plan, meter, timing, signal).finally(() => {
    if (timing) timing.runMs = performance.now() - started;
  });
}

async function classifyMany(
  env: Env,
  inputs: string[],
  labels: string[],
  tier: Tier,
  instructions?: string,
  multi?: MultiOpts,
  meter?: Meter,
  layaPlan?: LayaPlan,
  layaTiming?: LayaRequestTiming,
  layaRun?: LayaRun,
  backend: Backend = JEV_BACKEND,
  longContext = false,
): Promise<{ results: Result[]; escalationFailed: number; fallbackDecisions: number }> {
  const keys = jevKeys(env, meter?.synthetic);
  if (keys || layaPlan) {
    const started = Date.now();
    let jev: Awaited<ReturnType<typeof jevClassify>> | null = null;
    try {
      if (layaPlan) {
        jev = await (layaRun ?? startLaya(env, layaPlan, meter, layaTiming));
      } else jev = longContext
        ? await classifyLongContext(keys!, inputs, labels, instructions, !!multi, meter!)
        : await jevClassify(keys!, inputs, labels, instructions, !!multi, meter, backend);
    } catch (e) {
      // A document too long for Jev is too long for the LLM chain as well: a
      // chunklaya failure is reported, never quietly answered by another model.
      if (e instanceof JevError && e.status === 451) throw new ProviderRestriction();
      if (meter?.pinJev || longContext || layaPlan || backend.id === "chunklaya" || e instanceof SpendingError || meter?.permit?.error) throw meter?.permit?.error ?? e;
      console.warn(`jev failed, falling back: ${(e as Error).message}`);
    }
    if (jev) {
      const ms = Date.now() - started;
      const results: Result[] = jev.map((r) => {
        if (multi) {
          let picked = labels
            .filter((l) => r.scores[l] >= MULTI_THRESHOLD)
            .sort((a, b) => r.scores[b] - r.scores[a]);
          if (multi.max) picked = picked.slice(0, multi.max);
          return {
            label: picked[0] ?? "",
            labels: picked,
            confidence: null,
            scores: r.scores,
            unscored: undefined,
            ms,
            model: r.model,
          };
        }
        return {
          label: r.label,
          confidence: r.confidence,
          scores: r.scores,
          unscored: undefined,
          ms,
          model: r.model,
        };
      });
      const escalationFailed =
        tier === "smart" && !multi ? await escalate(env, inputs, labels, instructions, results, meter) : 0;
      return { results, escalationFailed, fallbackDecisions: 0 };
    }
  }
  if (!meter?.permit && inputs.length > FALLBACK_MAX_INPUTS) {
    throw new Error(`batch classification is temporarily unavailable; send up to ${FALLBACK_MAX_INPUTS} inputs or retry shortly`);
  }
  if (meter?.pinJev) throw new Error("Pinned Jev is unavailable.");
  return { results: await llmClassifyMany(env, inputs, labels, tier, instructions, multi, meter), escalationFailed: 0, fallbackDecisions: inputs.length };
}

/** Keep each field independent, including smart escalation and the bounded LLM fallback. */
async function classifyMatrix(env: Env, inputs: string[], dimensions: Dimension[], batches: DimensionBatch[], tier: Tier, instructions: string | undefined, meter: Meter, layaPlan?: LayaPlan, layaTiming?: LayaRequestTiming, layaRun?: LayaRun, backend: Backend = JEV_BACKEND) {
  const started = Date.now();
  let jev: Awaited<ReturnType<typeof classifyDimensions>> | undefined;
  const keys = jevKeys(env, meter?.synthetic);
  if (layaPlan) {
    const flat = await (layaRun ?? startLaya(env, layaPlan, meter, layaTiming));
    jev = inputs.map((_, i) => flat.slice(i * dimensions.length, (i + 1) * dimensions.length));
  } else if (keys) {
    try { jev = await classifyDimensions(keys, batches, meter, backend); }
    catch (e) {
      if (e instanceof JevError && e.status === 451) throw new ProviderRestriction();
      if (meter.pinJev || backend.id === "chunklaya" || e instanceof SpendingError || meter.permit?.error) throw meter.permit?.error ?? e;
      console.warn(`dimensions Jev failed: ${(e as Error).message}`);
    }
  }
  if (!jev && meter.pinJev) throw new Error("Pinned Jev is unavailable.");
  if (!jev && !meter.permit && inputs.length * dimensions.length > FALLBACK_MAX_INPUTS) {
    throw new Error(`batch classification is temporarily unavailable; send up to ${FALLBACK_MAX_INPUTS} decisions or retry shortly`);
  }
  const results: Result[][] = inputs.map(() => []);
  let escalationFailed = 0;
  let fallbackDecisions = 0;
  // Sequential dimensions bound fallback/escalation concurrency across the entire request.
  for (const [d, dimension] of dimensions.entries()) {
    const criteria = dimensionInstructions(dimension, instructions);
    const column: Result[] = jev ? inputs.map((_, i) => ({
      ...jev[i][d], ms: Date.now() - started,
    })) : await llmClassifyMany(env, inputs, dimension.labels, tier, criteria, undefined, meter);
    if (!jev) fallbackDecisions += column.length;
    if (jev && tier === "smart") {
      escalationFailed += await escalate(env, inputs, dimension.labels, criteria, column, meter);
    }
    column.forEach((r, i) => { results[i][d] = r; });
  }
  return { results, escalationFailed, fallbackDecisions };
}

/**
 * Which kind of client called, as a low-cardinality family rather than the raw
 * User-Agent. Enough to tell one broken integration from broad traffic without
 * turning the dataset into a fingerprint of individual callers.
 */
function agentFamily(ua: string) {
  const s = ua.toLowerCase().trim();
  if (!s) return "none";
  if (s.startsWith("classify-cli/")) return "classify-cli";
  if (s.startsWith("mcp/")) return "mcp";
  if (s.startsWith("curl/")) return "curl";
  if (s.includes("python-requests") || s.includes("httpx") || s.includes("aiohttp") || s.startsWith("python-urllib"))
    return "python";
  if (s.includes("undici") || s.includes("axios") || s.includes("node-fetch") || s.includes("bun/")) return "node";
  if (s.includes("go-http-client")) return "go";
  if (s.includes("java") || s.includes("okhttp")) return "java";
  if (s.includes("bot") || s.includes("crawler") || s.includes("spider")) return "bot";
  if (s.includes("mozilla") || s.includes("safari")) return "browser";
  return "other";
}

/**
 * Collapse an upstream failure to a stable code. The raw message carries
 * provider ids and timings that would make every row unique; the dashboard
 * wants to know which *kind* of failure is happening and how often.
 */
function upstreamReason(msg: string): ErrorCode {
  const m = msg.toLowerCase();
  if (m.includes("typesafe")) {
    const code = m.match(/typesafe (\d{3})/);
    return code ? `typesafe_${Number(code[1])}` : "typesafe";
  }
  const openrouter = m.match(/\bupstream (\d{3})(?:\b|:)/);
  if (openrouter) return `openrouter_${Number(openrouter[1])}`;
  if (m.includes("all models failed")) return "chain_exhausted";
  if (m.includes("batch classification is temporarily unavailable")) return "batch_unavailable";
  if (m.includes("timeout") || m.includes("timed out")) return "timeout";
  return "upstream_other";
}

/**
 * Name a label set without putting its words in per-request analytics. The
 * separate registry can resolve successful classifiers for aggregate review.
 */
function classifierId(env: Env, labels: string[]) {
  return labelFingerprint(env, labels);
}

const LABEL_LIMITS = { rpm: 5_000, daily: 50_000 } as const;
const CLASSIFIER_TTL = 90 * 24 * 60 * 60;
const MAX_RECORDED_LABEL_CHARS = 4_000;

function configuredLabelLimit(value: string | undefined, fallback: number) {
  const parsed = value === undefined ? fallback : Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function labelLimitEnabled(env: Env) {
  return env.FREE_LABEL_RPM !== undefined || env.FREE_LABEL_DAILY !== undefined;
}

/**
 * One public classifier gets one quota, regardless of how many IPs carry it.
 * This is deliberately separate from per-IP admission: the existing limiter
 * object gives it the same atomic minute/day semantics without linking callers.
 */
async function limitClassifier(env: Env, fingerprint: string, cost: number, multiplier: number) {
  const rpm = configuredLabelLimit(env.FREE_LABEL_RPM, LABEL_LIMITS.rpm) * multiplier;
  const daily = configuredLabelLimit(env.FREE_LABEL_DAILY, LABEL_LIMITS.daily) * multiplier;
  const id = env.LIMITER.idFromName(`classifier:${fingerprint}`);
  const response = await env.LIMITER.get(id).fetch(
    `https://limiter/?limit=${rpm}&daily=${daily}&cost=${cost}`,
  );
  const result = await response.json() as { limited?: unknown; scope?: unknown; resetIn?: unknown; remaining?: unknown };
  if (!response.ok || typeof result.limited !== "boolean" ||
      typeof result.remaining !== "number" || !Number.isFinite(result.remaining) || result.remaining < 0 ||
      (result.limited && (!["day", "minute"].includes(String(result.scope)) ||
        typeof result.resetIn !== "number" || !Number.isFinite(result.resetIn) || result.resetIn <= 0)))
    throw new Error("Invalid classifier quota response");
  return {
    limited: result.limited,
    scope: result.scope === "day" ? "day" as const : "minute" as const,
    resetIn: typeof result.resetIn === "number" ? result.resetIn : 60,
    limit: result.scope === "day" ? daily : rpm,
    rpm,
    daily,
  };
}

type ClassifierRefusal = { message: string; status: number; code: ErrorCode; headers: Record<string, string> };

async function classifierRefusal(env: Env, sets: { labels: string[]; cost: number }[], multiplier = 1): Promise<ClassifierRefusal | null> {
  if (!labelLimitEnabled(env)) return null;
  try {
    const grouped = new Map<string, number>();
    for (const set of sets) {
      const fingerprint = await classifierId(env, set.labels);
      if (fingerprint) grouped.set(fingerprint, (grouped.get(fingerprint) ?? 0) + set.cost);
    }
    for (const [fingerprint, cost] of grouped) {
      const gate = await limitClassifier(env, fingerprint, cost, multiplier);
      if (gate.limited) return {
        status: 429, code: "label_set_limit",
        message: `The shared free allowance for this label set has reached ${gate.limit.toLocaleString("en-US")} classifications ${gate.scope === "day" ? "today" : "this minute"}. Use a funded workspace key for a separate allowance.`,
        headers: {
          "retry-after": String(Math.max(1, Math.ceil(gate.resetIn))),
          "ratelimit-limit": String(gate.limit), "ratelimit-remaining": "0",
          "ratelimit-policy": `${gate.rpm};w=60, ${gate.daily};w=86400`,
        },
      };
    }
    return null;
  } catch {
    return { status: 503, code: "label_set_unavailable", message: "Label-set admission is temporarily unavailable; retry with backoff.", headers: { "retry-after": "5" } };
  }
}

function retainedLabels(labels: string[]) {
  const normalized = [...new Set(labels
    .map((label) => label.trim().toLowerCase().replace(/\s+/g, " ")))]
    .sort();
  if (!normalized.length || normalized.some((label) => !label) || JSON.stringify(normalized).length > MAX_RECORDED_LABEL_CHARS)
    return null;
  return normalized;
}

async function rememberClassifier(env: Env, fingerprint: string, labels: string[]) {
  if (!fingerprint) return;
  const kept = retainedLabels(labels);
  if (!kept) return;
  const key = `cls:${fingerprint}`;
  const catalogKey = `clsn:${fingerprint}`;
  if (await env.STATS.get(catalogKey)) return;
  const existing = await env.STATS.get(key);
  if (existing) {
    let record: { labels?: unknown; firstSeen?: string } | null = null;
    try {
      record = JSON.parse(existing);
    } catch {
      // Legacy entries were timestamps; replace them on the next success.
    }
    if (Array.isArray(record?.labels) && record.labels.length && record.firstSeen) {
      const expiration = Math.floor(Date.parse(record.firstSeen) / 1000) + CLASSIFIER_TTL;
      if (Number.isFinite(expiration)) {
        if (expiration > Date.now() / 1000 + 60) await env.STATS.put(catalogKey, "1", { expiration });
        return;
      }
    }
  }
  await env.STATS.put(key, JSON.stringify({ labels: kept, firstSeen: new Date().toISOString() }), { expirationTtl: CLASSIFIER_TTL });
  await env.STATS.put(catalogKey, "1", { expirationTtl: CLASSIFIER_TTL });
}

/** Only enterprise credentials include arranged access to paid inference. */
async function hasEnterpriseAccess(req: Request, env: Env) {
  if (!env.ENTERPRISE_API_KEY) return false;
  const authorization = req.headers.get("authorization");
  if (!authorization) return false;
  const [scheme, token, extra] = authorization.trim().split(/\s+/);
  if (extra || scheme.toLowerCase() !== "bearer" || !token) return false;
  return secretEquals(token, env.ENTERPRISE_API_KEY);
}

export function record(env: Env, ctx: ExecutionContext, d: {
  tier: Tier;
  n: number;
  ms: number;
  labels: string[];
  ip: string;
  country: string;
  status: number;
  client: "public" | "enterprise";
  model: string;
  /** Upstream spend for this request, in USD. See cost.ts. */
  usd: number;
  /** Why this request failed, as a stable code; "" when it succeeded. */
  reason: string;
  /** Client family, from the User-Agent. See agentFamily(). */
  agent: string;
  /** Inputs the caller sent, even when validation rejected them. */
  attempted: number;
  /** Smart-tier answers that could not reach the reasoning model. */
  escalationFailed: number;
  escalated?: number;
  meter?: Meter;
  images?: number;
  modality?: "image" | "audio" | "video" | "pdf";
  mode?: "single" | "multi" | "dimensions";
  dimensions?: number;
  uncertain?: number;
  fallbackDecisions?: number;
  capability?: import("./capabilities").Capability;
}) {
  if (d.meter?.synthetic) return;
  // Hashing is async, so the write moved off the response path entirely. The
  // point is unchanged apart from the two columns that used to carry the
  // caller: blob2 is a label-set fingerprint, index1 a day-scoped pseudonym.
  // The label registry can resolve blob2; it cannot recover raw IPs or inputs.
  ctx.waitUntil(
    (async () => {
      const [caller, labels] = await Promise.all([callerId(env, d.ip), classifierId(env, d.labels)]);
      try {
        const usage = requestTokens(d.meter);
        env.AE?.writeDataPoint({
          blobs: [d.tier, labels, d.country, String(d.status), d.client, d.model, d.reason, d.agent, d.mode ?? "single", d.modality ?? (d.images ? "image" : "text"), usage.providers, d.capability ?? (d.meter?.longContext ? "long" : d.tier)],
          // double3 and blob7/blob8 were added after launch: rows written before
          // that read back as 0 and "", so cost and failure reasons are only
          // meaningful from that deploy forward.
          doubles: [d.n, d.ms, d.usd, d.attempted, d.escalationFailed, d.status === 200 ? d.attempted : 0, d.dimensions ?? 1, d.uncertain ?? 0, d.fallbackDecisions ?? 0, usage.input, usage.output, usage.known, d.images ?? 0, usage.calls, d.escalated ?? 0, Number(!!d.meter?.providerAuthError), Number(!!d.meter?.providerQuotaError)],
          indexes: [caller],
        });
      } catch {
        /* analytics must never break a request */
      }
      // Distinct classifier registry, for abuse review and the daily digest.
      // The registry has no caller or input fields; analytics shares its key.
      try {
        if (d.status === 200 && d.mode !== "dimensions") await rememberClassifier(env, labels, d.labels);
      } catch {
        /* ignore */
      }
    })(),
  );
}

/** Ask the IP or account Durable Object whether the batch fits. */
async function limited(env: Env, scope: Tier | "chat", ip: string, cost: number, multiplier = 1, timing?: QuotaTiming) {
  const { rpm, daily } = scope === "chat" ? CHAT_LIMITS : TIERS[scope];
  const limit = rpm * multiplier;
  try {
    const id = env.LIMITER.idFromName(`${scope}:${ip}`);
    const res = env.QUOTA_COORDINATOR_ENABLED === "true" && env.QUOTAS
      ? await admit({LIMITER:env.LIMITER, QUOTAS:env.QUOTAS}, ip,
        [{ scope, cost, limit, daily: daily * multiplier }], !!timing)
      : await env.LIMITER.get(id).fetch(
      `https://limiter/?limit=${limit}&daily=${daily * multiplier}&cost=${cost}${timing ? "&timing=1" : ""}`,
    );
    readQuotaTiming(res, timing);
    return (await res.json()) as {
      limited: boolean;
      remaining: number;
      scope?: "minute" | "day";
      resetIn?: number;
    };
  } catch {
    // Never fail closed because the limiter had a bad moment.
    return { limited: false, remaining: -1 };
  }
}

/** Trusted in-process context supplied only after account authorization/reservation. */
export type ClassificationExecution = {
  /** Already read and validated during workspace admission. Avoid copying a multi-MB state again. */
  longBody?: Record<string, unknown>;
  meter?: Meter;
  account?: { id: string; multiplier: number };
  viewer?: { signedIn: boolean };
  spending?: boolean;
  funded?: boolean;
  internal?: boolean;
};

const worker = {
  async fetch(req: Request, env: Env, ctx: ExecutionContext, execution?: ClassificationExecution): Promise<Response> {
    const endpoint = new URL(req.url).pathname.replace(/\/+$/, "");
    let internalEndpoint = false;
    let chatEndpoint = false;
    let mcpEndpoint = false;
    try {
      const decoded = decodeURIComponent(endpoint).replace(/^\/+/, "/");
      chatEndpoint = decoded === "/chat" || decoded === "/v1/chat";
      mcpEndpoint = MCP_PATHS.has(decoded.slice(1));
      internalEndpoint = !chatEndpoint && /^\/(?:v1\/)?(?:chat|skills)(?:\/|\.md$|$)/.test(decoded);
    } catch { /* Invalid routes are handled below. */ }
    if (internalEndpoint && !execution?.internal) {
      const credential = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
      if (!env.INTERNAL_API_KEY || !await secretEquals(credential, env.INTERNAL_API_KEY))
        return new Response("not found\n", { status: 404, headers: { "cache-control": "no-store" } });
      const response = await worker.fetch(await boundedRequest(req), env, ctx, { ...execution, spending: true, internal: true });
      const headers = new Headers(response.headers);
      headers.set("cache-control", "private, no-store");
      return new Response(response.body, { status: response.status, headers });
    }
    if (env.SPENDING_ENABLED === "true" && !execution?.spending && !chatEndpoint) {
      try {
        req = await boundedRequest(req);
        // MCP tools enter the spending wrapper through the classification request they forward.
        if (!mcpEndpoint) {
          const meter = execution?.meter ?? newMeter();
          const next = () => worker.fetch(req, env, ctx, { ...execution, meter, spending: true });
          if (execution?.funded) return await next();
          const credential = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
          const operator = !!env.AGENT_API_KEY && !!credential && await secretEquals(credential, env.AGENT_API_KEY);
          let trustedSmart = false;
          if (req.headers.has("authorization") && await hasEnterpriseAccess(req, env)) {
            const body = req.method === "POST" ? await req.clone().json().catch(() => undefined) as Record<string, unknown> | undefined : undefined;
            trustedSmart = readTier(req.method === "POST" ? body?.tier : new URL(req.url).searchParams.get("tier")) === "smart";
          }
          return await withFreeSpending(req, env, ctx, meter, next, { trustedSmart, operator });
        }
      } catch (error) {
        if (error instanceof SpendingError) return errorResponse(error);
        throw error;
      }
    }
    const workerStarted = performance.now();
    const account = execution?.account;
    const signedIn = execution?.viewer?.signedIn === true;
    if (account && (!account.id.trim() || !Number.isSafeInteger(account.multiplier) || account.multiplier < 1)) {
      throw new Error("Invalid internal classification account context");
    }
    const url = new URL(req.url);
    const ip = req.headers.get("cf-connecting-ip") ?? "anon";
    const country = (req as { cf?: { country?: string } }).cf?.country ?? "??";
    const partner = !account && await hasEnterpriseAccess(req, env);
    const operatorToken = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
    const enterprise = partner || (!account && !!env.AGENT_API_KEY && !!operatorToken && await secretEquals(operatorToken, env.AGENT_API_KEY));
    const client = enterprise ? "enterprise" : "public";
    const agent = agentFamily(req.headers.get("user-agent") ?? "");
    // One meter per request, read once by record(). Never a module global:
    // the isolate serves concurrent requests.
    const meter = execution?.meter ?? newMeter();

    // The pathname as the caller wrote it, and decoded for routing. A stray
    // "%" is not valid percent-encoding: decodeURIComponent throws on it, and
    // an uncaught throw here was a 500 for every scanner that sent one. It is
    // not a route, so it is a 404.
    const rawPath = url.pathname.replace(/^\/+/, "");
    let path: string;
    try {
      path = decodeURIComponent(rawPath);
    } catch {
      return notFound(req, url.origin);
    }
    if (req.method === "OPTIONS") {
      // The MCP transport names its own headers and methods in its preflight.
      if (MCP_PATHS.has(path)) return handleMcp(req, DOCS_MCP);
      return new Response(null, { status: 204, headers: CORS });
    }
    // Only the combined account application can authenticate and dispatch trace bodies.
    if (path === "v1/traces")
      return json({ code: "account_route_required", error: "Use the workspace API with a classifier_agent_ key." }, 400);
    // HEAD is GET without the body; crawlers and link checkers lean on it.
    if (req.method === "HEAD") {
      const r = await worker.fetch(new Request(req.url, { method: "GET", headers: req.headers }), env, ctx, execution);
      return new Response(null, { status: r.status, headers: r.headers });
    }

    // GET /?labels=a,b&text=... is a classification, not the front page. See query.ts.
    const classifyByQuery = req.method === "GET" && hasClassifyQuery(url);
    // Browsers announce text/html; curl sends */* and agents ask for text or
    // markdown. Only the first gets the rendered page — `curl classifier.dev`
    // prints exactly what it always did. ?format=text opts out by hand.
    const accept = req.headers.get("accept") ?? "";
    const wantsHtml =
      req.method === "GET" &&
      url.searchParams.get("format") !== "text" &&
      (url.searchParams.get("format") === "html" || /\btext\/html\b/.test(accept));
    // Agents that ask for Markdown get the same document with Markdown headings.
    const wantsMarkdown =
      req.method === "GET" && (url.searchParams.get("format") === "markdown" || /\btext\/markdown\b/.test(accept));
    const origin = url.origin;
    // The operator dashboard. Returns null for every other path.
    const admin = await adminResponse(req, env, path, ip);
    if (admin) return admin;

    // ---- MCP -----------------------------------------------------------------
    // Tools call the API through the same front door as everyone else, so the
    // limits, the metering and the logging are identical; only the client
    // family differs.
    const mcpClassify: ClassifyFn = async (body, original) => {
      if (chatEndpoint && readTier(body.tier) === "smart")
        return { status: 403, body: { error: SMART_PAYMENT_MESSAGE, code: "smart_requires_paid" } };
      if (chatEndpoint && (body.share_data === true || original.headers.get("x-classifier-share-data") === "true"))
        return { status: 400, body: { error: "The chat assistant cannot opt in to training-data sharing. Send an explicit API request instead.", code: "bad_share_data" } };
      const headers: Record<string, string> = {
        "content-type": "application/json",
        "user-agent": `mcp/1.0 (${original.headers.get("user-agent") ?? "unknown client"})`,
        "cf-connecting-ip": ip,
      };
      const share = original.headers.get("x-classifier-share-data");
      if (share !== null) headers["x-classifier-share-data"] = share;
      const auth = original.headers.get("authorization");
      if (auth) headers.authorization = auth;
      const idempotencyKey = original.headers.get("idempotency-key");
      if (idempotencyKey !== null) headers["idempotency-key"] = idempotencyKey;
      const r = await worker.fetch(new Request(`${origin}/${API_VERSION}/classify`, { method: "POST", headers, body: JSON.stringify(chatEndpoint ? { ...body, share_data: false } : body) }), env, ctx, execution);
      const parsed = (await r.json().catch(() => ({ error: `HTTP ${r.status}`, code: `http_${r.status}` }))) as Record<string, unknown>;
      const sharingState = r.headers.get("x-classifier-data-sharing");
      if (sharingState) parsed.data_sharing = sharingState;
      return { status: r.status, body: parsed };
    };
    if (MCP_PATHS.has(path)) {
      return handleMcp(req, path === "mcp/docs" ? DOCS_MCP : productServer(mcpClassify));
    }

    // ---- chat --------------------------------------------------------------
    // The sidebar's assistant: a model holding the product MCP server as its
    // tools. The conversation arrives whole and leaves as a stream; nothing in
    // it is kept. Chat has its own per-IP quota.
    if (path === `${API_VERSION}/chat`) {
      if (req.method !== "POST") return json({ error: "POST a JSON body with messages", code: "method_not_allowed" }, 405, { allow: "POST, OPTIONS" });
      const rejected = (outcome: ChatOutcome, response: Response) => {
        ctx.waitUntil(recordChat(env, ip, outcome, chatStats()));
        return response;
      };
      if (!env.OPENROUTER_API_KEY) return rejected("unavailable", json({ error: "chat is not configured", code: "chat_unavailable" }, 503));
      let messages;
      try {
        messages = parseMessages((await readJsonObject(await boundedRequest(req))).messages);
      } catch (e) {
        if (e instanceof SpendingError) return rejected("invalid_request", errorResponse(e));
        return rejected("invalid_request", json({ error: (e as Error).message, code: "invalid_request" }, 400));
      }
      const gate = await limited(env, "chat", ip, 1);
      if (gate.limited) {
        return rejected("rate_limited", json({ error: `Chat limit reached; try again in ${gate.resetIn ?? 60}s`, code: "rate_limited" }, 429, {
          "retry-after": String(gate.resetIn ?? 60),
        }));
      }
      // The assistant classifies on the service's own key, so a visitor who
      // has spent their public quota can still watch it work; the per-turn
      // gate above and the per-call cap in chat.ts bound what a turn can cost.
      const asService = new Request(req.url, {
        headers: env.ENTERPRISE_API_KEY
          ? { "user-agent": req.headers.get("user-agent") ?? "", authorization: `Bearer ${env.ENTERPRISE_API_KEY}` }
          : req.headers,
      });
      return new Response(chatStream({ key: env.OPENROUTER_API_KEY, webKey: env.CONTEXT_API_KEY, server: productServer(mcpClassify), req: asService, messages, onFinish: (outcome, stats) => recordChat(env, ip, outcome, stats), waitUntil: (promise) => ctx.waitUntil(promise) }), {
        headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", ...CORS, ...SECURITY },
      });
    }

    // ---- discovery documents -------------------------------------------------
    // Each card lives where the Server Card extension reserves it, next to its
    // endpoint, and at the .well-known path everything here has linked since.
    if (path === "mcp/server-card" || path === ".well-known/mcp/server-card.json") {
      return serverCardResponse(req, serverCard(origin, PRODUCT_MCP_STATIC, DOCS_MCP));
    }
    if (path === "mcp/docs/server-card" || path === ".well-known/mcp/docs-server-card.json") {
      return serverCardResponse(req, docsServerCard(origin, DOCS_MCP));
    }
    if (path === ".well-known/ard.json" || path === ".well-known/ai-catalog.json") {
      // One catalog, two names: ARD's, and the AI Catalog media type the MCP
      // discovery draft has clients ask for at ai-catalog.json.
      const type = path.endsWith("ai-catalog.json") ? AI_CATALOG_TYPE : "application/json; charset=utf-8";
      return json(ardCatalog(origin, PRODUCT_MCP_STATIC, DOCS_MCP), 200, { ...CACHE_HOUR, "content-type": type });
    }
    if (path === ".well-known/agent-card.json" || path === ".well-known/agent.json") return json(agentCard(origin, PRODUCT_MCP_STATIC), 200, CACHE_HOUR);
    if (path === ".well-known/api-catalog") {
      return new Response(JSON.stringify(apiCatalog(origin), null, 2), {
        headers: { "content-type": API_CATALOG_TYPE, ...CORS, ...SECURITY, ...CACHE_HOUR },
      });
    }
    if (path === ".well-known/oauth-protected-resource") return json(oauthProtectedResource(origin), 200, CACHE_HOUR);
    if (path === "sitemap.xml") {
      return new Response(sitemapXml(origin), { headers: { "content-type": "application/xml; charset=utf-8", ...CORS, ...SECURITY, ...CACHE_HOUR } });
    }
    if (path === ".well-known/mcp-registry-auth") return text(MCP_REGISTRY_AUTH + "\n", 200, CACHE_HOUR);
    if (path === ".well-known/openai-apps-challenge") {
      // Domain verification for the ChatGPT plugin directory: the token must be the whole body.
      const token = (env.OPENAI_APPS_CHALLENGE ?? "").trim();
      return token ? text(token, 200, { "cache-control": "no-store" }) : notFound(req, origin);
    }
    if (path === ".well-known/security.txt" || path === "security.txt") {
      return text(securityTxt(origin), 200, CACHE_HOUR);
    }
    if (path === "internal/uptime") return receiveCheck(req, env);
    if (["status", "status.md", "v1/status"].includes(path)) {
      if (req.method !== "GET") return json({ error: "Use GET to read service status" }, 405, { allow: "GET, HEAD, OPTIONS" });
      const key = new Request(`${origin}/v1/status`);
      const cache = typeof caches === "undefined" ? undefined : (caches as CacheStorage & { default: Cache }).default;
      const held = await cache?.match(key).catch(() => undefined);
      const snapshot = held ? await held.json() as StatusSnapshot : await readStatus(env);
      if (!held && cache) ctx.waitUntil(cache.put(key, json(snapshot, 200, { "cache-control": "public, max-age=60" })).catch(() => {}));
      const headers = { "cache-control": "no-cache" };
      if (path === "v1/status") return json(snapshot, 200, headers);
      const representationHeaders = { ...headers, vary: "accept, user-agent, cookie" };
      if (path.endsWith(".md") || wantsMarkdown) return markdown(statusText(snapshot), 200, representationHeaders);
      if (wantsHtml) return html(statusHtml(snapshot, signedIn), 200, representationHeaders, origin);
      return text(statusText(snapshot), 200, representationHeaders);
    }
    if (req.method === "GET" && (path === "v1/health" || path === "health")) {
      const base = { ok: true, service: "classifier.dev", version: API_VERSION, time: new Date().toISOString(), docs: `${origin}/developers` };
      const verbose = url.searchParams.get("verbose") === "true" || url.searchParams.get("verbose") === "1";
      return json(
        verbose ? {
          ...base,
          limits: {
            fast: { per_minute: TIERS.fast.rpm, per_day: TIERS.fast.daily },
            smart: {
              per_minute: TIERS.smart.rpm * BILLING_PLANS.pro.rateLimitMultiplier,
              per_day: TIERS.smart.daily * BILLING_PLANS.pro.rateLimitMultiplier,
              scope: "pro_workspace", paid_access_required: true,
            },
          },
          models: { fast: "jev (TypeSafe)", smart: `jev + ${TIERS.smart.chain[0].model}` },
        } : base,
        200,
        { "cache-control": "no-store", ...(env.WORKER_REVISION && { "x-classifier-revision": env.WORKER_REVISION }) },
      );
    }
    // The official TypeSafe clients can point their base URL at classifier.dev
    // without changing the request or response contract. Their Authorization
    // value only satisfies the SDK's local non-empty-key check; it is never
    // forwarded. The service credential is the sole credential sent upstream.
    if (path === "v1/systemone" || path === "v1/models") {
      if (env.SPENDING_ENABLED === "true" && req.method !== (path === "v1/systemone" ? "POST" : "GET"))
        return json({ error: "Method not allowed", code: "method_not_allowed" }, 405);
      const hasBody = req.method !== "GET" && req.method !== "HEAD";
      let body = hasBody && !execution?.longBody ? await req.text() : undefined;
      let sdkBody: Record<string, unknown> | undefined;
      let sharing = false;
      let sharingChoice: boolean | undefined;
      if (path === "v1/systemone" && req.method === "POST") {
        try {
          const parsed = execution?.longBody ?? JSON.parse(body ?? "");
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) sdkBody = parsed;
        } catch { /* Provider validation handles malformed JSON. */ }
        if (isMediaRequest(sdkBody) && !execution?.funded && !partner && !execution?.internal)
          return json({ code: "media_payment_required", error: "Media classification requires a funded workspace key." }, 402);
        if (isClassifierLong(sdkBody)) {
          if (!classifierLongEnabled(env)) return json({ code: "classifier_long_unavailable", error: "Classifier Long is not enabled." }, 503);
          if (!account || !execution?.funded || !execution.longBody)
            return json({ code: "long_context_payment_required", error: "Classifier Long requires a funded workspace key." }, 402);
        }
        try {
          sharingChoice = sharingPreference(req, sdkBody);
          sharing = !isClassifierLong(sdkBody) && !usesHostedMedia(sdkBody, env) && !isImageRequest(sdkBody) && !isJevomniRequest(sdkBody) && (sharingChoice ?? !!env.TRAINING_DATA);
          requireSharingStorage(env, sharing);
        } catch (error) {
          if (error instanceof SharingError) return json({ error: error.message, code: error.code }, error.status);
          throw error;
        }
        if (sdkBody && Object.hasOwn(sdkBody, "share_data")) {
          delete sdkBody.share_data;
          if (!execution?.longBody) body = JSON.stringify(sdkBody);
        }
      }
      const long = isClassifierLong(sdkBody);
      const decisions = path === "v1/systemone" && req.method === "POST"
        ? long ? Object.keys(sdkBody!.questions as object).length : typeSafeDecisionCount(body ?? "")
        : 0;
      const labelSets = decisions && !long ? typeSafeLabelSets(body ?? "") : [];
      const sdkStarted = Date.now();
      const file = Array.isArray(sdkBody?.media) ? sdkBody.media[0] : sdkBody?.media;
      const modality = typeof file === "string" ? file.startsWith("data:audio/") ? "audio"
        : file.startsWith("data:video/") ? "video" : file.startsWith("data:image/") ? "image" : file.startsWith("data:application/pdf;") ? "pdf" : undefined : undefined;
      const imageCount = Array.isArray(sdkBody?.images) ? sdkBody.images.length : Number(modality === "image");
      let unsupported: ReturnType<typeof unsupportedSystemOneInput> = null;
      if (decisions) {
        try { unsupported = unsupportedSystemOneInput(JSON.parse(body ?? ""), !!env.GEMINI_DECISION_API_KEY || imajevEnabled(env)); } catch {}
      }
      const sdkRecord = (status: number, reason = "") => {
        if (path !== "v1/systemone" || req.method !== "POST") return;
        record(env, ctx, {
          tier: "fast", n: status === 200 ? decisions : 0, ms: Date.now() - sdkStarted,
          labels: labelSets.length === 1 ? labelSets[0].labels : labelSets.map(set => JSON.stringify(set.labels)),
          mode: labelSets.length > 1 ? "dimensions" : "single",
          ip, country, client, status, model: meter.tokens.length ? [...new Set(meter.tokens.map(r => r.model))].sort().join(",") : usesHostedMedia(sdkBody, env) ? MEDIA_MODEL : isJevomniRequest(sdkBody) ? JEVOMNI_MODEL : isImageRequest(sdkBody) ? "imajev-4b" : "typesafe",
          capability: long ? "long" : modality ?? (imageCount ? "image" : "systemone"),
          meter, modality, images: imageCount, usd: meter.usd, reason, agent,
          attempted: decisions, escalationFailed: 0,
        });
      };
      if (unsupported) {
        sdkRecord(400, unsupported.code);
        return json(unsupported, 400);
      }
      const multiplier = (account?.multiplier ?? 1) * (sharing ? 2 : 1);
      const quotaOwner = account ? `account:${account.id}` : ip;
      const rpm = TIERS.fast.rpm * multiplier;
      const daily = TIERS.fast.daily * multiplier;
      let remaining = -1;
      let providerStarted = false;
      meter.onProviderAttempt = () => { providerStarted = true; };
      const hostedMedia = usesHostedMedia(sdkBody, env);
      const gpuDoor = hostedMedia ? mediaResponse : isJevomniRequest(sdkBody) ? jevomniResponse : isImageRequest(sdkBody) ? imajevResponse : undefined;
      const imageAbort = new AbortController();
      const imageRun = gpuDoor && !hostedMedia && execution?.funded
        ? gpuDoor(new Request(req.url, { signal: AbortSignal.any([req.signal, imageAbort.signal]) }), env, sdkBody!, meter)
          .then(response => ({ response }), error => ({ error }))
        : undefined;
      if (decisions && !enterprise) {
        const gate = await limited(env, "fast", quotaOwner, decisions, multiplier);
        remaining = gate.remaining;
        if (gate.limited) {
          imageAbort.abort();
          await imageRun;
          const retryAfter = gate.resetIn ?? 60;
          sdkRecord(429, "rate_limit");
          return json(
            { error: `Rate limit reached; retry in ${retryAfter}s.${!long && !sharing && env.TRAINING_DATA ? ` ${SHARING_HINT}` : ""}` },
            429,
            {
              "retry-after": String(retryAfter),
              "ratelimit-limit": String(rpm),
              "ratelimit-remaining": "0",
              "ratelimit-policy": `${rpm};w=60, ${daily};w=86400`,
            },
          );
        }
      }

      if (decisions && !account && !enterprise && !execution?.internal) {
        const refusal = await classifierRefusal(env, labelSets, sharing ? 2 : 1);
        if (refusal) {
          sdkRecord(refusal.status, refusal.code);
          return json({ error: refusal.message + (!long && !sharing && env.TRAINING_DATA ? ` ${SHARING_HINT}` : ""), code: refusal.code }, refusal.status, refusal.headers);
        }
      }
      const sdkAdmissionMs = Date.now() - sdkStarted;
      let response: Response;
      try {
        const imageResult = await imageRun;
        if (imageResult && "error" in imageResult) throw imageResult.error;
        response = long ? await classifierLongResponse(req, env, sdkBody!, meter) : gpuDoor
          ? imageResult?.response ?? await gpuDoor(req, env, sdkBody!, meter)
          : await typeSafeCompatibleResponse(req, env.TYPESAFE_API_KEY, body, decisions ? meter : undefined);
      } catch (error) {
        if (error instanceof SpendingError) sdkRecord(error.status, error.code);
        else sdkRecord(502, "upstream_error");
        throw error;
      }
      if (path === "v1/models" && response.ok) {
        const headers = new Headers(response.headers);
        headers.delete("content-length");
        const catalog = await response.json() as { models: unknown[] };
        response = Response.json({ ...catalog, default_model: DEFAULT_MODEL, classifiers: CLASSIFIERS }, { headers });
      }
      if (path === "v1/models" && response.ok && classifierLongEnabled(env)) {
        const catalog = await response.clone().json() as { models?: { name: string }[] };
        if (Array.isArray(catalog.models) && !catalog.models.some(model => model.name === CLASSIFIER_LONG)) {
          const headers = new Headers(response.headers);
          headers.delete("content-length");
          response = Response.json({ ...catalog, models: [...catalog.models, {
            name: CLASSIFIER_LONG, description: "Long text and structured state with source excerpts. Funded workspaces only.", release_date: "2026-12-26",
          }] }, { headers });
        }
      }
      if (path === "v1/models" && response.ok && env.GEMINI_DECISION_API_KEY) {
        const catalog = await response.clone().json() as { models?: { name: string }[] };
        if (Array.isArray(catalog.models) && !catalog.models.some(model => model.name === MEDIA_MODEL)) {
          const headers = new Headers(response.headers);
          headers.delete("content-length");
          response = Response.json({ ...catalog, models: [...catalog.models, {
            name: MEDIA_MODEL, description: "Typed decisions over inline images, audio, video or PDFs.", release_date: "2026-12-26",
          }] }, { headers });
        }
      }
      if (path === "v1/models" && response.ok && !env.GEMINI_DECISION_API_KEY && imajevEnabled(env)) {
        const catalog = await response.clone().json() as { models?: { name: string }[] };
        if (Array.isArray(catalog.models) && !catalog.models.some(model => model.name === "imajev-4b")) {
          const headers = new Headers(response.headers);
          headers.delete("content-length");
          response = Response.json({ ...catalog, models: [...catalog.models, {
            name: "imajev-4b", description: "Typed image decisions with calibrated abstention; inline JPEG, PNG or WebP.", release_date: "2026-09-26",
          }] }, { headers });
        }
      }
      if (path === "v1/models" && response.ok && !env.GEMINI_DECISION_API_KEY && jevomniEnabled(env)) {
        const catalog = await response.clone().json() as { models?: { name: string }[] };
        if (Array.isArray(catalog.models) && !catalog.models.some(model => model.name === JEVOMNI_MODEL)) {
          const headers = new Headers(response.headers);
          headers.delete("content-length");
          response = Response.json({ ...catalog, models: [...catalog.models, {
            name: JEVOMNI_MODEL, description: "Typed decisions over text, an image, speech or a video clip; one media file per request.", release_date: "2026-10-13",
          }] }, { headers });
        }
      }
      sdkRecord(response.status, response.ok ? "" : `${hostedMedia ? "media" : isJevomniRequest(sdkBody) ? "jevomni" : isImageRequest(sdkBody) ? "imajev" : "typesafe"}_${response.status}`);
      const headers = new Headers(response.headers);
      if (gpuDoor) headers.append("server-timing", `quota;dur=${sdkAdmissionMs}`);
      headers.set("x-classifier-data-policy", long ? "Classifier Long requests are never saved for training." : SHARING_NOTICE);
      headers.set("x-classifier-data-sharing", "off");
      if (sharing && sdkBody && !usesHostedMedia(sdkBody, env) && !isImageRequest(sdkBody) && !isJevomniRequest(sdkBody) && decisions && providerStarted) headers.set("x-classifier-data-sharing", await saveTrainingData(env, {
        endpoint: "systemone", status: response.status,
        request: Object.fromEntries(["state", "questions", "model", "context", "config"].filter(key => Object.hasOwn(sdkBody!, key)).map(key => [key, sdkBody![key]])),
        response: await response.clone().json().catch(() => ({ error: "Non-JSON model response" })),
        usage: { provider_cost_usd: meter.usd, tokens: meter.tokens, ms: Date.now() - sdkStarted },
      }, sharingChoice === true ? "explicit" : "default"));
      // Own the browser policy at this boundary. An upstream credentialed CORS
      // header combined with our wildcard origin would make an otherwise valid
      // SDK response unreadable in browsers.
      for (const name of [
        "access-control-allow-credentials",
        "access-control-allow-headers",
        "access-control-allow-methods",
        "access-control-allow-origin",
        "access-control-expose-headers",
        "access-control-max-age",
      ]) headers.delete(name);
      for (const [name, value] of Object.entries({ ...CORS, ...SECURITY })) headers.set(name, value);
      if (decisions) {
        headers.set("ratelimit-limit", enterprise ? "unlimited" : String(rpm));
        headers.set("ratelimit-policy", enterprise ? "unlimited" : `${rpm};w=60, ${daily};w=86400`);
        if (remaining >= 0) headers.set("ratelimit-remaining", String(remaining));
      }
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }
    // .md twins for the machine-readable files, so appending .md to any URL works.
    if (path === "openapi.json.md") {
      const ops = Object.entries(OPENAPI.paths as Record<string, Record<string, { operationId?: string; summary?: string }>>).flatMap(([route, methods]) =>
        Object.entries(methods).map(([m, op]) => `- \`${m.toUpperCase()} ${route}\` — ${op.summary ?? op.operationId ?? ""}`),
      );
      return markdown(`# classifier.dev OpenAPI\n\nThe full specification is JSON at ${origin}/openapi.json (OpenAPI 3.1). Operations:\n\n${ops.join("\n")}\n\nFast requires no authentication. Smart requires paid access. Errors: \`{error, code}\`. Rate limits in \`RateLimit-*\` headers. Guide: ${origin}/developers\n`, 200, CACHE_HOUR);
    }
    if (path === "llms.txt.md") return markdown(LLMS_TXT, 200, CACHE_HOUR);
    if (path === "skill.md.md") return markdown(SKILL_MD, 200, CACHE_HOUR);
    if (path === "auth.md") return markdown(AUTH_MD, 200, CACHE_HOUR);
    if (path === "agents.md" || path === ".well-known/agents.md" || path === "agent-instructions.md") return markdown(AGENTS_MD, 200, CACHE_HOUR);
    if (path === "pricing.md") {
      return markdown(toMarkdown(PRICING, { title: "classifier.dev pricing", canonical: `${origin}/pricing`, description: PAGE_DOCS.pricing.desc }), 200, CACHE_HOUR);
    }
    if (req.method === "GET" && (path === "api" || path === "api/" || path === "agent.json")) return json(agentView(origin), 200, CACHE_HOUR);
    // The documentation as a paged list of sections: an agent that wants one
    // section at a time can walk it with a cursor instead of reading 30k chars.
    if (req.method === "GET" && path === "v1/docs") {
      const all = docSections();
      const limit = Math.min(Math.max(Math.trunc(Number(url.searchParams.get("limit")) || 10), 1), 50);
      const cursor = url.searchParams.get("cursor") ?? "";
      const q = (url.searchParams.get("q") ?? "").toLowerCase().trim();
      const pool = q ? all.filter((s) => `${s.doc} ${s.heading} ${s.text}`.toLowerCase().includes(q)) : all;
      const from = cursor ? pool.findIndex((s) => s.id === cursor) : 0;
      if (from < 0) return json({ error: "cursor does not belong to this documentation filter; omit it to start again", code: "bad_cursor" }, 400);
      const page = pool.slice(from, from + limit);
      const next = pool[from + limit]?.id ?? null;
      return json(
        {
          items: page,
          page_info: { limit, count: page.length, total: pool.length, has_more: next !== null, next_cursor: next },
          next: next ? `${origin}/v1/docs?limit=${limit}&cursor=${encodeURIComponent(next)}${q ? `&q=${encodeURIComponent(q)}` : ""}` : null,
        },
        200,
        CACHE_HOUR,
      );
    }
    // Sandbox URLs run real inference with normal authentication and billing.
    if (path === "v1/sandbox/classify" || path === "sandbox/classify") {
      const r = await worker.fetch(new Request(`${origin}/${API_VERSION}/classify`, req), env, ctx, execution);
      const h = new Headers(r.headers);
      h.set("x-sandbox", "true; identical to production; normal billing applies; request content is retained for training by default; opt out with share_data=false");
      return new Response(r.body, { status: r.status, headers: h });
    }

    // ---- the pages: text for curl, HTML for browsers, Markdown when asked ----
    const pageBase = path.replace(/\.md$/, "");
    const pageKey = pageBase === "docs" ? "developers" : pageBase;
    // A page is a page: anything that is not a shell tool, an HTTP library or an
    // agent gets the HTML even with Accept: */*. curl and friends keep the text.
    const uaLower = (req.headers.get("user-agent") ?? "").toLowerCase();
    const shellish = /curl|wget|httpie|python|node|undici|axios|go-http|java|okhttp|bun\/|deno|mcp\/|classify-cli/i.test(uaLower);
    const pageWantsHtml = wantsHtml || (req.method === "GET" && !wantsMarkdown && !shellish && url.searchParams.get("format") !== "text");
    if (req.method === "GET" && Object.hasOwn(PAGE_DOCS, pageKey)) {
      const pg = PAGE_DOCS[pageKey];
      const md = () => toMarkdown(pg.doc, { title: `classifier.dev ${pg.title}`, canonical: `${origin}/${pageKey}`, description: pg.desc });
      if (path.endsWith(".md") || wantsMarkdown) return markdown(md(), 200, CACHE_HOUR);
      if (pageWantsHtml) {
        if (pageKey === "models") return html(modelsPage(signedIn), 200, {}, origin);
        if (pageKey === "pricing") return html(pricingHtml(signedIn), 200, {}, origin);
        const heading = SITE_HEADINGS[pageKey] ?? pg.title;
        const page = { path: `/${pageKey}`, heading, title: pageKey === "about" ? heading : `${heading}, classifier.dev`, desc: pg.desc, doc: pg.doc, signedIn };
        return html(pageKey === "about" || pageKey === "contact" ? rowsPage(page) : docPage(page), 200, {}, origin);
      }
      return text(pg.doc, 200, { vary: "accept, user-agent", ...CACHE_HOUR });
    }

    // ---- the skills directory ---------------------------------------------
    // /skills is the page, /skills/{name} one skill and /skills/{name}.md its
    // raw text; /v1/skills is the JSON, and where a skill is submitted.
    if (path === skills.SKILLS_PATH || path === `${skills.SKILLS_PATH}.md`) {
      if (req.method !== "GET") return json({ error: `submit at POST /${skills.API_PATH}`, code: "not_found" }, 405, { allow: "GET" });
      const items = await skills.list(env);
      const dynamic = { "cache-control": "public, max-age=60", vary: "accept, user-agent" };
      if (path.endsWith(".md") || wantsMarkdown) return markdown(skills.skillsMarkdown(items, origin), 200, dynamic);
      if (pageWantsHtml) return html(skills.skillsHtml(items, signedIn), 200, dynamic, origin);
      return text(skills.skillsDoc(items), 200, dynamic);
    }
    const skillPage = req.method === "GET" && path.match(/^skills\/([a-z0-9-]{1,64})(\.md)?$/);
    if (skillPage) {
      const r = await skills.get(env, skillPage[1]);
      if (!r) return notFound(req, origin);
      const dynamic = { "cache-control": "public, max-age=300", vary: "accept, user-agent" };
      if (skillPage[2] || wantsMarkdown) {
        return new Response(r.content, { headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": 'inline; filename="SKILL.md"', ...dynamic, ...CORS, ...SECURITY } });
      }
      if (pageWantsHtml) return html(skills.skillHtml(r, signedIn), 200, dynamic, origin);
      return text(skills.skillDoc(r), 200, dynamic);
    }
    if (path === skills.API_PATH || path.startsWith(`${skills.API_PATH}/`)) {
      const slug = path.slice(skills.API_PATH.length + 1);
      if (req.method === "GET" && !slug) {
        const items = await skills.list(env);
        return json({ count: items.length, skills: items.map((s) => ({ ...s, url: `${origin}/${skills.SKILLS_PATH}/${s.slug}`, raw: `${origin}/${skills.SKILLS_PATH}/${s.slug}.md` })), submit: `POST ${origin}/${skills.API_PATH}`, page: `${origin}/${skills.SKILLS_PATH}` }, 200, { "cache-control": "public, max-age=60" });
      }
      if (req.method === "GET") {
        const r = await skills.get(env, slug);
        return r ? json(skills.skillJson(r, origin), 200, { "cache-control": "public, max-age=300" }) : json({ error: "no such skill", code: "not_found", list: `${origin}/${skills.API_PATH}` }, 404);
      }
      if (req.method === "DELETE" && slug) {
        // The operator's takedown, on the same key as the report preview. 404
        // without it, so the endpoint says nothing about itself.
        const given = (req.headers.get("authorization") ?? "").replace(/^[Bb]earer\s+/, "");
        if (!execution?.internal && (!env.REPORT_KEY || !given || !(await secretEquals(given, env.REPORT_KEY)))) return text("not found\n", 404);
        return (await skills.remove(env, slug)) ? json({ ok: true, removed: slug }) : json({ error: "no such skill", code: "not_found" }, 404);
      }
      if (req.method === "POST" && !slug) {
        let body: Record<string, unknown>;
        try {
          body = await readJsonObject(req);
        } catch {
          return json({ error: 'Body must be a JSON object such as {"skill": "<SKILL.md text>"}', code: "bad_json" }, 400);
        }
        const started = Date.now();
        try {
          const outcome = await skills.submit(env, ctx, body, ip, origin, meter, enterprise || internalEndpoint);
          const ms = Date.now() - started;
          if (outcome.accepted) {
            return json({ accepted: true, url: outcome.url, raw: `${outcome.url}.md`, skill: skills.skillJson(outcome.skill, origin), ms }, 201, { location: outcome.url, "cache-control": "no-store" });
          }
          return json({ ...outcome, ms, next: "Fix what the reasons name and submit again; nothing was stored." }, 200, { "cache-control": "no-store" });
        } catch (e) {
          if (e instanceof skills.Invalid) return json({ error: e.message, code: "skill_invalid" }, 400);
          if (e instanceof skills.Duplicate) return json({ error: e.message, code: "duplicate_skill", url: `${origin}/${skills.SKILLS_PATH}/${e.slug}` }, 409);
          if (e instanceof skills.OverBudget) return json({ error: e.message, code: e.scope === "hour" ? "rate_limit_hour" : "rate_limit_day" }, 429, { "retry-after": String(e.resetIn) });
          if (e instanceof skills.Unavailable) {
            console.warn(`skill review unavailable: ${e.message}`);
            return json({ error: "the review models are unavailable; nothing was stored, retry in a few minutes", code: "review_unavailable" }, 503, { "retry-after": "300" });
          }
          console.error(`skill review failed: ${(e as Error).message}`);
          return json({ error: "the review failed; nothing was stored", code: "internal" }, 500);
        }
      }
      return json({ error: "GET /v1/skills lists, POST /v1/skills submits, GET /v1/skills/{name} reads one", code: "not_found" }, slug && req.method === "POST" ? 404 : 405, { allow: "GET, POST" });
    }

    // ---- agent feedback, to the feedback.now protocol ----------------------
    // These sit above the classify fallback on purpose: GET /{labels}/{text}
    // would otherwise read /api/v1/policy as the label set "api".
    if (path === ".well-known/agent-feedback.json") return json(feedback.discovery(), 200, CACHE_HOUR);
    if (path === "api/v1/policy") return json(feedback.POLICY);

    if (path.startsWith("api/v1/")) {
      const readBody = async () => {
        try {
          return await readJsonObject(req);
        } catch {
          throw new feedback.Invalid("body must be a JSON object");
        }
      };
      try {
        if (path === "api/v1/feedback" && req.method === "POST") {
          const accepted = await feedback.submitFeedback(env, ctx, await readBody(), ip);
          const rid = (accepted as { receipt?: { id?: string } }).receipt?.id;
          return json(accepted, 202, rid ? { location: `${origin}/api/v1/receipts/${rid}` } : {});
        }
        if (path === "api/v1/observations" && req.method === "POST") {
          const accepted = await feedback.submitObservation(env, ctx, await readBody(), ip);
          const rid = (accepted as { receipt?: { id?: string } }).receipt?.id;
          return json(accepted, 202, rid ? { location: `${origin}/api/v1/receipts/${rid}` } : {});
        }
        const attach = path.match(/^api\/v1\/feedback\/([A-Za-z0-9_]+)\/attachments$/);
        if (attach && req.method === "POST") {
          return json(await feedback.addAttachments(env, attach[1], await readBody(), ip), 200);
        }
        const receipt = path.match(/^api\/v1\/receipts\/([A-Za-z0-9_]+)$/);
        if (receipt && req.method === "GET") {
          const found = await feedback.getReceipt(env, receipt[1]);
          return found ? json(found) : json({ error: "no such receipt", code: "not_found" }, 404);
        }
      } catch (e) {
        if (e instanceof feedback.Invalid) return json({ error: e.message, code: "invalid_submission" }, 400);
        console.error(`feedback failed: ${(e as Error).message}`);
        return json({ error: "could not record that submission", code: "internal" }, 500);
      }
      return json({ error: "no such endpoint", code: "not_found", discovery: "/.well-known/agent-feedback.json" }, 404);
    }
    if (path === newsletter.CONFIRM_PATH) {
      const privateHeaders = { "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow" };
      const form = (req.headers.get("content-type") ?? "").includes("form-");
      if (req.method !== "GET" && req.method !== "POST") return json({ error: "Use GET to preview or POST to confirm" }, 405, { ...privateHeaders, allow: "GET, POST" });
      const body = req.method === "GET" ? { token: url.searchParams.get("token") }
        : form ? await req.formData().then(data => Object.fromEntries(data)).catch(() => ({}))
        : await readJsonObject(req).catch(() => ({}));
      const token = (body as Record<string, unknown>).token;
      try {
        const claim = await newsletter.verifyToken(env, token);
        if (!claim) return req.method === "GET" || form
          ? html(newsletter.resultPage(false, "This confirmation link is invalid or expired. Subscribe again for a new link."), 400, privateHeaders, origin)
          : json({ error: "invalid or expired confirmation token; subscribe again" }, 400, privateHeaders);
        if (req.method === "GET") return html(newsletter.confirmationPage(token as string, claim.wants, claim.desiredLatencyMs), 200, privateHeaders, origin);
        const { email, wants, desiredLatencyMs } = claim;
        await newsletter.subscribe(env, email, form ? "form" : "api", wants, desiredLatencyMs);
        return form ? html(newsletter.resultPage(true, "Email confirmed. Your request has been recorded."), 200, privateHeaders, origin)
          : json({ ok: true, status: "confirmed", wants, ...(desiredLatencyMs !== null ? { desired_latency_ms: desiredLatencyMs } : {}) }, 200, privateHeaders);
      } catch {
        return req.method === "GET" || form
          ? html(newsletter.resultPage(false, "Could not confirm just now. Try this link again shortly."), 503, privateHeaders, origin)
          : json({ error: "could not confirm; retry shortly" }, 503, privateHeaders);
      }
    }
    if (path === newsletter.SUBSCRIBE_PATH) {
      if (req.method !== "POST") {
        return json(
          { error: "POST an email address to subscribe", example: { email: "you@example.com" } },
          405,
          { allow: "POST" },
        );
      }

      // A form post means a browser with no JavaScript, and it wants a page back.
      // A checkbox form repeats the `wants` field once per tick, which is why
      // it is read with getAll and not folded into an object.
      const form = (req.headers.get("content-type") ?? "").includes("form-");
      const body: Record<string, unknown> = form
        ? await req.formData().then((data) => ({
            email: data.get("email"),
            wants: data.getAll("wants"),
            desired_latency_ms: data.get("desired_latency_ms"),
          })).catch(() => ({}))
        : await readJsonObject(req).catch(() => ({}));
      const email = newsletter.normalise(body.email);
      const wants = newsletter.wanted(body.wants);
      const desiredLatencyMs = wants.includes(newsletter.FASTER_INFERENCE_KEY)
        ? newsletter.desiredLatency(body.desired_latency_ms)
        : null;

      if (!email) {
        return form
          ? html(newsletter.resultPage(false, "That does not look like an email address."), 400, {}, origin)
          : json({ error: "that does not look like an email address" }, 400);
      }
      if (wants.includes(newsletter.FASTER_INFERENCE_KEY) && desiredLatencyMs === null) {
        const message = `choose a desired latency from ${newsletter.MIN_DESIRED_LATENCY_MS} to ${newsletter.MAX_DESIRED_LATENCY_MS} ms`;
        return form ? html(newsletter.resultPage(false, message), 400, {}, origin) : json({ error: message }, 400);
      }

      // Enough to stop a script filling the table, loose enough that a shared
      // office address never notices. The IP gates the request and is not stored.
      const slow = await (async () => {
        try {
          const id = env.LIMITER.idFromName(`subscribe:${ip}`);
          const res = await env.LIMITER.get(id).fetch("https://limiter/?limit=5&daily=50&cost=1");
          return ((await res.json()) as { limited?: boolean }).limited === true;
        } catch {
          return false; // A limiter wobble must not eat a signup.
        }
      })();
      if (slow) {
        return form
          ? html(newsletter.resultPage(false, "That was a lot of signups. Try again in a minute."), 429, {}, origin)
          : json({ error: "too many signups from this address; try again in a minute" }, 429, {
              "retry-after": "60",
            });
      }

      try {
        const source = form ? "form" : "api";
        await newsletter.recordSubmission(env, email, source);
        try {
          await newsletter.requestConfirmation(env, email, wants, desiredLatencyMs);
        } finally {
          ctx.waitUntil(newsletter.notify(env, email, source, wants, desiredLatencyMs)
            .catch(() => console.error("subscription notification failed")));
        }
      } catch (e) {
        console.error(e instanceof newsletter.Unavailable ? e.message : "confirmation email failed");
        return form
          ? html(newsletter.resultPage(false, "Could not send confirmation just now. Try again shortly."), 503, {}, origin)
          : json({ error: "could not send confirmation; try again shortly" }, 503);
      }

      return form
        ? html(newsletter.resultPage(true, "Check your inbox to confirm your subscription."), 202, { "cache-control": "no-store" }, origin)
        : json({ ok: true, status: "pending_confirmation", wants, ...(desiredLatencyMs !== null ? { desired_latency_ms: desiredLatencyMs } : {}) }, 202, { "cache-control": "no-store" });
    }

    if (req.method === "GET" && !classifyByQuery && (path === "" || path === "index.html" || path === "index.md")) {
      const link = { link: LINKS(origin) };
      const wantsJson = /\bapplication\/json\b/.test(accept) && !wantsHtml;
      if (url.searchParams.get("mode") === "agent" || url.searchParams.get("format") === "json" || wantsJson) return json(agentView(origin), 200, link);
      // Crawlers that exist to read get the Markdown even when they say text/html.
      const ua = req.headers.get("user-agent") ?? "";
      const readerBot = /GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|Claude-User|Claude-SearchBot|anthropic-ai|PerplexityBot|Perplexity-User|Google-Extended|Applebot-Extended|DeepSeekBot|meta-externalagent/i.test(ua);
      if (path === "index.md" || wantsMarkdown || (readerBot && url.searchParams.get("format") !== "html")) {
        return markdown(toMarkdown(DOCS, { title: "classifier.dev", canonical: `${origin}/`, description: "Zero-shot text classification over plain HTTP. No API key, no account." }), 200, link);
      }
      if (UNFURLERS.test(req.headers.get("user-agent") ?? "")) {
        return html(unfurlHtml(), 200, { "cache-control": "public, max-age=3600", ...link });
      }
      if (wantsHtml) return html(siteHomeHtml({ signedIn }), 200, link, origin);
      return text(DOCS, 200, { vary: "accept, user-agent", ...link });
    }
    if (req.method === "GET" && path === "chat") {
      // The home page with its chat panel open.
      if (wantsHtml) return html(siteHomeHtml({ signedIn, chat: true }), 200, { link: LINKS(origin) }, origin);
      return text(`The chat is a page: open ${origin}/chat in a browser.\nAgents get the same tools at ${origin}/mcp; the chat itself is POST ${origin}/${API_VERSION}/chat with {"messages": [{"role": "user", "content": "..."}]} and answers as an event stream.\n`);
    }

    if (req.method === "GET" && (path === "benchmark" || path === "benchmark.md")) {
      if (url.searchParams.get("format") === "json" || (/\bapplication\/json\b/.test(accept) && !wantsHtml)) {
        return json({ ...VS_JEV, publicRuns, studies }, 200, { vary: "accept", ...CACHE_HOUR });
      }
      if (path === "benchmark.md" || wantsMarkdown) {
        return markdown(toMarkdown(BENCHMARK, { title: "classifier.dev benchmark", canonical: `${origin}/benchmark`, description: "Measured accuracy, calibration, cost and latency." }));
      }
      if (wantsHtml) return html(benchmarkPage(BENCHMARK, signedIn), 200, {}, origin);
      return text(BENCHMARK, 200, { vary: "accept" });
    }
    if (path === "robots.txt") return text(robotsTxt(origin), 200, CACHE_HOUR);
    // Machine-readable surfaces. /openapi.json is the conventional location;
    // /.well-known/ and /llms.txt are where agents increasingly look first.
    // Agent Skills discovery (RFC 8615). Lets `npx skills add https://classifier.dev`
    // install the skill straight from here, with no repository in the middle.
    // The legacy path is served too because the CLI falls back to it.
    if (
      path === ".well-known/agent-skills/index.json" ||
      path === ".well-known/skills/index.json"
    ) {
      // The index carries the digest of skill.md, so the two share one TTL.
      return json(await skillIndex(new URL(req.url).origin), 200, CACHE_HOUR);
    }
    if (path === "skill.md" || path === "SKILL.md") {
      return new Response(SKILL_MD, {
        headers: { "content-type": "text/markdown; charset=utf-8", ...CORS, ...SECURITY, ...CACHE_HOUR },
      });
    }
    if (path === "openapi.json" || path === ".well-known/openapi.json") {
      return json(OPENAPI, 200, { "cache-control": "public, max-age=3600" });
    }
    if (path === "llms.txt" || path === ".well-known/llms.txt") {
      return text(LLMS_TXT, 200, { "cache-control": "public, max-age=3600" });
    }
    // Preview the alert check on demand, without waiting a quarter hour.
    if (req.method === "GET" && path === "alerts") {
      const given = (req.headers.get("authorization") ?? "").replace(/^[Bb]earer\s+/, "");
      if (!env.REPORT_KEY || !given || !(await secretEquals(given, env.REPORT_KEY))) {
        return text("not found\n", 404);
      }
      try {
        return text(
          await runAlerts(env, {
            send: url.searchParams.get("send") === "1",
            demo: url.searchParams.get("demo") === "1",
          }),
        );
      } catch (e) {
        return text(`alerts failed: ${(e as Error).message}\n`, 500);
      }
    }

    // Preview the daily digest on demand (also proves the cron path works).
    if (req.method === "GET" && path === "report") {
      // The key goes in the header and nowhere else. A query string is copied
      // into access logs, into browser history and into the Referer header of
      // whatever the page links to next, so ?key= is not a way in any more.
      const given = (req.headers.get("authorization") ?? "").replace(/^[Bb]earer\s+/, "");
      if (!env.REPORT_KEY || !given || !(await secretEquals(given, env.REPORT_KEY))) {
        // 404, not 401: there is no reason to confirm the endpoint exists.
        return text("not found\n", 404);
      }
      const send = url.searchParams.get("send") === "1";
      try {
        const body = await dailyReport(env, { send, primaries: primaryModels() });
        return text(body);
      } catch (e) {
        return text(`report failed: ${(e as Error).message}\n`, 500);
      }
    }
    if (path === "favicon.svg" || path === "favicon.ico") {
      return new Response(FAVICON_SVG, {
        headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400", ...CORS },
      });
    }
    if (path === "og.png" || path === "og-v2.png" || path === "og-v3.png") {
      return new Response(null, {
        status: 302,
        headers: { location: "/site/public/brand/og.png", "cache-control": "public, max-age=86400", ...CORS },
      });
    }

    // Namespaces this service owns. Every route inside one is handled above,
    // so anything still here is a typo, and a typo deserves a 404 rather than
    // being read as a classification: GET /v1/classifyy is a misspelled
    // endpoint, not the label "v1" against the text "classifyy". RFC 8615
    // reserves /.well-known/ outright, which is why a scanner asking for
    // security.txt used to get "Provide at least 2 labels". A real label list
    // keeps its commas, so GET /v1,v2/some+text still classifies.
    // The one route inside /v1/ that is not handled above is the classify
    // endpoint itself: POST /v1/classify and its batch alias are the handler
    // below, reached by falling through, so the guard has to know them by
    // name or it 404s the documented endpoint and everything that self-fetches
    // it (the MCP tools, the sandbox alias).
    const CLASSIFY_ALIASES = new Set(["v1/classify", "v1/classify/batch"]);
    const classifyPath = CLASSIFY_ALIASES.has(path) ? "" : path;
    const RESERVED = new Set(["v1", "api", "mcp", "admin", ".well-known", skills.SKILLS_PATH]);
    if (classifyPath.includes("/") && RESERVED.has(classifyPath.slice(0, classifyPath.indexOf("/")))) {
      return notFound(req, origin);
    }

    if (!account && /^Bearer\s+classifier_agent_/i.test(req.headers.get("authorization") || "")) {
      return json({ error: "Account classification supports POST /v1/classify.", code: "account_route_required" }, 400,
        { "cache-control": "no-store" });
    }
    if (!enterprise && !account && !execution?.internal && req.headers.has("authorization")) {
      return json({ error: "Invalid API key. Create a workspace key at /app/keys.", code: "invalid_api_key" }, 401, { "cache-control": "no-store", "x-api-version": API_VERSION });
    }
    let sharing = false;
    let sharingChoice: boolean | undefined;
    let providerStarted = false;
    let multiplier = account?.multiplier ?? 1;
    const quotaOwner = account ? `account:${account.id}` : ip;
    const quotaScope = account ? "per account" : "per IP";
    const paid = (account?.multiplier ?? 1) > 1;
    const smartEligible = execution?.funded || partner || execution?.internal;

    // ---- gather params from either shape -----------------------------------
    let inputs: string[] = [];
    let labels: string[] = [];
    let tier: Tier = "fast";
    let selectedModel: "jev" | LayaModel | "chunklaya" = "jev";
    let longContext = false;
    let processing: Processing = "fast";
    let automaticProcessing = true;
    let layaPlan: LayaPlan | undefined;
    let layaRemaining = -1;
    let layaTiming: LayaRequestTiming | undefined;
    let regularQuotaMs = 0, layaQuotaMs = 0;
    const regularQuotaTiming: QuotaTiming = {}, laneQuotaTiming: QuotaTiming = {};
    let instructions: string | undefined;
    let multi: MultiOpts | undefined;
    let dimensions: Dimension[] | undefined;
    let dimensionBatches: DimensionBatch[] = [];
    let mode: "single" | "multi" | "dimensions" = "single";
    // JSON for every POST, and for a GET that asked with ?verbose=1 or Accept: application/json.
    let wantJson = req.method === "POST" || /\bapplication\/json\b/.test(accept);
    // Set for GET so a failed request can be answered with a URL that would have worked.
    let getReq: GetRequest | undefined;

    // Every API answer, success or not, says which version answered, how much
    // room is left (IETF RateLimit header fields), and echoes an idempotency
    // key if the caller sent one. Spending admission rejects duplicate work;
    // responses are not cached for replay.
    const apiHeaders = (remaining = -1): Record<string, string> => {
      const isLaya = selectedModel === "laya" || selectedModel === "kev";
      const quota = TIERS[smartEligible ? tier : "fast"];
      const limit = isLaya ? Math.min(LAYA_LIMITS[processing].rpm * (sharing ? 2 : 1), quota.rpm * multiplier) : quota.rpm * multiplier;
      const daily = isLaya ? Math.min(LAYA_LIMITS[processing].daily * (sharing ? 2 : 1), quota.daily * multiplier) : quota.daily * multiplier;
      const h: Record<string, string> = {
        "x-api-version": API_VERSION,
        "x-classifier-data-policy": SHARING_NOTICE,
        "x-classifier-data-sharing": "off",
        "ratelimit-limit": enterprise && !isLaya ? "unlimited" : String(limit),
        "ratelimit-policy": enterprise && !isLaya ? "unlimited" : `${limit};w=60, ${daily};w=86400`,
      };
      if (isLaya) h["x-classifier-processing"] = processing;
      if (layaRemaining >= 0) remaining = remaining < 0 ? layaRemaining : Math.min(remaining, layaRemaining);
      if (remaining >= 0) {
        h["ratelimit-remaining"] = String(remaining);
      }
      const idem = req.headers.get("idempotency-key");
      if (idem) h["idempotency-key"] = idem.slice(0, 255);
      return h;
    };
    const fail = async (msg: string, status: number, reason: ErrorCode, extra: Record<string, string> = {}, ms = 0, remaining = -1, more: Record<string, unknown> = {}) => {
      if (status === 429 && !sharing && env.TRAINING_DATA && ["rate_limit_minute", "rate_limit_day", "laya_rate_limit", "label_set_limit"].includes(reason)) msg += ` ${SHARING_HINT}`;
      if (!meter.synthetic) recordLongContext(env, meter.longContext, "error");
      record(env, ctx, { tier, n: 0, ms, labels, ip, country, status, client, model: selectedModel === "jev" ? "" : selectedModel === "chunklaya" ? CHUNKLAYA_BACKEND.model : layaModel(selectedModel),
        meter, usd: meter.usd, reason, agent, attempted: inputs.length, escalationFailed: 0, mode, dimensions: dimensions?.length ?? 0 });
      const headers = { ...apiHeaders(remaining), ...extra };
      if (sharing && providerStarted) headers["x-classifier-data-sharing"] = await saveTrainingData(env, {
        endpoint: "classify", status, request: trainingRequest(), response: { error: msg, code: reason },
        usage: { provider_cost_usd: meter.usd, tokens: meter.tokens, ms },
      }, sharingChoice === true ? "explicit" : "default");
      // A GET that was malformed gets back a URL that would have worked, in the spelling it used.
      const hint = status === 400 && getReq ? { usage: USAGE, try: suggest(origin, getReq) } : undefined;
      if (wantJson) return json({ error: msg, code: reason, ...hint, ...more }, status, headers);
      return text(`error: ${msg}\n` + (hint ? `usage: ${hint.usage}\ntry:   ${hint.try}\n` : "") + Object.entries(more).map(([k, v]) => `${k}: ${v}\n`).join(""), status, headers);
    };
    // How the labels read back in an error: enough to recognise, never the whole
    // text. Anything can be in the list at this point, so it is stringified first.
    const shown = (ls: unknown[]) =>
      ls.slice(0, 5).map((v) => { const l = typeof v === "string" ? v : JSON.stringify(v) ?? ""; return `"${l.length > 40 ? l.slice(0, 37) + "..." : l}"`; }).join(", ") + (ls.length > 5 ? ", ..." : "");
    /** true, "true", 1 and "1" all mean yes; a boolean field should not fail silently on a string. */
    const truthy = (v: unknown) => v === true || v === 1 || (typeof v === "string" && /^(1|true|yes|on)$/i.test(v.trim()));

    if (req.method === "POST") {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return fail("Body must be JSON. See https://classifier.dev", 400, "bad_json");
      }
      // JSON that is not an object (null, an array, a string) has no fields to
      // read; saying so beats the 500 that reading `.inputs` off null used to be.
      if (body === null || typeof body !== "object" || Array.isArray(body)) {
        return fail('Body must be a JSON object such as {"input":"...","labels":["a","b"]}. See https://classifier.dev', 400, "bad_json");
      }
      const b = body as Record<string, unknown>;
      meter.pinJev = b.provider_model === JEV_ACCOUNT_MODEL;
      try {
        sharingChoice = sharingPreference(req, b);
        sharing = sharingChoice ?? !!env.TRAINING_DATA;
        requireSharingStorage(env, sharing);
      } catch (error) {
        if (error instanceof SharingError) return fail(error.message, error.status, error.code);
        throw error;
      }
      multiplier *= sharing ? 2 : 1;
      if (Object.hasOwn(b, "url")) return fail("URL classification requires a funded workspace key. Use POST /v1/classify with Authorization: Bearer classifier_agent_...", 401, "invalid_api_key");
      if (b.model !== undefined && b.model !== "jev" && b.model !== "laya" && b.model !== "kev" && b.model !== "chunklaya")
        return fail('model must be "jev", "laya", "kev" or "chunklaya"', 400, "bad_model");
      // `processing` without a model still means Laya: it is the lane selector
      // for the Beam-hosted trial and Jev has no lanes.
      selectedModel = b.model === "laya" || b.model === "kev"
        ? (b.model as LayaModel)
        : b.model === "chunklaya" ? "chunklaya"
        : b.model === undefined && b.processing !== undefined ? "laya" : "jev";
      if (b.processing !== undefined && b.processing !== "fast" && b.processing !== "bulk")
        return fail('processing must be "fast" or "bulk"', 400, "bad_processing");
      processing = b.processing === "bulk" ? "bulk" : "fast";
      automaticProcessing = b.processing === undefined;
      if (Object.hasOwn(b, "dimensions")) mode = "dimensions";
      if (mode === "dimensions" && ["items", "inputs", "input"].filter((k) => Object.hasOwn(b, k)).length > 1) return fail("Use only one of items, inputs or input", 400, "bad_dimensions");
      if (mode === "dimensions" && Object.hasOwn(b, "items")) {
        if (!Array.isArray(b.items)) return fail("items must be an array of strings", 400, "bad_dimensions");
        b.inputs = b.items;
      }
      inputs = Array.isArray(b.inputs)
        ? (b.inputs as string[])
        : typeof b.inputs === "string"
          ? [b.inputs]
          : typeof b.input === "string"
            ? [b.input]
            : [];
      labels = Array.isArray(b.labels) ? (b.labels as string[]) : [];
      if (mode === "dimensions") {
        if (["labels", "multi", "max_labels"].some((k) => Object.hasOwn(b, k))) return fail("dimensions cannot be combined with labels, multi or max_labels", 400, "bad_dimensions");
        if (b.instructions !== undefined && (typeof b.instructions !== "string" || b.instructions.length > 4000)) return fail("instructions must be a string of at most 4,000 characters", 400, "bad_dimensions");
        try { dimensions = readDimensions(b.dimensions); }
        catch (e) { return fail((e as Error).message, 400, "bad_dimensions"); }
        // Fingerprint the whole configuration, including field names and rubrics, never store it.
        labels = [JSON.stringify(dimensions)];
      }
      const named = readTier(b.tier);
      if (named === null) return fail(`tier must be "fast" or "smart"; got ${JSON.stringify(b.tier).slice(0, 40)}`, 400, "bad_tier");
      tier = named;
      if (typeof b.instructions === "string") instructions = b.instructions;
      // A numeric string counts: "2" is a cap, not a request to be ignored.
      const maxRaw = typeof b.max_labels === "string" && b.max_labels.trim() ? Number(b.max_labels) : b.max_labels;
      if (truthy(b.multi) || typeof maxRaw === "number") {
        const max = typeof maxRaw === "number" && Number.isFinite(maxRaw) ? Math.floor(maxRaw) : undefined;
        multi = { max: max && max > 0 ? max : undefined };
      }
    } else {
      if (url.searchParams.has("model") || url.searchParams.has("processing")) return fail("Model and processing selection require POST /v1/classify", 400, "bad_model");
      try {
        sharingChoice = sharingPreference(req);
        sharing = sharingChoice ?? !!env.TRAINING_DATA;
        requireSharingStorage(env, sharing);
      } catch (error) {
        if (error instanceof SharingError) return fail(error.message, error.status, error.code);
        throw error;
      }
      multiplier *= sharing ? 2 : 1;
      // GET /{labels}/{text}, GET /?labels=a,b&text=..., or a mix of the two.
      // The path goes in undecoded so a %2C, %2F or %2B inside a label survives.
      getReq = readGet(CLASSIFY_ALIASES.has(path) ? "" : rawPath, url);
      if (getReq.nothing) return notFound(req, origin);
      labels = getReq.labels;
      inputs = [getReq.text];
      tier = getReq.tier;
      instructions = getReq.instructions;
      multi = getReq.multi;
      wantJson = getReq.verbose || wantJson;
      if (getReq.badTier !== undefined) return fail(`tier must be "fast" or "smart"; got ${JSON.stringify(getReq.badTier).slice(0, 40)}`, 400, "bad_tier");
    }

    if (tier === "smart" && !smartEligible)
      return fail(SMART_PAYMENT_MESSAGE, 403, "smart_requires_paid", { "cache-control": "no-store" });

    if (!inputs.length || !inputs[0]) {
      return fail(
        getReq && labels.length
          ? `No text to classify. Got ${labels.length} label${labels.length === 1 ? "" : "s"} (${shown(labels)}) and no text.`
          : "Provide text to classify. See https://classifier.dev",
        400,
        "no_input",
      );
    }
    if (inputs.length > MAX_INPUTS) return fail(`Maximum ${MAX_INPUTS} inputs per request`, 400, "too_many_inputs");
    if (!dimensions && labels.length < 2) {
      return fail(
        labels.length
          ? `Provide at least 2 labels; got ${labels.length} (${shown(labels)}).` + (getReq ? " Separate labels with commas." : "")
          : "Provide at least 2 labels; none given." + (getReq ? " Put them in ?labels=a,b or as the first path segment." : ""),
        400,
        "too_few_labels",
      );
    }
    if (labels.length > MAX_LABELS) return fail(`Maximum ${MAX_LABELS} labels`, 400, "too_many_labels");
    if (labels.some((l) => typeof l !== "string" || !l.trim())) return fail("Labels must be non-empty strings", 400, "empty_label");
    if (new Set(labels).size !== labels.length) return fail("Labels must be distinct", 400, "duplicate_labels");
    if (inputs.some((i) => typeof i !== "string" || !i.trim())) return fail("Inputs must be non-empty strings", 400, "empty_input");
    const longest = inputs.reduce((max, input) => Math.max(max, input.length), 0);
    longContext = selectedModel === "jev" && longest > MAX_CHARS;
    const chunklayaReady = env.CHUNKLAYA_ENABLED === "true" && !!jevKeys(env)?.chunklaya;
    if (longContext) {
      if (!execution?.funded && !partner && !execution?.internal)
        return fail("Long-context classification requires a funded workspace. Add funds or choose a paid plan at https://classifier.dev/pricing", 402, "long_context_payment_required");
      if (inputs.length > LONG_CONTEXT_MAX_INPUTS)
        return fail(`Long context accepts at most ${LONG_CONTEXT_MAX_INPUTS} inputs per request`, 400, "too_many_inputs");
      if (inputs.length * (dimensions?.length ?? (multi ? labels.length : 1)) > LONG_CONTEXT_MAX_DECISIONS)
        return fail(`Long context accepts at most ${LONG_CONTEXT_MAX_DECISIONS} decisions per request`, 400, "too_many_decisions");
      if (tier !== "fast") return fail('Long context uses Jev screening and final judgment; use tier "fast"', 400, "bad_tier");
      if ((instructions?.length ?? 0) > 4000 || (!dimensions && labels.some(label => label.length > 200)))
        return fail("Long-context instructions must fit 4,000 characters and each label 200 characters", 400, "long_context_input");
      let contextTokens: number;
      try { contextTokens = longContextInputTokens(inputs); }
      catch (error) {
        if (error instanceof LongContextError) return fail(error.message, error.status, error.code);
        throw error;
      }
      if (contextTokens > LONG_CONTEXT_MAX_TOKENS)
        return fail(`Long context accepts at most ${LONG_CONTEXT_MAX_TOKENS.toLocaleString("en-US")} original-context tokens per request`, 400, "long_context_too_large");
      meter.longContext = { contextTokens, documents: inputs.length, chunks: 0, screenedChunks: 0, eligibleChunks: 0,
        selectedChunks: 0, omittedChunks: 0, screeningInputTokens: 0, finalInputTokens: 0,
        screeningCalls: 0, finalCalls: 0, screeningMs: 0, finalMs: 0, tokenizer: "cl100k_base" };
      if (!jevKeys(env)?.typesafe && !jevKeys(env)?.gateway)
        return fail("Long-context classification is currently unavailable", 503, "long_context_unavailable");
    } else if (selectedModel === "chunklaya") {
      if (!chunklayaReady) return fail("Long-document classification is currently unavailable", 503, "chunklaya_unavailable", { "retry-after": "60" });
      if (longest > CHUNKLAYA_MAX_CHARS) return fail(`Each input must be at most ${CHUNKLAYA_MAX_CHARS.toLocaleString("en-US")} characters`, 400, "input_too_long");
      if (inputs.length > CHUNKLAYA_MAX_INPUTS) return fail(`Documents over ${MAX_CHARS.toLocaleString("en-US")} characters are classified at most ${CHUNKLAYA_MAX_INPUTS} per request`, 400, "too_many_inputs");
      // The reviewing model cannot read the document, so there is nothing to escalate to.
      if (tier === "smart") return fail(`tier "smart" is not available for documents over ${MAX_CHARS.toLocaleString("en-US")} characters; use fast`, 400, "bad_tier");
    } else if (longest > MAX_CHARS) return fail(`Each input must be at most ${MAX_CHARS.toLocaleString("en-US")} characters`, 400, "input_too_long");

    if (dimensions) {
      if (inputs.length * dimensions.length > MAX_DECISIONS) return fail(`Maximum ${MAX_DECISIONS} decisions (items × dimensions) per request`, 400, "too_many_decisions");
      try { if (!longContext && (selectedModel === "jev" || selectedModel === "chunklaya")) dimensionBatches = packDimensions(inputs, dimensions, instructions, selectedModel === "chunklaya" ? CHUNKLAYA_BACKEND.limits : undefined); }
      catch (e) { return fail((e as Error).message, 400, "dimension_context_too_large"); }
    } else mode = multi ? "multi" : "single";
    const decisions = inputs.length * (dimensions?.length ?? 1);
    if ((selectedModel === "laya" || selectedModel === "kev") && automaticProcessing) {
      processing = decisions > 1 || (!!multi && labels.length > LAYA_LIMITS.fast.questions) ? "bulk" : "fast";
    }
    if (selectedModel === "laya" || selectedModel === "kev") {
      if (!account && !req.headers.has("authorization")) layaTiming = {};
      if (env.LAYA_ENABLED !== "true") return fail("Laya trial is currently unavailable", 503, "laya_unavailable");
      try {
        layaPlan = planLaya(dimensions
          ? inputs.flatMap(input => dimensions!.map(d => ({ input, labels: d.labels, instructions: dimensionInstructions(d, instructions) })))
          : inputs.map(input => ({ input, labels, instructions, multi: !!multi })), processing, selectedModel as LayaModel, sharing ? 2 : 1);
      } catch (error) {
        if (error instanceof LayaError) return fail(error.message, error.status,
          error.status === 400 ? "laya_input" : error.scope === "day" ? "rate_limit_day" : error.status === 429 ? "laya_rate_limit" : "laya_unavailable",
          error.status === 400 ? {} : { "retry-after": String(error.retryAfter) });
        throw error;
      }
    }
    const rpm = TIERS[tier].rpm * multiplier;
    // Waiting cannot make a batch larger than the entire window fit.
    if (!enterprise && decisions > rpm) return fail(`Maximum ${rpm} ${dimensions ? "decisions" : "inputs"} per ${account ? "account" : "public"} ${tier} request; split the batch to fit the per-minute quota`, 400, dimensions ? "too_many_decisions" : "too_many_inputs");
    if (!account && !enterprise && !execution?.internal) {
      const refusal = await classifierRefusal(env, dimensions
        ? dimensions.map(dimension => ({ labels: dimension.labels, cost: inputs.length }))
        : [{ labels, cost: decisions }], sharing ? 2 : 1);
      if (refusal) return fail(refusal.message, refusal.status, refusal.code, refusal.headers);
    }
    const regularQuotaStarted = performance.now();
    const combinedQuota = !!layaPlan && env.QUOTA_COORDINATOR_ENABLED === "true" && !!env.QUOTAS;
    let layaRun: LayaRun | undefined;
    let layaAbort: AbortController | undefined;
    if (combinedQuota && !sharing && layaTiming && processing === "fast" && env.LAYA_FAST_ADMISSION) {
      try {
        const key = env.LIMITER.idFromName(`laya:fast:${quotaOwner}`).toString();
        const checks = await Promise.all(Array.from({length:layaPlan!.cost}, () => env.LAYA_FAST_ADMISSION!.limit({key})));
        if (checks.some(check => !check.success))
          return fail("Laya trial limit reached; retry after the window resets",429,"laya_rate_limit",{"retry-after":"1"});
      } catch {
        return fail("Laya admission control is temporarily unavailable",503,"laya_unavailable",{"retry-after":"1"});
      }
      layaAbort = new AbortController();
      layaRun = startLaya(env, layaPlan!, meter, layaTiming, layaAbort.signal);
      // Exact admission can still reject before this promise is awaited.
      void layaRun.catch(() => {});
    }
    let gate: AdmissionResult;
    if (combinedQuota) {
      const quotas: Omit<Quota,"id">[] = enterprise ? [] : [{scope:tier,cost:decisions,limit:rpm,daily:TIERS[tier].daily * multiplier}];
      quotas.push({scope:`laya:${processing}`,cost:layaPlan!.cost,limit:LAYA_LIMITS[processing].rpm * (sharing ? 2 : 1),daily:LAYA_LIMITS[processing].daily * (sharing ? 2 : 1)});
      try {
        // The coordinator returns stage timings without the diagnostic
        // storage.sync(); its output gate still preserves counter durability.
        const response = await admit({LIMITER:env.LIMITER,QUOTAS:env.QUOTAS!},quotaOwner,quotas,false);
        readQuotaTiming(response, layaTiming ? regularQuotaTiming : undefined);
        gate = await response.json() as AdmissionResult;
        if (typeof gate?.limited !== "boolean" || !Number.isFinite(gate.remaining) ||
          (gate.limited ? !["tier","lane"].includes(gate.limitedBy!) : !Number.isFinite(gate.laneRemaining)))
          throw new Error("Invalid quota admission response");
        if (gate.limited && gate.limitedBy === "lane") {
          layaAbort?.abort();
          return fail("Laya trial limit reached; retry after the window resets",429,
            gate.scope === "day" ? "rate_limit_day" : "laya_rate_limit", {"retry-after":String(gate.resetIn ?? 60)});
        }
        layaRemaining = gate.laneRemaining ?? -1;
      } catch {
        layaAbort?.abort();
        return fail("Laya admission control is temporarily unavailable",503,"laya_unavailable", {"retry-after":"1"});
      }
    } else gate = enterprise
      ? { limited: false, remaining: -1 }
      : await limited(env, tier, quotaOwner, decisions, multiplier, layaTiming ? regularQuotaTiming : undefined);
    regularQuotaMs = performance.now() - regularQuotaStarted;
    if (gate.limited) {
      layaAbort?.abort();
      const perDay = gate.scope === "day";
      // The moment someone runs out of room is the moment to say where more is.
      // A free caller is told the plan that lifts this exact limit and gets its
      // URL as a field an agent can act on; a Pro caller is already on it and
      // is pointed at the arrangement above it instead.
      const way = paid
        ? "For more, email contact@classifier.dev or see https://classifier.dev/pricing"
        : `See plans that lift this limit: https://classifier.dev/pricing`;
      return fail(
        perDay
          ? `Daily limit reached: ${TIERS[tier].daily * multiplier} ${tier} classifications ${quotaScope} per day. ${way}`
          : `Rate limit: ${rpm} ${tier} classifications/minute ${quotaScope}. ${way}`,
        429,
        perDay ? "rate_limit_day" : "rate_limit_minute",
        {
          "retry-after": String(gate.resetIn ?? 60),
        },
        0,
        0,
        paid ? {} : { upgrade: "https://classifier.dev/pricing" },
      );
    }

    // Validate both request shapes and pass the normal tier gate before spending
    // the separate, deliberately small Laya allowance.
    if (layaPlan && !combinedQuota) {
      const layaQuotaStarted = performance.now();
      try { layaRemaining = await limitLaya(env, processing, quotaOwner, layaPlan.cost, layaTiming ? laneQuotaTiming : undefined, sharing ? 2 : 1); }
      catch (error) {
        if (error instanceof LayaError) return fail(error.message, error.status,
          error.scope === "day" ? "rate_limit_day" : error.status === 429 ? "laya_rate_limit" : "laya_unavailable",
          { "retry-after": String(error.retryAfter) });
        throw error;
      }
      layaQuotaMs = performance.now() - layaQuotaStarted;
    }

    const started = Date.now();
    const backend = selectedModel === "chunklaya" ? CHUNKLAYA_BACKEND : JEV_BACKEND;
    const trainingRequest = () => ({ inputs, ...(dimensions ? { dimensions } : { labels }), tier,
      model: selectedModel, ...(instructions !== undefined ? { instructions } : {}),
      ...(multi ? { multi: true, max_labels: multi.max } : {}), ...(layaPlan ? { processing } : {}) });
    meter.onProviderAttempt = () => { providerStarted = true; };
    let results: Result[];
    let matrix: Result[][] | undefined;
    let fallbackDecisions = 0;
    let escalationFailed = 0;
    try {
      if (longContext && dimensions) {
        matrix = inputs.map(() => []);
        for (const dimension of dimensions) {
          const column = await classifyMany(env, inputs, dimension.labels, tier, dimensionInstructions(dimension, instructions), undefined, meter,
            undefined, undefined, undefined, JEV_BACKEND, true);
          column.results.forEach((result, i) => matrix![i].push(result));
        }
        results = matrix.flat();
      } else if (dimensions) {
        const r = await classifyMatrix(env, inputs, dimensions, dimensionBatches, tier, instructions, meter, layaPlan, layaTiming, layaRun, backend);
        matrix = r.results;
        results = matrix.flat();
        escalationFailed = r.escalationFailed;
        fallbackDecisions = r.fallbackDecisions;
      } else ({ results, escalationFailed, fallbackDecisions } = await classifyMany(env, inputs, labels, tier, instructions, multi, meter, layaPlan, layaTiming, layaRun, backend, longContext));
      if (meter.permit?.error && !((execution?.funded || (tier === "smart" && escalationFailed > 0)) && meter.permit.error.code === "request_spending_limit")) throw meter.permit.error;
    } catch (e) {
      const spending = e instanceof SpendingError ? e : meter.permit?.error;
      if (spending) {
        const response = errorResponse(spending);
        return fail(spending.message, spending.status, spending.code as ErrorCode,
          Object.fromEntries(response.headers), Date.now() - started, -1, await response.json() as Record<string, unknown>);
      }
      if (e instanceof ProviderRestriction) return fail("The model provider cannot process this request for legal reasons.", 451, "provider_restricted", {}, Date.now() - started);
      if (e instanceof LongContextError) return fail(e.message, e.status, e.code, {}, Date.now() - started);
      if (longContext) return fail("Long-context inference failed; no classification was returned. Retry shortly.", 503, "long_context_unavailable", { "retry-after": "10" }, Date.now() - started);
      if (e instanceof LayaError) return fail(e.message, e.status,
        e.status === 400 ? "laya_input" : e.status === 429 ? "laya_rate_limit" : "laya_unavailable",
        e.status === 400 ? {} : { "retry-after": String(e.retryAfter) }, Date.now() - started);
      if (selectedModel === "chunklaya" && e instanceof JevError) {
        // Only our own words travel outward: the service's `detail` can describe the document.
        const elapsed = Date.now() - started;
        if (e.status === 400 || e.status === 413 || e.status === 422 || e.errorType === "invalid_request" || e.errorType === "max_tokens_exceeded")
          return fail("The long-document model refused the request: the document has more passages, or the request more questions, than it scores at once. Split the document or ask fewer questions", 400, "chunklaya_input", {}, elapsed);
        if (e.status === 429) return fail("The long-document model is busy; retry with backoff", 429, "chunklaya_busy", { "retry-after": "2" }, elapsed);
        return fail("Long-document classification is currently unavailable", 503, "chunklaya_unavailable", { "retry-after": "10" }, elapsed);
      }
      if (e instanceof ProviderConfigurationError) return fail(e.message, 503, "inference_unavailable", {}, Date.now() - started);
      const msg = (e as Error).message;
      return fail(`upstream: ${msg}`, 502, upstreamReason(msg), {}, Date.now() - started);
    }
    const ms = Date.now() - started;
    if (!meter.synthetic) recordLongContext(env, meter.longContext, "success");
    const modelSummary = summarizeModels(results);
    record(env, ctx, {
      tier, n: results.length, ms, labels, ip, country, status: 200, client,
      model: modelSummary.modelsUsed.join(","), meter, usd: meter.usd,
      reason: "", agent, attempted: inputs.length, escalationFailed, escalated: results.filter(r => r.escalated).length, mode,
      dimensions: dimensions?.length ?? 1,
      uncertain: countUncertain(results),
      fallbackDecisions,
    });

    // The native limiter reports only pass/fail, so we publish the ceiling, not a
    // fabricated remaining count. The limit is also documented at GET /.
    const headers = apiHeaders(gate.remaining);
    if (sharing) headers["x-classifier-data-sharing"] = await saveTrainingData(env, {
      endpoint: "classify", status: 200, request: trainingRequest(),
      response: { results: matrix ?? results, ...modelSummary },
      usage: { ...classificationUsage(meter), provider_cost_usd: meter.usd, tokens: meter.tokens, ms },
    }, sharingChoice === true ? "explicit" : "default");
    if (layaTiming) {
      // Durations only: no request contents or identity. worker_total starts at
      // this handler, excluding outer dispatch and final response serialization.
      const durations: Record<string, number | undefined> = {
        worker_total: performance.now() - workerStarted,
        quota_regular: combinedQuota ? undefined : regularQuotaMs,
        quota_laya: combinedQuota ? undefined : layaQuotaMs,
        quota_combined: combinedQuota ? regularQuotaMs : undefined,
        regular_handler: regularQuotaTiming.handler, regular_read: regularQuotaTiming.read, regular_write: regularQuotaTiming.write,
        lane_handler: laneQuotaTiming.handler, lane_read: laneQuotaTiming.read, lane_write: laneQuotaTiming.write,
        laya_run: layaTiming.runMs, beam_fetch: layaTiming.fetchMs,
      };
      headers["server-timing"] = Object.entries(durations)
        .filter((entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] >= 0)
        .map(([name, duration]) => `${name};dur=${duration.toFixed(2)}`).join(", ");
    }

    const tokenUsage = classificationUsage(meter);
    const pricing = classificationPricing(meter, results.filter(r => r.escalated).length);
    if (dimensions && matrix) {
      return json({
        pricing,
        tier, ...modelSummary,
        results: matrix.map((row) => ({ dimensions: Object.fromEntries(dimensions.map((d, i) => [d.name, row[i]])) })),
        usage: { ...tokenUsage, items: inputs.length, dimensions: dimensions.length, classifications: results.length,
          escalated: results.filter((r) => r.escalated).length,
          ...(escalationFailed ? { escalation_failed: escalationFailed } : {}),
          fallback: fallbackDecisions, ms },
      }, 200, headers);
    }
    if (!wantJson) {
      // r.jina.ai style: the answer, nothing else. Multi-label answers are one
      // label per line, so the response stays greppable.
      const body = multi
        ? results.map((r) => (r.labels ?? []).join("\n")).join("\n")
        : results.map((r) => r.label).join("\n");
      return text(body + "\n", 200, headers);
    }
    if (req.method === "GET") {
      return json({ ...results[0], tier, usage: { ...tokenUsage, ...(escalationFailed ? { escalation_failed: escalationFailed } : {}) }, pricing }, 200, headers);
    }
    return json(
      {
        tier,
        ...modelSummary,
        results: results.map((r) =>
          multi
            ? { labels: r.labels ?? [], scores: r.scores, unscored: r.unscored, ms: r.ms, model: r.model }
            : {
                label: r.label,
                confidence: r.confidence,
                scores: r.scores,
                unscored: r.unscored,
                escalated: r.escalated,
                ms: r.ms,
                model: r.model,
              },
        ),
        pricing,
        usage: {
          ...tokenUsage,
          classifications: results.length,
          escalated: results.filter((r) => r.escalated).length,
          ...(escalationFailed ? { escalation_failed: escalationFailed } : {}),
          ms,
        },
      },
      200,
      headers,
    );
  },

  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    // The quarter-hourly trigger is the alert check; the three daily ones are
    // the digest. An alert failure must not be silent, since silence is what
    // this is here to prevent.
    if (controller.cron === ALERT_CRON) {
      ctx.waitUntil(
        runAlerts(env, { send: true }).catch((e) => console.error(`alerts failed: ${(e as Error).message}`)),
      );
      return;
    }
    ctx.waitUntil(dailyReport(env, { send: true, primaries: primaryModels() }));
  },
};

export default worker;
