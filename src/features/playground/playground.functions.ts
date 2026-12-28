import { createServerFn } from "@tanstack/react-start";
import { appEnvironment } from "../../server/environment";

export const runPlayground = createServerFn({ method: "POST" })
  .validator((value: { workspaceId: string; keyId: string; endpoint: string; body: string }) => {
    if (!value || typeof value.workspaceId !== "string" || typeof value.keyId !== "string" ||
      !["classify", "systemone"].includes(value.endpoint) || typeof value.body !== "string" ||
      new TextEncoder().encode(value.body).length > 1_000_000)
      throw new Error("Choose an API key and send a JSON request under 1 MB.");
    return value;
  })
  .handler(async ({ data }) => {
    const { env, waitUntil } = await import("cloudflare:workers");
    const { getRequest, setResponseHeader } = await import("@tanstack/react-start/server");
    const { assertSameOrigin, requireAccount } = await import("../../server/auth");
    const { assertWorkspaceMutation, resolveWorkspace } = await import("../../server/organizations");
    const { revealApiKey } = await import("../../server/api-keys");
    const { accountClassification } = await import("../../http/classification");
    const request = getRequest();
    assertSameOrigin(request);
    setResponseHeader("Cache-Control", "private, no-store");
    const bindings = appEnvironment(env);
    const workspace = await resolveWorkspace(await requireAccount(request, bindings), data.workspaceId, bindings);
    assertWorkspaceMutation(workspace.role, "playground");
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(data.body);
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    } catch {
      throw new Error("Enter a valid JSON object.");
    }
    const { secret } = await revealApiKey(workspace.id, data.keyId, bindings);
    const started = Date.now();
    const response = await accountClassification(new Request(new URL(`/v1/${data.endpoint}`, request.url), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ ...body, share_data: false }),
      signal: request.signal,
    }), bindings, "API", { waitUntil } as ExecutionContext);
    if (!response) throw new Error("This API key cannot run a request.");
    return {
      ok: response.ok,
      status: response.status,
      elapsedMs: Date.now() - started,
      requestId: response.headers.get("x-request-id"),
      costUsd: response.headers.get("x-usage-cost-usd"),
      body: await response.json().then(JSON.stringify).catch(() => JSON.stringify({ error: "The API returned an unreadable response." })),
    };
  });
