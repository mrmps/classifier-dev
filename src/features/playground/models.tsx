import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowRight } from "@/components/ui/icons";
import {
  CLASSIFIER_LONG_PRICE_USD,
  ESCALATION_PRICE_PER_THOUSAND,
  INPUT_PRICE_PER_MILLION,
  LIQUID_RETAIL,
  GEMINI_RETAIL,
} from "@/lib/classification-pricing";

const tools = [
  {
    name: "Fast", value: "fast", parameter: "tier", inputs: "Text", endpoint: "classify",
    description: "Route text into one or more labels, or ask several independent classification questions in one request.",
    price: `$${INPUT_PRICE_PER_MILLION} per million input tokens`, docs: "/developers",
  },
  {
    name: "Smart", value: "smart", parameter: "tier", inputs: "Text", endpoint: "classify",
    description: "Escalate uncertain classification decisions to a reasoning model. Requires a funded workspace.",
    price: `$${INPUT_PRICE_PER_MILLION} per million input tokens + $${ESCALATION_PRICE_PER_THOUSAND} per 1,000 escalations`, docs: "/developers",
  },
  {
    name: "Jev", value: "jev-latest", parameter: "model", inputs: "Text", endpoint: "systemone",
    description: "Get a probability, a choice among named categories, or a score on an ordered scale with the TypeSafe-compatible API.",
    price: `$${INPUT_PRICE_PER_MILLION} per million input tokens`, docs: "/docs#typesafe-sdk-compatibility",
  },
  {
    name: "Media decisions", value: "gemini-decision-2", parameter: "model", inputs: "Image, audio, video, PDF", endpoint: "systemone",
    description: "Ask typed questions about an attachment with a funded workspace. Automatic routing uses Liquid for eligible image and audio inputs and Gemini for other supported media.",
    price: `$${LIQUID_RETAIL.toFixed(6)} per million Liquid input tokens · $${GEMINI_RETAIL.toFixed(6)} per million Gemini input tokens`, docs: "/developers",
  },
  {
    name: "Classifier Long", value: "classifier-long", parameter: "model", inputs: "Long text and structured data", endpoint: "systemone",
    description: "Answer typed questions over larger workloads and get source excerpts. Requires a funded workspace.",
    price: `$${CLASSIFIER_LONG_PRICE_USD} per successful request`, docs: "/docs#classifier-long",
  },
] as const;

export default function Models() {
  const [selected, select] = useState<(typeof tools)[number] | null>(null);
  return (
    <div className="flex flex-col gap-7">
      <PageHeader title="Models" description="Choose a model or classification tier for your API requests." />
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Models and tiers">
        {tools.map((tool) => (
          <article key={tool.value} className="flex min-w-0 flex-col items-start gap-4 rounded-xl border border-border p-5">
            <Badge variant="secondary">{tool.inputs}</Badge>
            <div className="space-y-2">
              <h2 className="text-lg font-medium">{tool.name}</h2>
              <p className="text-sm leading-6 text-muted-foreground">{tool.description}</p>
            </div>
            <p className="text-sm tabular-nums">{tool.price}</p>
            <Button className="mt-auto" variant="outline" size="sm" onClick={() => select(tool)}>
              {tool.name} details <ArrowRight />
            </Button>
          </article>
        ))}
      </section>
      <Dialog open={!!selected} onOpenChange={(open) => { if (!open) select(null); }}>
        {selected && <DialogContent>
          <DialogHeader>
            <DialogTitle>{selected.name}</DialogTitle>
            <DialogDescription>{selected.description}</DialogDescription>
          </DialogHeader>
          <dl className="grid gap-4 text-sm">
            <div><dt className="text-muted-foreground">Endpoint</dt><dd className="mt-1 font-mono">POST /v1/{selected.endpoint}</dd></div>
            <div>
              <dt className="text-muted-foreground">Request parameter</dt>
              <dd className="mt-1 flex items-center gap-2">
                <code>{JSON.stringify({ [selected.parameter]: selected.value })}</code>
                <CopyButton value={selected.value} label={`Copy ${selected.value}`} />
              </dd>
            </div>
            <div><dt className="text-muted-foreground">Pricing</dt><dd className="mt-1">{selected.price}</dd></div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button render={<a href={`/app/playground?mode=${selected.endpoint}&preset=${selected.value}`} />}>Open in Playground</Button>
            <Button variant="outline" render={<a href={selected.docs} />}>Read the docs</Button>
          </div>
        </DialogContent>}
      </Dialog>
    </div>
  );
}
