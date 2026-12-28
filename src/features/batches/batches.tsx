import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { AppSnapshot } from "@/server/contracts";
import { batchAction } from "./batches.functions";
import {
  BATCH_RETENTION_HOURS, MAX_BATCH_BYTES, MAX_BATCH_REQUESTS, type Batch, type BatchAction,
} from "./contracts";

const selectStyle = "w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const active = (job: Batch) => ["queued", "running", "canceling"].includes(job.status);
const deadline = (expires: number) => new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
}).format(expires);
const sample = JSON.stringify({
  custom_id: "feedback-1", method: "POST", url: "/v1/classify",
  body: { input: "The app crashes when I export an invoice.", labels: ["bug", "billing", "feature request"] },
}) + "\n";

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/x-ndjson" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function BatchPage({ snapshot, filesView, navigate }: {
  snapshot: AppSnapshot;
  filesView: boolean;
  navigate: (path: string) => void;
}) {
  const workspaceId = snapshot.account.id;
  const allowed = snapshot.organizations?.active.role !== "member";
  const [file, setFile] = useState<File>();
  const [fileId, selectFile] = useState("");
  const [keyId, selectKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmation, setConfirmation] = useState<{ id: string; type: "cancel" | "delete"; name: string }>();
  const upload = useRef<HTMLInputElement>(null);
  const submission = useRef<{ file: string; key: string; id: string } | undefined>(undefined);
  const client = useQueryClient();
  const queryKey = ["dashboard-batches", workspaceId];
  const query = useQuery({
    queryKey,
    enabled: allowed,
    queryFn: () => batchAction({ data: { workspaceId, action: { type: "list" } } }),
    staleTime: 2000,
    refetchInterval: ({ state }) => state.data?.batches.some(active) ? 3000 : false,
  });
  const files = query.data?.files ?? [];
  const batches = query.data?.batches ?? [];
  const keys = snapshot.keys.filter((key) => key.recoverable && ["pending", "connected"].includes(key.status));
  const selectedFile = files.find((item) => item.id === fileId)?.id ?? files[0]?.id ?? "";
  const selectedKey = keys.find((item) => item.id === keyId)?.id ?? keys[0]?.id ?? "";

  async function act(action: BatchAction) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await batchAction({ data: { workspaceId, action } });
      if (result.download) download(result.download.name, result.download.text);
      else {
        await client.cancelQueries({ queryKey });
        client.setQueryData(queryKey, result);
      }
      if (action.type === "upload") {
        if (upload.current) upload.current.value = "";
        setFile(undefined);
        setNotice("File uploaded.");
      } else if (action.type === "start") {
        submission.current = undefined;
        setNotice("Batch submitted.");
      } else if (action.type === "cancel") setNotice("Cancellation requested.");
      else if (action.type === "delete") setNotice("File deleted.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Batch operation failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy) return;
    try {
      await act({ type: "upload", name: file.name, text: await file.text() });
    } catch {
      setError("Could not read the selected file.");
    }
  }

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFile || !selectedKey || busy) return;
    if (submission.current?.file !== selectedFile || submission.current.key !== selectedKey)
      submission.current = { file: selectedFile, key: selectedKey, id: crypto.randomUUID() };
    void act({ type: "start", id: selectedFile, keyId: selectedKey, operationId: submission.current.id });
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader title={filesView ? "Files" : "Batches"}
        description={filesView ? "Upload and manage JSONL inputs for your workspace." : "Run a JSONL file in the background and download its results."}
        action={allowed && <Button variant="outline" onClick={() => navigate(filesView ? "/app/batches" : "/app/files")}>
          {filesView ? "View batches" : "Manage files"}
        </Button>}
      />
      {!allowed ? <p className="text-sm text-muted-foreground">A workspace owner or admin can manage files and batches.</p> : <>
        {filesView ? (
          <form onSubmit={(event) => void uploadFile(event)} className="grid max-w-3xl gap-4 rounded-xl border border-border p-5">
            <div className="space-y-2">
              <h2 className="text-base font-medium">Upload a file</h2>
              <p className="text-sm text-muted-foreground">One request per line. Up to {MAX_BATCH_REQUESTS} requests, 24 KB per line and 1 MB per file.</p>
            </div>
            <label className="grid gap-2 text-sm">JSONL file
              <input ref={upload} type="file" accept=".jsonl,application/x-ndjson" className={selectStyle}
                onChange={(event) => {
                  const item = event.target.files?.[0];
                  if (item && (item.size > MAX_BATCH_BYTES || !item.name.toLowerCase().endsWith(".jsonl"))) {
                    setError("Choose a .jsonl file under 1 MB.");
                    event.target.value = "";
                    setFile(undefined);
                  } else { setError(""); setFile(item); }
                }} />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={!file || busy}>{busy ? "Working…" : "Upload file"}</Button>
              <Button type="button" variant="outline" onClick={() => download("classifier-example.jsonl", sample)}>Download example</Button>
            </div>
          </form>
        ) : (
          <form onSubmit={start} className="grid max-w-3xl gap-4 rounded-xl border border-border p-5">
            <h2 className="text-base font-medium">Create batch</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-2 text-sm">Input file
                <select className={selectStyle} value={selectedFile} onChange={(event) => selectFile(event.target.value)} disabled={!files.length || busy}>
                  {!files.length && <option value="">Upload a JSONL file first</option>}
                  {files.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.total} requests</option>)}
                </select>
              </label>
              <label className="grid gap-2 text-sm">API key
                <select className={selectStyle} value={selectedKey} onChange={(event) => selectKey(event.target.value)} disabled={!keys.length || busy}>
                  {!keys.length && <option value="">Create an active API key first</option>}
                  {keys.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={!selectedFile || !selectedKey || busy}>Start batch</Button>
              <span className="text-xs text-muted-foreground">Standard API pricing applies per request.</span>
            </div>
          </form>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="text-sm">{notice}</p>}
        <section className="flex min-w-0 flex-col gap-3" aria-label={filesView ? "All files" : "All batches"}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-medium">{filesView ? "All files" : "All batches"}</h2>
            <Button variant="outline" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>Refresh</Button>
          </div>
          <p className="text-sm text-muted-foreground">Files and batch results expire {BATCH_RETENTION_HOURS} hours after upload.</p>
          {query.isError ? <p role="alert" className="text-sm">{query.error.message}</p>
            : query.isPending ? <p role="status" className="text-sm">Loading…</p>
            : filesView && !files.length ? <p className="text-sm text-muted-foreground">No files uploaded.</p>
            : !filesView && !batches.length ? <p className="text-sm text-muted-foreground">No batches submitted.</p>
            : (
              <div className="overflow-hidden rounded-xl border border-border">
                <Table className="md:min-w-[620px]">
                  <TableHeader><TableRow>
                    <TableHead>Input file</TableHead>
                    <TableHead className={filesView ? "hidden md:table-cell" : undefined}>{filesView ? "Size" : "Status"}</TableHead>
                    <TableHead className="hidden sm:table-cell">{filesView ? "Requests" : "Processed"}</TableHead>
                    <TableHead className="hidden md:table-cell">Expires</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>{filesView ? files.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="max-w-32 truncate md:max-w-52" title={item.name}>
                        {item.name}<span className="block text-xs text-muted-foreground sm:hidden">{item.total} requests</span>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{Math.max(1, Math.ceil(item.bytes / 1000))} KB</TableCell>
                      <TableCell className="hidden sm:table-cell">{item.total}</TableCell>
                      <TableCell className="hidden md:table-cell">{deadline(item.expires)}</TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act({ type: "input", id: item.id })}>Download</Button>
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmation({ type: "delete", id: item.id, name: item.name })}>Delete</Button>
                      </TableCell>
                    </TableRow>
                  )) : batches.map((job) => (
                    <TableRow key={job.id}>
                      <TableCell className="max-w-28 truncate md:max-w-52" title={job.fileName}>{job.fileName}</TableCell>
                      <TableCell>
                        <Badge variant={job.status === "failed" ? "destructive" : "secondary"} className="capitalize">{job.status}</Badge>
                        <span className="mt-1 block text-xs tabular-nums text-muted-foreground sm:hidden">{job.processed} / {job.total}</span>
                      </TableCell>
                      <TableCell className="hidden tabular-nums sm:table-cell">{job.processed} / {job.total}{job.errors > 0 && ` · ${job.errors} failed`}</TableCell>
                      <TableCell className="hidden md:table-cell">{deadline(job.expires)}</TableCell>
                      <TableCell className="text-right">
                        {active(job)
                          ? <Button size="sm" variant="ghost" disabled={busy || job.status === "canceling"} onClick={() => setConfirmation({ type: "cancel", id: job.id, name: job.fileName })}>Cancel batch</Button>
                          : <Button size="sm" variant="ghost" disabled={busy || !job.processed} onClick={() => void act({ type: "output", id: job.id })}>Download results</Button>}
                      </TableCell>
                    </TableRow>
                  ))}</TableBody>
                </Table>
              </div>
            )}
        </section>
      </>}
      <AlertDialog open={!!confirmation} onOpenChange={(open) => { if (!open) setConfirmation(undefined); }}>
        {confirmation && <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmation.type === "delete" ? "Delete input file?" : "Cancel this batch?"}</AlertDialogTitle>
            <AlertDialogDescription>{confirmation.type === "delete"
              ? `Delete ${confirmation.name} from this workspace.`
              : "Queued requests will stop. A request already processing may finish and incur its normal charge."}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Back</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => {
              setConfirmation(undefined);
              void act({ type: confirmation.type, id: confirmation.id });
            }}>
              {confirmation.type === "delete" ? "Delete file" : "Cancel batch"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>}
      </AlertDialog>
    </div>
  );
}
