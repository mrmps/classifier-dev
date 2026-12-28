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
  return (
    <div className="flex flex-col gap-7">
      <PageHeader title="Models" description="Auto chooses by input type and length. Only Fast text is free for agents." action={
        <Button variant="outline" render={<a href="/models" />}>Examples and benchmarks</Button>
      } />
      <section className="grid gap-4 lg:grid-cols-2" aria-label="Classifier models">
        {CLASSIFIERS.map((model) => (
          <article key={model.id} className="flex min-w-0 flex-col items-start gap-4 rounded-xl border border-border p-5 lg:first:col-span-2">
            <div className="flex w-full flex-wrap items-center gap-2">
              <h2 className="font-mono text-base font-medium">{model.id}</h2>
              <CopyButton value={model.id} label="Copy ID" />
              {model.id === DEFAULT_MODEL && <Badge variant="secondary">Default</Badge>}
            </div>
            <p className="text-sm leading-6 text-muted-foreground">{model.description}</p>
            <p className="mt-auto text-sm tabular-nums">{model.pricing}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" aria-label={`${model.id} details`} onClick={() => select(model)}>Details <ArrowRight /></Button>
              <Button variant="ghost" render={<a href={`/app/playground?preset=${model.id}`} />}>Try in Playground</Button>
            </div>
          </article>
        ))}
      </section>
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
