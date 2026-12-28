import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";

const patterns = /(?<credential>\b(?:classifier_(?:agent|pro)_|sk[-_](?:live|test)[-_])[-_A-Za-z0-9]{12,}\b)|(?<email>\b[A-Z0-9.!#$%&'*+\-/=?^_`{|}~]{1,64}@(?:[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?\.){1,6}[A-Z]{2,63}\b)|(?<ssn>\b\d{3}-\d{2}-\d{4}\b)|(?<phone>(?<!\w)(?:\+1[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]?\d{3}[ .-]\d{4}(?!\w))|(?<ipv4>\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b)/gi;
const types: Record<string, string> = {
  credential: "API key",
  email: "Email",
  ssn: "US Social Security number",
  phone: "North American phone",
  ipv4: "IPv4 address",
};

export function Redact() {
  const [text, setText] = useState("");
  const [style, setStyle] = useState("numbered");
  const [result, setResult] = useState<{ text: string; counts: Map<string, number> }>();
  function redact() {
    const counts = new Map<string, number>();
    const seen = new Map<string, string>();
    let start = 0;
    let output = "";
    for (const match of text.matchAll(patterns)) {
      const type = Object.keys(types).find((type) => match.groups?.[type]);
      if (!type || match.index === undefined) continue;
      const count = (counts.get(type) ?? 0) + 1;
      counts.set(type, count);
      const fixed = `[${type.toUpperCase()}]`;
      const previous = seen.get(match[0]);
      const marker = style === "numbered" ? previous ?? `[${type.toUpperCase()}_${count}]` : fixed;
      seen.set(match[0], marker);
      output += text.slice(start, match.index) + marker;
      start = match.index + match[0].length;
    }
    setResult({ text: output + text.slice(start), counts });
  }
  return (
    <div className="grid min-w-0 gap-5 xl:grid-cols-2">
      <form className="min-w-0 space-y-4 rounded-xl border border-border p-5" onSubmit={(event) => { event.preventDefault(); redact(); }}>
        <h2 className="text-base font-medium">Redact identifiers</h2>
        <p className="text-sm text-muted-foreground">Runs in your browser. Detects emails, North American phone numbers, US Social Security numbers, IPv4 addresses, and supported API key formats.</p>
        <label className="grid gap-2 text-sm">Text
          <textarea required maxLength={20_000} value={text} onChange={(event) => { setText(event.target.value); setResult(undefined); }}
            className="min-h-48 w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        </label>
        <label className="grid max-w-56 gap-2 text-sm">Placeholders
          <select value={style} onChange={(event) => { setStyle(event.target.value); setResult(undefined); }}
            className="rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <option value="numbered">Numbered by type</option><option value="type">Type only</option>
          </select>
        </label>
        <Button type="submit" disabled={!text.trim()}>Redact text</Button>
      </form>
      <section aria-label="Redacted text" className="min-w-0 space-y-4 rounded-xl border border-border p-5">
        <h2 className="text-base font-medium">Result</h2>
        {result ? <>
          <p role="status" className="text-sm text-muted-foreground">{result.counts.size
            ? [...result.counts].map(([type, count]) => `${types[type]}: ${count}`).join(" · ")
            : "No supported identifiers found."}</p>
          <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-4 text-xs leading-6">{result.text}</pre>
          <CopyButton value={result.text} label="Copy redacted text" />
          <p className="text-xs text-muted-foreground">Review the result for sensitive details before sharing it.</p>
        </> : <p className="text-sm text-muted-foreground">Run redaction to see the result here.</p>}
      </section>
    </div>
  );
}
