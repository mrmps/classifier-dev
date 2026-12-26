export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="17.42 13.49 79.27 79.27"><style>path{fill:#0a0a0a}@media (prefers-color-scheme:dark){path{fill:#fff}}</style><path fill-rule="evenodd" d="M32.21 20.36L32.20 20.36L32.19 20.36L32.18 20.36L32.18 20.37L32.18 20.38L32.28 21.27L32.30 22.19L32.29 23.14L32.26 24.11L32.22 25.08L32.17 26.05L32.12 27.03L32.06 28.01L32.01 28.98L31.96 29.96L31.93 30.92L31.91 31.88L31.90 32.83L31.92 33.76L31.96 34.68L31.96 34.69L32.02 35.59L32.12 36.48L32.25 37.35L32.41 38.20L32.61 39.02L32.85 39.82L32.86 39.82L33.14 40.59L33.14 40.60L33.48 41.34L33.86 42.06L34.30 42.74L34.79 43.39L34.80 43.39L35.35 44.01L35.95 44.59L35.96 44.59L36.63 45.13L37.36 45.63L37.36 45.64L38.16 46.10L39.03 46.53L39.96 46.91L40.97 47.25L42.05 47.55L43.20 47.80L43.74 47.89L43.74 49.01L42.97 48.75L42.96 48.75L41.83 48.43L40.74 48.19L39.69 48.02L38.68 47.92L37.72 47.89L36.79 47.92L35.91 48.02L35.90 48.02L35.06 48.19L34.25 48.41L33.47 48.70L32.73 49.04L32.02 49.44L31.35 49.89L30.70 50.39L30.08 50.94L29.49 51.53L28.93 52.16L28.39 52.83L28.39 52.84L27.87 53.54L27.86 53.54L27.36 54.28L26.88 55.05L26.41 55.85L25.96 56.67L25.52 57.51L25.09 58.36L24.66 59.23L24.25 60.11L23.84 61.00L23.42 61.89L23.01 62.77L22.60 63.66L22.18 64.54L21.76 65.40L21.32 66.24L20.86 67.05L20.36 67.79L20.36 67.80L20.36 67.81L20.36 67.82L20.37 67.82L20.38 67.82L21.27 67.72L22.19 67.70L23.14 67.71L24.11 67.74L25.08 67.78L26.05 67.83L27.03 67.88L28.01 67.94L28.98 67.99L29.96 68.04L30.92 68.07L31.88 68.09L32.83 68.10L33.76 68.08L34.68 68.04L34.69 68.04L35.59 67.98L36.48 67.88L37.35 67.75L38.20 67.59L39.02 67.39L39.82 67.15L39.82 67.14L40.59 66.86L40.60 66.86L41.34 66.52L42.06 66.14L42.74 65.70L43.39 65.21L43.39 65.20L43.76 64.87L43.77 64.87L43.77 64.86L43.77 62.51L49.99 62.51L50.01 62.51L56.24 62.51L56.24 68.74L49.99 68.74L49.99 75.01L56.24 75.01L56.26 75.01L62.49 75.01L62.49 81.26L68.76 81.26L68.76 75.01L68.76 74.99L68.76 68.74L62.51 68.74L62.51 62.51L62.51 62.49L62.51 56.26L62.51 56.24L62.51 50.01L68.76 50.01L68.76 43.76L75.01 43.76L75.01 37.51L75.01 37.49L75.01 31.24L68.76 31.24L68.74 31.24L62.51 31.24L62.49 31.24L56.24 31.24L56.24 37.49L50.01 37.49L50.01 31.26L50.01 31.24L50.01 24.99L43.74 24.99C40.2 23.9 36.2 21.6 32.21 20.36ZM56.26 49.99L56.24 49.99L50.01 49.99L50.01 43.76L56.26 43.76L56.26 37.51L62.49 37.51L62.51 37.51L68.74 37.51L68.74 43.74L62.49 43.74L62.49 49.99ZM68.76 18.74L62.49 18.74L62.49 25.01L68.76 25.01ZM87.49 31.24L87.49 37.51L93.76 37.51L93.76 31.24ZM87.51 43.74L81.24 43.74L81.24 50.01L87.51 50.01ZM74.99 56.24L74.99 62.51L81.26 62.51L81.26 56.24ZM74.99 81.24L74.99 87.51L81.26 87.51L81.26 81.24Z"/></svg>`;

/**
 * Social crawlers cannot read Open Graph tags out of text/plain, but the whole
 * point of this site is that humans and agents get plain text. So only known
 * unfurlers are served HTML; everyone else, including browsers and curl, still
 * gets the plain-text document.
 */
export const UNFURLERS =
  /facebookexternalhit|twitterbot|slackbot|discordbot|linkedinbot|whatsapp|telegrambot|pinterest|redditbot|embedly|quora link preview|skypeuripreview|bingpreview|vkshare|iframely|mastodon|bluesky|opengraph/i;

export function unfurlHtml(): string {
  const title = "classifier.dev";
  const desc = "Zero-shot text classification over plain HTTP. No API key, no account.";
  const image = "https://classifier.dev/site/public/brand/og.png";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="classifier.dev">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="https://classifier.dev">
<meta property="og:image" content="${image}">
<meta property="og:image:alt" content="classifier.dev">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${desc}">
<meta name="twitter:image" content="${image}">
<meta name="twitter:image:alt" content="classifier.dev">
<link rel="icon" href="/site/public/brand/favicon.svg" type="image/svg+xml">
</head><body><pre>curl classifier.dev/spam,not+spam/Win+a+free+iPhone</pre></body></html>`;
}
