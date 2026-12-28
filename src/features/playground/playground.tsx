import { useState, type FormEvent } from "react";
import { useLocation, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AppSnapshot } from "@/server/contracts";
import { Redact } from "./redact";
import { runPlayground } from "./playground.functions";

const example = {
  text: "The app crashes every time I export an invoice.",
  instructions: "Route this customer message to the appropriate team.",
  labels: "bug, billing, feature request",
};

const field = "w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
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
    return [{ name, label, confidence: typeof record.confidence === "number" ? record.confidence : null }];
  });
  if (!decisions.length) return <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-4 text-xs leading-6">{JSON.stringify(output, null, 2)}</pre>;
  return <dl className="grid gap-3">
    {decisions.map(({ name, label, confidence }) => (
      <div key={name} className="rounded-lg bg-muted/50 px-4 py-3">
        <dt className="text-xs text-muted-foreground">{name}</dt>
        <dd className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
          <span className="break-words text-base font-medium">{label}</span>
          {confidence !== null && <span className="text-xs text-muted-foreground">{confidence.toLocaleString("en-US", { style: "percent", maximumFractionDigits: 1 })} confidence</span>}
        </dd>
      </div>
    ))}
  </dl>;
}

export default function Playground({ snapshot, onRun }: { snapshot: AppSnapshot; onRun: () => void }) {
  const search = new URLSearchParams(useLocation({ select: (location) => location.searchStr }));
  const preset = search.get("preset");
  const [mode, setMode] = useState<Mode>(search.get("mode") === "systemone" ? "systemone" : "classify");
  const [redacting, setRedacting] = useState(false);
  const [editor, setEditor] = useState("form");
  const [text, setText] = useState(example.text);
  const [instructions, setInstructions] = useState(example.instructions);
  const [labels, setLabels] = useState(example.labels);
  const [tier, setTier] = useState(preset === "smart" ? "smart" : "fast");
  const [multi, setMulti] = useState(false);
  const [question, setQuestion] = useState("choice");
  const [model, setModel] = useState(preset && ["classifier-long", "jev-latest", "gemini-decision-2"].includes(preset) ? preset : "auto");
  const [media, setMedia] = useState<File>();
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

  function requestBody() {
    if (mode === "classify")
      return { input: text, labels: options, instructions, tier, multi };
    return {
      state: text,
      ...(model !== "auto" ? { model } : {}),
      questions: {
        decision: {
          type: question,
          instructions,
          ...(question === "choice" ? { criteria: Object.fromEntries(options.map((label) => [label, null])) }
            : question === "score" ? { criteria: options } : {}),
        },
      },
    };
  }

  async function switchEditor(value: string) {
    if (value === "json") {
      const body = requestBody();
      const attachment = media && mode === "systemone" ? { media: await dataUrl(media) } : {};
      setJson(JSON.stringify({ ...body, ...attachment }, null, 2));
    }
    setEditor(value);
  }

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !keyId || !allowed) return;
    setError("");
    setResult(undefined);
    setBusy(true);
    try {
      if (editor === "form" && mode === "systemone" && ["jev-latest", "classifier-long"].includes(model) && media)
        throw new Error("Choose automatic routing to use a media attachment.");
      if (editor === "form" && mode === "systemone" && model === "gemini-decision-2" && !media)
        throw new Error("Attach a file or choose Automatic for text-only requests.");
      const attachment = editor === "form" && mode === "systemone" && media ? { media: await dataUrl(media) } : {};
      const response = await runPlayground({ data: {
        workspaceId: snapshot.account.id,
        keyId,
        endpoint: mode,
        body: editor === "json" ? json : JSON.stringify({ ...requestBody(), ...attachment }),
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
  const output = fields?.results ?? fields?.answers ?? responseBody;
  const pretty = result ? JSON.stringify(responseBody, null, 2) : "";
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Playground" description="Run a classification or a typed decision against your workspace API." action={
        <Button variant="outline" render={<a href="/chat" />}>Open classifier chat</Button>
      } />
      <Tabs value={redacting ? "redact" : mode} onValueChange={(value) => {
        setRedacting(value === "redact");
        if (value !== "classify" && value !== "systemone") return;
        setMode(value); setEditor("form"); setResult(undefined); setError("");
      }}>
        <TabsList aria-label="API endpoint">
          <TabsTrigger value="classify" disabled={busy}>Classification</TabsTrigger>
          <TabsTrigger value="systemone" disabled={busy}>Typed decision</TabsTrigger>
          <TabsTrigger value="redact" disabled={busy}>Redact</TabsTrigger>
        </TabsList>
      </Tabs>
      {redacting ? <Redact /> : <div className="grid min-w-0 items-start gap-5 xl:grid-cols-2">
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
            <label className="grid gap-2 text-sm">
              {mode === "classify" ? "Text to classify" : "State"}
              <textarea className={field + " min-h-28 resize-y"} value={text} onChange={(event) => setText(event.target.value)} required={mode === "classify" || !media} />
            </label>
            <label className="grid gap-2 text-sm">
              Instructions
              <textarea className={field + " min-h-16 resize-y"} value={instructions} onChange={(event) => setInstructions(event.target.value)} required={mode === "systemone"} />
            </label>
            {mode === "classify" || question !== "noul" ? (
              <label className="grid gap-2 text-sm">{question === "score" && mode === "systemone" ? "Ordered criteria, separated by commas" : "Labels, separated by commas"}
                <input className={field} value={labels} onChange={(event) => setLabels(event.target.value)} required />
              </label>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              {mode === "classify" ? <>
                <label className="grid gap-2 text-sm">Tier
                  <select className={field} value={tier} onChange={(event) => setTier(event.target.value)}>
                    <option value="fast">Fast</option><option value="smart">Smart</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 self-end py-2 text-sm">
                  <input type="checkbox" checked={multi} onChange={(event) => setMulti(event.target.checked)} /> Allow multiple labels
                </label>
              </> : <>
                <label className="grid gap-2 text-sm">Question type
                  <select className={field} value={question} onChange={(event) => setQuestion(event.target.value)}>
                    <option value="choice">Choice</option><option value="noul">Yes / no (Noul)</option><option value="score">Score</option>
                  </select>
                </label>
                <label className="grid gap-2 text-sm">Model
                  <select className={field} value={model} onChange={(event) => setModel(event.target.value)}>
                    <option value="auto">Automatic</option><option value="jev-latest">Jev</option><option value="gemini-decision-2">Gemini media</option><option value="classifier-long">Classifier Long</option>
                  </select>
                </label>
              </>}
            </div>
            {mode === "systemone" && (
              <label className="grid gap-2 text-sm">Attachment <span className="text-xs text-muted-foreground">Optional image, audio, video or PDF · up to 650 KB</span>
                <input type="file" className={field} accept="image/jpeg,image/png,image/webp,image/gif,audio/*,video/mp4,video/webm,application/pdf"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file && file.size > 650_000) {
                      event.target.value = "";
                      setMedia(undefined);
                      setError("Choose an attachment under 650 KB.");
                    } else { setMedia(file); setError(""); }
                  }} />
              </label>
            )}
          </>}
          {!allowed && <p className="text-sm text-muted-foreground">A workspace owner or admin can run requests here.</p>}
          {allowed && !keyId && <Link className="text-sm underline" to="/app/keys">Create an API key</Link>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={busy || !allowed || !keyId}>{busy ? "Running…" : "Run request"}</Button>
            <span className="text-xs text-muted-foreground">Standard API pricing applies.</span>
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
            {resultMode === "preview" && result.ok ? <ResponsePreview output={output} /> : (
              <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-4 text-xs leading-6">{pretty}</pre>
            )}
            <div><CopyButton value={pretty} label="Copy response" /></div>
          </>}
        </section>
      </div>}
    </div>
  );
}
