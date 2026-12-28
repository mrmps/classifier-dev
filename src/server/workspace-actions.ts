import type { AppAction } from "./contracts";
import type { AppEnv } from "./db";
import { applyAccountAction } from "./agents";
import { getSnapshot } from "./accounts";
import { ensureDefaultKey } from "./api-keys";
import {
  assertWorkspaceMutation,
  getOrganizationContext,
  resolveWorkspace,
} from "./organizations";

/** Identity comes exclusively from requireAccount, never from the action payload. */
export async function performWorkspaceAction(
  identity: string,
  workspaceId: string | undefined,
  action: AppAction,
  env: AppEnv,
) {
  const workspace = await resolveWorkspace(identity, workspaceId, env);
  if (action?.type !== "set-name")
    assertWorkspaceMutation(workspace.role, action?.type);
  const target = action?.type === "set-name" ? identity : workspace.id;
  const result = await applyAccountAction(target, action, env);
  const [organizations, snapshot] = await Promise.all([
    getOrganizationContext(identity, workspace.id, env, { includeTeam: false }),
    getSnapshot(workspace.id, env, action.type === "refresh" ? ensureDefaultKey(target, env) : undefined),
  ]);
  return { ...result, snapshot: { ...snapshot, organizations } };
}
