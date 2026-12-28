import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowRight } from "@/components/ui/icons";
import { CLASSIFIERS, DEFAULT_MODEL } from "@/lib/models";

export default function Models() {
  const [selected, select] = useState<(typeof CLASSIFIERS)[number] | null>(null);
  const [auto, ...overrides] = CLASSIFIERS;
  return (
    <div className="flex flex-col gap-7">
      <PageHeader title="Models" description="Start with classifier-auto. Choose an input to try it in your workspace." action={
        <Button variant="outline" render={<a href="/models" />}>Examples and benchmarks</Button>
      } />
      <section aria-label="Default model" className="grid gap-4 rounded-xl border border-border p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-mono text-base font-medium">{DEFAULT_MODEL}</h2>
          <CopyButton value={DEFAULT_MODEL} label="Copy ID" />
          <Badge variant="secondary">Default</Badge>
          <Button className="ml-auto" variant="ghost" aria-label="classifier-auto details" onClick={() => select(auto)}>Details <ArrowRight /></Button>
        </div>
        <p className="text-sm text-muted-foreground">Auto picks a route for each request. Only fast text classification is free for agents.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            ["text", "Text", "Route a customer message by topic."],
            ["document", "Document", "Check a renewal clause in a contract."],
            ["trace", "Agent trace", "Verify an outcome using messages and tool results."],
            ["media", "Media", "Classify an image, audio clip, video or PDF."],
          ].map(([preset, title, description]) => (
            <a key={preset} href={`/app/playground?preset=${preset}`} className="grid gap-1 rounded-lg bg-muted/50 p-4 text-sm hover:bg-muted">
              <span className="flex items-center justify-between gap-2 font-medium">{title}<ArrowRight className="size-4" /></span>
              <span className="text-muted-foreground">{description}</span>
            </a>
          ))}
        </div>
      </section>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Advanced model overrides</summary>
        <div className="mt-3 divide-y">
          {overrides.map(model => (
            <div key={model.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <h3 className="font-mono">{model.id}</h3>
                <p className="mt-1 text-muted-foreground">{model.description}</p>
              </div>
              <Button variant="outline" aria-label={`${model.id} details`} onClick={() => select(model)}>Details <ArrowRight /></Button>
            </div>
          ))}
        </div>
      </details>
      <Dialog open={!!selected} onOpenChange={(open) => { if (!open) select(null); }}>
        {selected && <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{selected.id}</DialogTitle>
            <DialogDescription>{selected.description}</DialogDescription>
          </DialogHeader>
          <dl className="grid gap-4 text-sm">
            <div><dt className="text-muted-foreground">Request parameter</dt>
              <dd className="mt-1 flex flex-wrap items-center gap-2"><code className="break-all">{JSON.stringify({ model: selected.id })}</code>
                <CopyButton value={JSON.stringify({ model: selected.id })} label="Copy model JSON" />
              </dd>
            </div>
            <div><dt className="text-muted-foreground">Pinned version</dt>
              <dd className="flex flex-wrap items-center gap-2"><code>{selected.version}</code><CopyButton value={selected.version} label="Copy version" /></dd>
            </div>
            <div><dt className="text-muted-foreground">Supported inputs</dt><dd>{selected.inputs.join(", ")} · {selected.limits}</dd></div>
            <div><dt className="text-muted-foreground">Pricing</dt><dd>{selected.pricing} · {selected.access}</dd></div>
            {selected.providers.length > 0 && <div><dt className="text-muted-foreground">Provider pins</dt><dd className="font-mono">{selected.providers.join(", ")}</dd></div>}
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button render={<a href={`/app/playground?preset=${selected.id}`} />}>Open in Playground</Button>
            <Button variant="outline" render={<a href={`/models#${selected.id}`} />}>View API example</Button>
          </div>
        </DialogContent>}
      </Dialog>
    </div>
  );
}
