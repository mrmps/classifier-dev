import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSettingsRow, NativeSettingsSection } from "@/components/shared/settings-section-primitives";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { getOrganizationDomains, getSessions, openDomainVerification, revokeSession } from "./security.functions";

const signInLabels: Record<string, string> = {
  magic_code: "Email code", oauth: "Social login", passkey: "Passkey", password: "Password", sso: "Single sign-on",
};
const formatDate = (at: string) => new Date(at).toLocaleDateString("en-US", {
  year: "numeric", month: "short", day: "numeric", timeZone: "UTC",
});

export function AccountSessions({ identityId }: { identityId: string }) {
  const sessions = useQuery({ queryKey: ["account-sessions", identityId], queryFn: () => getSessions() });
  const [selected, select] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function revoke(id: string) {
    setBusy(true);
    setStatus("");
    setError("");
    try {
      await revokeSession({ data: id });
      setStatus("Session signed out.");
      await sessions.refetch();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign out this session.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <NativeSettingsSection title="Active sessions" description="Review sign-ins and sign out of other browsers or devices.">
      {sessions.isPending && <p className="px-4 py-3 text-sm text-muted-foreground" role="status">Loading sessions…</p>}
      {sessions.isError && <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm" role="alert">
        <span>Could not load sign-in sessions.</span><Button size="sm" variant="outline" onClick={() => void sessions.refetch()}>Retry</Button>
      </div>}
      {sessions.data?.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">No active sessions reported.</p>}
      {sessions.data?.map((session) => (
        <NativeSettingsRow key={session.id} title={signInLabels[session.authMethod] ?? "Sign-in session"}
          description={`Signed in ${formatDate(session.createdAt)} · expires ${formatDate(session.expiresAt)}`}>
          {session.current ? <Badge variant="secondary">Current session</Badge> : (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => select(session.id)}>Sign out session</Button>
          )}
        </NativeSettingsRow>
      ))}
      {status && <p role="status" className="px-4 py-3 text-sm">{status}</p>}
      {error && <p role="alert" className="px-4 py-3 text-sm text-destructive">{error}</p>}
      <AlertDialog open={!!selected} onOpenChange={(open) => { if (!open) select(undefined); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out this session?</AlertDialogTitle>
            <AlertDialogDescription>That browser or device will need to sign in again.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Back</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => {
              if (selected) void revoke(selected);
              select(undefined);
            }}>Sign out session</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </NativeSettingsSection>
  );
}

export function OrganizationDomains({ workspaceId, owner }: { workspaceId: string; owner: boolean }) {
  const domains = useQuery({
    queryKey: ["organization-domains", workspaceId],
    queryFn: () => getOrganizationDomains({ data: workspaceId }),
  });
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");
  async function openPortal() {
    setOpening(true);
    setError("");
    try {
      window.location.assign(await openDomainVerification({ data: workspaceId }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open domain verification.");
      setOpening(false);
    }
  }
  return <NativeSettingsSection title="Domains" description="Verify domains owned by your organization with a DNS TXT record.">
    {domains.isPending && <p className="px-4 py-3 text-sm text-muted-foreground" role="status">Loading domains…</p>}
    {domains.isError && <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm" role="alert">
      <span>Could not load organization domains.</span><Button size="sm" variant="outline" onClick={() => void domains.refetch()}>Retry</Button>
    </div>}
    {domains.data?.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">No domains added.</p>}
    {domains.data?.map(({ id, domain, state }) => (
      <NativeSettingsRow key={id} title={domain}><Badge variant="secondary" className="capitalize">{state.replaceAll("_", " ")}</Badge></NativeSettingsRow>
    ))}
    {owner && <NativeSettingsRow title="Domain verification">
      <Button variant="outline" onClick={() => void openPortal()} disabled={opening}>{opening ? "Opening…" : "Manage domains in WorkOS"}</Button>
    </NativeSettingsRow>}
    {error && <p role="alert" className="px-4 py-3 text-sm text-destructive">{error}</p>}
  </NativeSettingsSection>;
}
