import { createServerFn } from "@tanstack/react-start";
import { appEnvironment } from "../../server/environment";

async function securityContext(mutation = false) {
  const { env } = await import("cloudflare:workers");
  const { getRequest, setResponseHeader } = await import("@tanstack/react-start/server");
  const { getAuth } = await import("@workos/authkit-tanstack-react-start");
  const { assertSameOrigin } = await import("../../server/auth");
  const { AppError } = await import("../../server/db");
  const { workos } = await import("../../server/workos");
  const request = getRequest();
  if (mutation) assertSameOrigin(request);
  setResponseHeader("Cache-Control", "private, no-store");
  const auth = await getAuth();
  if (!auth.user?.emailVerified || auth.impersonator) throw new AppError(403, "Sign in to manage your security settings.");
  const bindings = appEnvironment(env);
  return { user: auth.user, sessionId: auth.sessionId, client: workos(bindings), bindings, request };
}

export const getSessions = createServerFn({ method: "GET" }).handler(async () => {
  const { user, client, sessionId } = await securityContext();
  const sessions = await (await client.userManagement.listSessions(user.id, { limit: 25 })).autoPagination();
  return sessions
    .filter((session) => session.status === "active")
    .map(({ id, authMethod, createdAt, expiresAt }) => ({
      id, authMethod, createdAt, expiresAt, current: id === sessionId,
    }));
});

export const revokeSession = createServerFn({ method: "POST" })
  .validator((id: string) => {
    if (typeof id !== "string" || !/^session_[a-z0-9]+$/i.test(id)) throw new Error("Invalid session.");
    return id;
  })
  .handler(async ({ data: id }) => {
    const { user, client, sessionId } = await securityContext(true);
    if (id === sessionId) throw new Error("Use Sign out to end your current session.");
    const sessions = await (await client.userManagement.listSessions(user.id, { limit: 25 })).autoPagination();
    if (!sessions.some((session) => session.id === id && session.userId === user.id && session.status === "active"))
      throw new Error("This session has already ended or is unavailable.");
    await client.userManagement.revokeSession({ sessionId: id });
    return { revoked: true as const };
  });

async function organizationSecurity(id: string, mutation = false) {
  const context = await securityContext(mutation);
  const { resolveWorkspace } = await import("../../server/organizations");
  const workspace = await resolveWorkspace(`workos:${context.user.id}`, id, context.bindings);
  if (workspace.kind !== "organization" || workspace.role === "member" || (mutation && workspace.role !== "owner"))
    throw new Error("You do not have permission to manage organization domains.");
  return { ...context, organization: workspace.id.slice("workos:".length) };
}

function organizationWorkspaceId(id: string) {
  if (typeof id !== "string" || !/^workos:org_[a-z0-9]+$/i.test(id)) throw new Error("Invalid organization.");
  return id;
}

export const getOrganizationDomains = createServerFn({ method: "GET" })
  .validator(organizationWorkspaceId)
  .handler(async ({ data: id }) => {
    const { client, organization } = await organizationSecurity(id);
    const result = await client.organizations.getOrganization(organization);
    return result.domains.map(({ id, domain, state }) => ({ id, domain, state }));
  });

export const openDomainVerification = createServerFn({ method: "POST" })
  .validator(organizationWorkspaceId)
  .handler(async ({ data: id }) => {
    const { client, organization, request, user } = await organizationSecurity(id, true);
    const returnUrl = new URL("/app/organization", request.url).href;
    const { link } = await client.adminPortal.generateLink({
      intent: "domain_verification", organization, returnUrl, successUrl: returnUrl, adminEmails: [user.email],
    });
    const url = new URL(link);
    if (url.protocol !== "https:") throw new Error("WorkOS did not return a secure link.");
    return url.href;
  });
