import { pct, accuracy } from "./vsjev";
import { SITE, SITE_UPDATED } from "./wellknown";

export const AGENT_PROMPT =
  "Set up the classifier.dev skill: run `npx skills add https://classifier.dev`, " +
  "then read https://classifier.dev/skill.md and follow it all the way through.";

/**
 * Structured data for the home page: what this is, that it is free, who runs
 * it, and the three questions agents ask first. JSON-LD is how crawlers and
 * answer engines read identity without parsing prose.
 */
export const JSON_LD = () => {
  const graph = [
    {
      "@type": "SoftwareApplication",
      "@id": "https://classifier.dev/#app",
      name: SITE.name,
      alternateName: "classifier.dev API",
      url: "https://classifier.dev/",
      description: SITE.tagline + " Send text and a list of labels, get back the label that fits and a calibrated confidence. Up to 1,000 texts per request.",
      applicationCategory: "DeveloperApplication",
      applicationSubCategory: "Text classification API",
      operatingSystem: "Any",
      softwareVersion: "1.0.0",
      dateModified: SITE_UPDATED,
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD", availability: "https://schema.org/InStock", url: "https://classifier.dev/pricing", description: "Free within per-IP limits: 3,000 classifications a minute on the fast tier." },
      featureList: ["Zero-shot classification into your own labels", "Calibrated confidence per answer", "1,000 texts per request", "Multi-label mode", "MCP server", "CLI", "Free Fast classification without an API key"],
      author: { "@id": "https://classifier.dev/#author" },
      publisher: { "@id": "https://classifier.dev/#org" },
      sameAs: [SITE.repo, SITE.author.x, "https://www.npmjs.com/package/classifier-dev", "https://github.com/mrmps/classifier-dev/tree/python-v0.3.0/sdk/python", "https://pkg.go.dev/github.com/mrmps/classifier-dev/sdk/go", "https://registry.modelcontextprotocol.io/v0/servers?search=dev.classifier"],
      softwareHelp: { "@type": "CreativeWork", url: "https://classifier.dev/developers" },
      installUrl: "https://classifier.dev/mcp-setup",
      license: "https://github.com/mrmps/classifier-dev/blob/main/LICENSE",
    },
    {
      "@type": "Service",
      "@id": "https://classifier.dev/#service",
      name: "Text classification as a service",
      serviceType: "Zero-shot text classification API",
      provider: { "@id": "https://classifier.dev/#org" },
      areaServed: "Worldwide",
      url: "https://classifier.dev/",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD", url: "https://classifier.dev/pricing" },
      termsOfService: "https://classifier.dev/terms",
      availableChannel: [
        { "@type": "ServiceChannel", serviceUrl: "https://classifier.dev/v1/classify", name: "REST API" },
        { "@type": "ServiceChannel", serviceUrl: "https://classifier.dev/mcp", name: "MCP server" },
      ],
    },
    {
      "@type": "BreadcrumbList",
      "@id": "https://classifier.dev/#breadcrumbs",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "classifier.dev", item: "https://classifier.dev/" },
        { "@type": "ListItem", position: 2, name: "Developers", item: "https://classifier.dev/developers" },
        { "@type": "ListItem", position: 3, name: "Benchmark", item: "https://classifier.dev/benchmark" },
        { "@type": "ListItem", position: 4, name: "MCP setup", item: "https://classifier.dev/mcp-setup" },
      ],
    },
    {
      "@type": "WebAPI",
      "@id": "https://classifier.dev/#api",
      name: "classifier.dev API",
      url: "https://classifier.dev/",
      documentation: "https://classifier.dev/openapi.json",
      description: "REST and MCP interfaces for zero-shot text classification. No authentication.",
      provider: { "@id": "https://classifier.dev/#org" },
      termsOfService: "https://classifier.dev/terms",
    },
    {
      "@type": "Organization",
      "@id": "https://classifier.dev/#org",
      name: SITE.name,
      url: "https://classifier.dev/",
      logo: "https://classifier.dev/favicon.svg",
      founder: { "@id": "https://classifier.dev/#author" },
      sameAs: [SITE.repo, SITE.author.x, "https://github.com/mrmps", "https://www.npmjs.com/package/classifier-dev"],
      contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: SITE.email, url: "https://classifier.dev/contact", availableLanguage: "English" },
      address: { "@type": "PostalAddress", addressLocality: "San Francisco", addressRegion: "CA", addressCountry: "US" },
    },
    {
      "@type": "Person",
      "@id": "https://classifier.dev/#author",
      name: SITE.author.name,
      url: SITE.author.x,
      sameAs: [SITE.author.x, "https://twitter.com/michael_chomsky", "https://github.com/mrmps", "https://www.npmjs.com/~mrmps"],
    },
    {
      "@type": "WebSite",
      "@id": "https://classifier.dev/#site",
      url: "https://classifier.dev/",
      name: SITE.name,
      publisher: { "@id": "https://classifier.dev/#org" },
      inLanguage: "en",
    },
    {
      "@type": "FAQPage",
      "@id": "https://classifier.dev/#faq",
      mainEntity: [
        {
          "@type": "Question",
          name: "Do I need an API key to use classifier.dev?",
          acceptedAnswer: { "@type": "Answer", text: "Fast classification is free without a key, up to 3,000 classifications a minute and 20,000 a day per IP. Smart requires a funded workspace key or a partner key." },
        },
        {
          "@type": "Question",
          name: "When should an agent call classifier.dev instead of classifying text itself?",
          acceptedAnswer: { "@type": "Answer", text: "When reading the input is the expensive part: filtering search results before opening them, bucketing logs or tickets, routing a pipeline branch by label. One request classifies up to 1,000 texts in about a second. Under about five items you can already see, just decide yourself." },
        },
        {
          "@type": "Question",
          name: "How accurate is it, and what does the confidence mean?",
          // The accuracies are the measured ones the table above carries, not a
          // transcription that the next `npm run vs-jev` would leave behind.
          acceptedAnswer: { "@type": "Answer", text: `In our earlier 400-item tests the fast tier scored ${pct(accuracy("ag_news", "jev"))} on four-way AG News and ${pct(accuracy("emotion", "jev"))} on six-way emotion. The paid Smart tier scored ${pct(accuracy("ag_news", "smart"))} and ${pct(accuracy("emotion", "smart"))}, respectively. The confidence is calibrated: answers at or above 0.9 were right 82-92% of the time, answers under 0.5 about 30-60%. Details at classifier.dev/benchmark.` },
        },
        {
          "@type": "Question",
          name: "Can I run classifier.dev in my own cloud, or keep my texts private?",
          acceptedAnswer: { "@type": "Answer", text: "On request. A dedicated deployment in your own cloud account (AWS, GCP or another), private end-to-end encrypted inference, and higher accuracy or lower latency from a model tuned to your data are available by arrangement. Email contact@classifier.dev or book a call at https://cal.com/michaelsf/coffee. Terms at classifier.dev/pricing." },
        },
        {
          "@type": "Question",
          name: "Can I use it from Claude or ChatGPT?",
          acceptedAnswer: { "@type": "Answer", text: "Yes. It is an MCP server at https://classifier.dev/mcp (Streamable HTTP, no auth). Add it as a custom connector in Claude, as a developer-mode app in ChatGPT, or with `claude mcp add --transport http classifier https://classifier.dev/mcp`. Steps at classifier.dev/mcp-setup." },
        },
      ],
    },
  ];
  return `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>`;
};

/**
 * WebMCP: the same classify tool, registered on the page for browser agents
 * (Chrome's origin trial, the ChatGPT desktop browser). Feature-detected, so
 * a browser without document.modelContext runs none of it.
 */
export const WEBMCP_SCRIPT = `<script>
(() => {
  const mc = document.modelContext || navigator.modelContext;
  if (!mc || typeof mc.registerTool !== "function") return;
  const classify = async (body) => {
    const r = await fetch("https://classifier.dev/v1/classify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || ("HTTP " + r.status));
    return j;
  };
  mc.registerTool({
    name: "classify_texts",
    description: "Sort up to 1,000 texts into exactly one of your own labels each, with a calibrated 0-1 confidence per answer. Use for triage, routing, filtering and bucketing many items without reading them all. No API key.",
    inputSchema: { type: "object", properties: {
      inputs: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 1000, description: "Texts to classify, results come back in order." },
      labels: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 100, description: "Category names, 2 to 100." },
      instructions: { type: "string", description: "Optional extra criteria." } }, required: ["inputs", "labels"] },
    annotations: { readOnlyHint: true, idempotentHint: true },
    async execute({ inputs, labels, instructions }) { return classify({ inputs, labels, instructions }); }
  });
  mc.registerTool({
    name: "classify_multi_label",
    description: "Tag each text with every label that applies (possibly none), with an independent 0-1 score per label. Up to 1,000 texts.",
    inputSchema: { type: "object", properties: {
      inputs: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 1000 },
      labels: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 100 },
      max_labels: { type: "integer", minimum: 1, description: "Cap per text." } }, required: ["inputs", "labels"] },
    annotations: { readOnlyHint: true, idempotentHint: true },
    async execute({ inputs, labels, max_labels }) { return classify({ inputs, labels, multi: true, max_labels }); }
  });
})();
</script>`;
