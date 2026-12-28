import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { measurement } from "./analytics-data";
import { useAnalytics } from "./use-analytics";

const latencyMs = [
  ["under100", "Under 100 ms"],
  ["100to499", "100–499 ms"],
  ["500to999", "500–999 ms"],
  ["1000to4999", "1–4.99 s"],
  ["5000up", "5 s and longer"],
] as const;
const count = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 0 });

function DiagnosticTable({
  title, name, rows, query,
}: {
  title: string;
  name: string;
  rows: Array<{ label: string; requests: number; annotation?: string }>;
  query: ReturnType<typeof useAnalytics>;
}) {
  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-border">
      <h2 className="px-5 py-4 text-base font-medium">{title}</h2>
      {query.error ? <div role="alert" className="space-y-2 px-5 pb-4 text-sm">
        <p>{query.error}</p><Button size="sm" variant="outline" onClick={query.retry}>Retry</Button>
      </div>
      : query.loading ? <p role="status" className="px-5 pb-4 text-sm text-muted-foreground">Loading {title.toLowerCase()}…</p>
      : !rows.length ? <p className="px-5 pb-4 text-sm text-muted-foreground">No matching requests.</p>
      : <Table>
        <TableHeader><TableRow>
          <TableHead className="px-5">{name}</TableHead>
          <TableHead className="px-5 text-right">Requests</TableHead>
        </TableRow></TableHeader>
        <TableBody>{rows.map((row) => (
          <TableRow key={row.label}>
            <TableCell className="whitespace-normal break-all px-5">
              {row.label}
              {row.annotation && <span className="ml-2 text-xs text-muted-foreground">{row.annotation}</span>}
            </TableCell>
            <TableCell className="px-5 text-right tabular-nums">{count(row.requests)}</TableCell>
          </TableRow>
        ))}</TableBody>
      </Table>}
    </section>
  );
}

export function RequestDiagnostics({ workspaceId, params }: {
  workspaceId: string;
  params: Record<string, string>;
}) {
  const latency = useAnalytics(workspaceId, true, "breakdown", { ...params, group_by: "latency" });
  const models = useAnalytics(workspaceId, true, "breakdown", { ...params, group_by: "model" });
  const failures = useAnalytics(workspaceId, params.status !== "success", "breakdown", {
    ...params, status: "error", group_by: "http_status",
  });
  const timings = new Map(latency.data?.data.map((row) => [row.dimension, measurement(row, "requests") ?? 0]));
  const errors = failures.data?.data ?? [];
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      <DiagnosticTable title="Response time" name="Latency" query={latency}
        rows={timings.size ? latencyMs.map(([key, label]) => ({ label, requests: timings.get(key) ?? 0 })) : []} />
      <DiagnosticTable title="Errors" name="HTTP status" query={failures}
        rows={params.status === "success" ? [] : errors.map((row) => ({
          label: String(row.dimension || "Unrecorded"),
          requests: measurement(row, "requests") ?? 0,
        }))} />
      <div className="min-w-0 lg:col-span-2">
        <DiagnosticTable title="By model" name="Models used" query={models}
          rows={(models.data?.data ?? []).map((row) => {
            const errors = measurement(row, "errors") ?? 0;
            return {
              label: typeof row.dimension === "string" && row.dimension
                ? row.dimension.split(",").join(", ") : "Unrecorded",
              requests: measurement(row, "requests") ?? 0,
              annotation: errors > 0 ? `${count(errors)} failed` : undefined,
            };
          })} />
      </div>
    </div>
  );
}
