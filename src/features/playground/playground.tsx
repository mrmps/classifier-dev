import { useState, type FormEvent } from "react";
import { useLocation, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AppSnapshot } from "@/server/contracts";
import { CLASSIFIERS, DEFAULT_MODEL } from "@/lib/models";
import { INPUT_PRICE_PER_MILLION, LIQUID_MODEL, MEDIA_MODEL } from "@/lib/classification-pricing";
import { runPlayground } from "./playground.functions";

const examples = {
  text: {
    text: "The app crashes every time I export an invoice.",
    instructions: "Route this customer message to the appropriate team.",
    labels: "bug, billing, feature request",
  },
  document: {
    text: "Our agreement renews for another year unless either party gives written notice at least 30 days before the end of the term.",
    instructions: "What happens when this agreement expires without notice?",
    labels: "automatic renewal, manual renewal, termination",
  },
  trace: {
    text: JSON.stringify([
      { role: "user", content: "Fix the invoice export and verify the change." },
      { role: "assistant", content: "I patched the export handler and ran the invoice tests." },
      { role: "tool", content: "Invoice export tests: 12 passed, 0 failed." },
    ], null, 2),
    instructions: "Did the agent finish the requested work? Check the tool results.",
    labels: "completed, partial, failed, unclear",
  },
  media: {
    text: "",
    instructions: "Which setting best describes this recording or image?",
    labels: "indoors, outdoors, unclear",
  },
};

const field = "w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
type Workload = keyof typeof examples;
type Mode = "classify" | "systemone";
type Result = Awaited<ReturnType<typeof runPlayground>>;

function dataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the attachment."));
    reader.readAsDataURL(file);
  });
}

function ResponsePreview({ output }: { output: unknown }) {
  if (!output || typeof output !== "object")
    return <pre className="whitespace-pre-wrap text-sm">{JSON.stringify(output)}</pre>;
  const records = Array.isArray(output) ? output.map((value, index) => [`Item ${index + 1}`, value])
    : Object.entries(output);
  const decisions = records.flatMap(([name, record]) => {
    if (!record || typeof record !== "object") return [];
    const value = record.label ?? record.choice ?? record.labels ?? record.score ?? record.noul;
    if (value === undefined || value === null) return [];
    const label = Array.isArray(value) ? value.join(", ") : String(value);
    const evidence: string[] = Array.isArray(record.evidence)
      ? record.evidence.flatMap((e: { text?: string }) => typeof e?.text === "string" ? [e.text] : []) : [];
    return [{ name, label, evidence, confidence: typeof record.confidence === "number" ? record.confidence : null }];
  });
  if (!decisions.length) return <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-4 text-xs leading-6">{JSON.stringify(output, null, 2)}</pre>;
  return <dl className="grid gap-3">
    {decisions.map(({ name, label, evidence, confidence }) => (
      <div key={name} className="rounded-lg bg-muted/50 px-4 py-3">
        <dt className="text-xs text-muted-foreground">{name}</dt>
        <dd className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
          <span className="break-words text-base font-medium">{label}</span>
          {confidence !== null && <span className="text-xs text-muted-foreground">{confidence.toLocaleString("en-US", { style: "percent", maximumFractionDigits: 1 })} confidence</span>}
          {evidence.map((excerpt, i) => <blockquote key={i} className="mt-2 w-full border-l-2 pl-3 text-sm wrap-anywhere text-muted-foreground">{excerpt}</blockquote>)}
        </dd>
      </div>
    ))}
  </dl>;
}

export default function Playground({ snapshot, onRun }: { snapshot: AppSnapshot; onRun: () => void }) {
  const search = new URLSearchParams(useLocation({ select: (location) => location.searchStr }));
  const preset = search.get("preset");
  const [workload, setWorkload] = useState<Workload>(
    preset === "trace" || preset === "document" || preset === "media" ? preset :
      preset === MEDIA_MODEL || preset === "omni" || preset?.startsWith("classifier-omni") ? "media" : "text",
  );
  const trace = workload === "trace";
  const [mode, setMode] = useState<Mode>(search.get("mode") === "systemone" ? "systemone" : "classify");
  const [editor, setEditor] = useState("form");
  const [drafts, setDrafts] = useState(examples);
  const { text, instructions, labels } = drafts[workload];
  function edit(field: "text" | "instructions" | "labels", value: string) {
    setDrafts(previous => ({ ...previous, [workload]: { ...previous[workload], [field]: value } }));
  }
  const [multi, setMulti] = useState(false);
  const [question, setQuestion] = useState("choice");
  const legacy = preset === "jev-latest" ? "classifier-fast" : preset === MEDIA_MODEL ? "classifier-omni" : `classifier-${preset}`;
  const initial = CLASSIFIERS.find(m => (mode === "classify" || m.id !== "classifier-smart") &&
    [m.id, m.version].some(id => id === preset || id === legacy)) ?? CLASSIFIERS[0];
  const [model, setModel] = useState(initial);
  const [pinned, setPinned] = useState(preset === initial.version);
  const [provider, setProvider] = useState(preset === MEDIA_MODEL ? MEDIA_MODEL : "");
  const [media, setMedia] = useState<File>();
  const acceptsMedia = workload === "media";
  const providers = model.providers.filter(id => acceptsMedia === (id === LIQUID_MODEL || id === MEDIA_MODEL));
  const typed = trace || mode === "systemone";
  const showText = typed || !acceptsMedia;
  const allowMulti = !acceptsMedia && model.id !== "classifier-long";
  const modelId = pinned ? model.version : model.id;
  const [json, setJson] = useState("");
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resultMode, setResultMode] = useState("preview");
  const allowed = snapshot.organizations?.active.role !== "member";
  const keys = snapshot.keys.filter((key) =>
    (key.status === "connected" || key.status === "pending") && key.recoverable);
  const [selectedKey, selectKey] = useState("");
  const keyId = keys.find((key) => key.id === selectedKey)?.id
    ?? keys.find((key) => key.name === "Default")?.id ?? keys[0]?.id ?? "";
  const options = labels.split(",").map((label) => label.trim()).filter(Boolean);

  async function requestBody() {
    const file = acceptsMedia && media ? await dataUrl(media) : undefined;
    if (acceptsMedia && !file) throw new Error("Attach a file to preview its JSON request.");
    const route = { model: modelId, ...(provider && { provider_model: provider }) };
    if (!typed)
      return { ...route, input: file ?? text, labels: options, instructions, ...(multi && allowMulti && { multi }) };
    let messages: unknown;
    if (trace) {
      try { messages = JSON.parse(text); } catch { throw new Error("Enter a JSON array of trace messages."); }
      if (!Array.isArray(messages) || !messages.length)
        throw new Error("Add at least one trace message.");
    }
    return {
      ...route,
      ...(trace ? { trace: messages } : { state: text }),
      ...(file && { media: file }),
      questions: {
        [trace ? "outcome" : "decision"]: {
          type: question,
          instructions,
          ...(question === "choice" ? { criteria: Object.fromEntries(options.map((label) => [label, null])) }
            : question === "score" ? { criteria: options } : {}),
        },
      },
    };
  }

  async function switchEditor(value: string) {
    setError("");
    if (value === "json") setJson(JSON.stringify(await requestBody(), null, 2));
    setEditor(value);
  }

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !keyId || !allowed) return;
    setError("");
    setResult(undefined);
    setBusy(true);
    try {
      const response = await runPlayground({ data: {
        workspaceId: snapshot.account.id,
        keyId,
        endpoint: typed ? "systemone" : "classify",
        body: editor === "json" ? json : JSON.stringify(await requestBody()),
      } });
      setResult(response);
      onRun();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not run the request. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const responseBody: unknown = result ? JSON.parse(result.body) : undefined;
  const fields = responseBody && typeof responseBody === "object" ? responseBody as Record<string, unknown> : null;
  const route = fields?.classifier as { requested?: string; workload?: string } | undefined;
  const output = fields?.results ?? fields?.answers ?? responseBody;
  const pretty = result ? JSON.stringify(responseBody, null, 2) : "";
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Playground" description="Choose an input and define your labels. classifier-auto handles routing." action={
        <Button variant="outline" render={<a href="/chat" />}>Open classifier chat</Button>
      } />
      <Tabs value={workload} onValueChange={(value) => {
        if (value !== "text" && value !== "document" && value !== "trace" && value !== "media") return;
        setWorkload(value);
        setMode("classify"); setModel(CLASSIFIERS[0]); setPinned(false); setProvider("");
        setQuestion("choice"); setMulti(false); setEditor("form");
        setResult(undefined); setResultMode("preview"); setError("");
      }}>
        <TabsList aria-label="Input type" className="max-w-full">
          {(["text", "document", "trace", "media"] as const).map(value => (
            <TabsTrigger key={value} className="max-sm:px-1.5 max-sm:text-sm max-[360px]:text-xs" value={value} disabled={busy}>
              {{ text: "Text", document: "Document", trace: "Agent trace", media: "Media" }[value]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-2">
        <form onSubmit={run} className="flex min-w-0 flex-col gap-5 rounded-xl border border-border p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-medium">Request</h2>
            <Tabs value={editor} onValueChange={(value) => { void switchEditor(value).catch((cause: Error) => setError(cause.message)); }}>
              <TabsList aria-label="Request editor">
                <TabsTrigger value="form" disabled={busy}>Form</TabsTrigger>
                <TabsTrigger value="json" disabled={busy}>JSON</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          <label className="grid gap-2 text-sm">
            API key
            <select className={field} value={keyId} disabled={!allowed || busy || !keys.length} onChange={(event) => selectKey(event.target.value)}>
              {!keys.length && <option value="">No active, recoverable API keys</option>}
              {keys.map((key) => <option key={key.id} value={key.id}>{key.name} · {key.prefix}</option>)}
            </select>
          </label>
          {editor === "json" ? (
            <label className="grid gap-2 text-sm">Request JSON
              <textarea className={field + " min-h-72 resize-y font-mono"} value={json} onChange={(event) => setJson(event.target.value)} spellCheck={false} required />
            </label>
          ) : <>
            {showText && <label className="grid gap-2 text-sm">
              {trace ? "Trace messages" : workload === "document" ? "Document text" : typed ? "State" : "Text to classify"}
              {trace && <span className="text-xs text-muted-foreground">Paste a JSON array in time order. Include user requests, agent replies and tool results.</span>}
              {workload === "document" && <span className="text-xs text-muted-foreground">Paste plain text here. The playground accepts requests under 1 MB.</span>}
              <textarea className={field + (trace ? " min-h-56 resize-y font-mono text-xs" : " min-h-28 resize-y")} value={text} onChange={(event) => edit("text", event.target.value)} required={!acceptsMedia} />
            </label>}
            <label className="grid gap-2 text-sm">
              Instructions
              <textarea className={field + " min-h-16 resize-y"} value={instructions} onChange={(event) => edit("instructions", event.target.value)} required={typed} />
            </label>
            {!typed || question !== "noul" ? (
              <label className="grid gap-2 text-sm">{question === "score" && typed ? "Ordered criteria, separated by commas" : "Labels, separated by commas"}
                <input className={field} value={labels} onChange={(event) => edit("labels", event.target.value)} required />
              </label>
            ) : null}
            {!typed && allowMulti && <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={multi} onChange={(event) => setMulti(event.target.checked)} /> Allow multiple labels
            </label>}
            {typed && <label className="grid gap-2 text-sm">Question type
              <select className={field} value={question} onChange={(event) => setQuestion(event.target.value)}>
                <option value="choice">Choice</option><option value="noul">Yes / no (Noul)</option><option value="score">Score</option>
              </select>
            </label>}
            {acceptsMedia && <div className="grid gap-1">
              <label className="grid gap-2 text-sm">Attachment <span className="text-xs text-muted-foreground">Required · image, audio, video or PDF up to 650 KB</span>
                {!media && <input type="file" required className={field} accept="image/jpeg,image/png,image/webp,image/gif,audio/*,video/mp4,video/webm,application/pdf"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file && file.size > 650_000) {
                      event.target.value = "";
                      setMedia(undefined);
                      setError("Choose an attachment under 650 KB.");
                    } else { setMedia(file); setError(""); }
                  }} />}
                {media && <span className="break-all text-xs text-muted-foreground">Selected file · {media.name}</span>}
              </label>
              {media && <button type="button" className="justify-self-start text-xs underline" onClick={() => setMedia(undefined)}>Remove file</button>}
            </div>}
            {!trace && <details className="text-sm" open={typed || model.id !== DEFAULT_MODEL || undefined}>
              <summary className="cursor-pointer">Advanced · {modelId}</summary>
              <div className="mt-4 grid gap-4">
                <Tabs value={mode} onValueChange={(value) => {
                  if (value !== "classify" && value !== "systemone") return;
                  if (value === "systemone" && model.id === "classifier-smart") {
                    setModel(CLASSIFIERS[0]);
                    setPinned(false);
                  }
                  setMode(value); setEditor("form"); setResult(undefined); setError("");
                }}>
                  <TabsList aria-label="API endpoint">
                    <TabsTrigger value="classify" disabled={busy}>Classification</TabsTrigger>
                    <TabsTrigger value="systemone" disabled={busy}>Typed decision</TabsTrigger>
                  </TabsList>
                </Tabs>
                <div className="grid gap-2">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="grid gap-2 text-sm">Model
                      <select className={field} value={model.id} onChange={(event) => {
                        const next = CLASSIFIERS.find(m => m.id === event.target.value)!;
                        setModel(next);
                        setProvider("");
                        setPinned(false);
                        setError("");
                      }}>
                        {CLASSIFIERS.filter(m => m.id === DEFAULT_MODEL || (acceptsMedia ? m.id === "classifier-omni" : m.id !== "classifier-omni" && (!typed || m.id !== "classifier-smart"))).map(m =>
                          <option key={m.id} value={m.id}>{m.id}</option>)}
                      </select>
                    </label>
                    {providers.length > 0 && <label className="grid gap-2 text-sm">Provider
                      <select className={field} value={provider} onChange={(event) => setProvider(event.target.value)}>
                        <option value="">Automatic</option>
                        {providers.map(id => <option key={id} value={id}>{id}</option>)}
                      </select>
                    </label>}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={pinned} onChange={e => setPinned(e.target.checked)} /> Pin {model.version}</label>
                    <a className="underline" href={`/models#${model.id}`}>Pricing and limits</a>
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">{model.access} · {model.pricing}</p>
                </div>
              </div>
            </details>}
          </>}
          {!allowed && <p className="text-sm text-muted-foreground">A workspace owner or admin can run requests here.</p>}
          {allowed && !keyId && <Link className="text-sm underline" to="/app/keys">Create an API key</Link>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={busy || !allowed || !keyId}>{busy ? "Running…" : "Run request"}</Button>
            <span className="text-xs text-muted-foreground">{trace ? `$${INPUT_PRICE_PER_MILLION} per million selected trace input tokens.` : "Standard API pricing applies."}</span>
          </div>
        </form>
        <section aria-label="Result" className="flex min-h-56 min-w-0 flex-col gap-4 rounded-xl border border-border p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-medium">Result</h2>
            <Tabs value={resultMode} onValueChange={setResultMode}>
              <TabsList aria-label="Result format">
                <TabsTrigger value="preview">Preview</TabsTrigger>
                <TabsTrigger value="json" disabled={!result}>JSON</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {busy && <p role="status" className="text-sm text-muted-foreground">Waiting for the API…</p>}
          {!result && !error && !busy && <p className="text-sm text-muted-foreground">Run a request to see the response here.</p>}
          {result && <>
            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums text-muted-foreground">
              <Badge variant={result.ok ? "secondary" : "destructive"}>HTTP {result.status}</Badge>
              <span>{result.elapsedMs.toLocaleString()} ms</span>
              {result.costUsd !== null && <span>${result.costUsd}</span>}
              {result.requestId && <span className="break-all">{result.requestId}</span>}
            </div>
            {route?.requested && <p className="break-words font-mono text-xs">{route.requested}{route.workload === "trace" && " · agent trace"}</p>}
            {resultMode === "preview" && result.ok ? <ResponsePreview output={output} /> : (
              <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-4 text-xs leading-6">{pretty}</pre>
            )}
            <div><CopyButton value={pretty} label="Copy response" /></div>
          </>}
        </section>
      </div>
    </div>
  );
}
