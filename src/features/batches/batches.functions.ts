import { createServerFn } from "@tanstack/react-start";
import { appEnvironment } from "../../server/environment";
import { MAX_BATCH_BYTES, type BatchAction, type BatchResponse } from "./contracts";

function validate(input: { workspaceId: string; action: BatchAction }) {
  const action = input?.action;
  if (!input || typeof input.workspaceId !== "string" || !action || typeof action !== "object")
    throw new Error("Invalid batch operation.");
  const id = (value: unknown) => typeof value === "string" &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);
  if (action.type === "list") return input;
  if (action.type === "upload" && typeof action.name === "string" && /^[^/\\\u0000-\u001f]{1,120}\.jsonl$/i.test(action.name) &&
    typeof action.text === "string" && new TextEncoder().encode(action.text).length <= MAX_BATCH_BYTES)
    return input;
  if ("id" in action && id(action.id)) {
    if (["delete", "cancel", "input", "output"].includes(action.type)) return input;
    if (action.type === "start" && typeof action.keyId === "string" && action.keyId.length <= 80 && id(action.operationId)) return input;
  }
  throw new Error("Invalid batch operation. Upload a .jsonl file under 1 MB.");
}

export const batchAction = createServerFn({ method: "POST" })
  .validator(validate)
  .handler(async ({ data }) => {
    const { env } = await import("cloudflare:workers");
    const { getRequest, setResponseHeader } = await import("@tanstack/react-start/server");
    const { assertSameOrigin, requireAccount } = await import("../../server/auth");
    const { assertWorkspaceMutation, resolveWorkspace } = await import("../../server/organizations");
    const request = getRequest();
    assertSameOrigin(request);
    setResponseHeader("Cache-Control", "private, no-store");
    const bindings = appEnvironment(env);
    const workspace = await resolveWorkspace(await requireAccount(request, bindings), data.workspaceId, bindings);
    assertWorkspaceMutation(workspace.role, "batches");
    const batches = bindings.DASHBOARD_BATCHES;
    if (!batches) throw new Error("Batch processing is unavailable on this deployment.");
    if (data.action.type === "start") {
      const key = await bindings.APP_DB.prepare(
        "SELECT id FROM app_agents WHERE account_id=? AND id=? AND status IN ('pending','connected') AND encrypted_secret IS NOT NULL",
      ).bind(workspace.id, data.action.keyId).first();
      if (!key) throw new Error("Choose an active API key that can be recovered.");
    }
    const response = await batches.get(batches.idFromName(workspace.id)).fetch("https://batches.internal/", {
      method: "POST", headers: { "x-workspace-id": workspace.id }, body: JSON.stringify(data.action),
    });
    const result = await response.json<BatchResponse | { error: string }>();
    if ("error" in result) throw new Error(result.error);
    return result;
  });
