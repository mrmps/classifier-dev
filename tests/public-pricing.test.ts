import { siteHomeHtml as homeHtml } from "../src/site/home";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { BILLING_PLANS, formatCreditsUsd } from "../src/lib/billing";
import { PRICING } from "../src/pages";
import { pricingHtml } from "../src/pricingui";

import worker, { type Env } from "../src/index";

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext;

test("public navigation exposes pricing and the WorkOS entry points", () => {
  const html = homeHtml();
  expect(html).toContain('class="nav__link"');
  expect(html).toContain('href="/pricing"');
  expect(html).toContain('href="/login">Log in</a>');
  expect(html).toContain('href="/auth/sign-up">Start for free</a>');
  expect(html).toContain('href="/chat"');
  expect(html).toContain('href="/openapi.json"');
  expect(html).toContain('href="/skill.md"');
  expect(html).toContain('href="/llms.txt"');
  expect(html).toContain('aria-label="Menu"');
  expect(html).not.toContain('href="/pro"');
});

test("authenticated navigation replaces account entry points with the dashboard", () => {
  const html = pricingHtml(true);
  expect(html).toContain('href="/app">Dashboard</a>');
  expect(html).not.toContain('href="/login"');
  expect(html).not.toContain('class="nav__login" href="/login"');
});

test("the public worker renders authenticated navigation as a cookie variant", async () => {
  const response = await worker.fetch(
    new Request("https://classifier.dev/", {
      headers: { Accept: "text/html" },
    }),
    {} as Env,
    ctx,
    { viewer: { signedIn: true } },
  );
  const html = await response.text();

  expect(html).toContain('href="/app">Dashboard</a>');
  expect(response.headers.get("Vary")).toContain("cookie");
});

test("chat stays above public navigation", () => {
  const css = ["styles", "signal"].map(name => readFileSync(new URL(`../public/site/${name}.css`, import.meta.url), "utf8")).join("\n");
  const headerLayer = Number(/\.nav\{[^}]*z-index:(\d+)/.exec(css)?.[1]);
  const chatLayer = Number(/\.chat\{[^}]*z-index:(\d+)/.exec(css)?.[1]);
  expect(headerLayer).toBeGreaterThan(0);
  expect(headerLayer).toBeLessThan(chatLayer);
  expect(pricingHtml()).toContain('id="chat" aria-label="Chat"');
});

test("the mobile menu starts closed and links to pricing", () => {
  const html = pricingHtml();
  expect(html).toContain('aria-expanded="false" aria-controls="menu"');
  expect(html).toContain('class="menu" id="menu" hidden');
  expect(html).toContain('class="menu__row" href="/pricing"');
});

test("desktop navigation uses the shared site theme and actions", () => {
  const html = pricingHtml();
  expect(html).toContain('href="/site/signal.css"');
  expect(html).toContain('class="nav__actions"');
  expect(html).toContain('href="/login">Log in</a>');
});

test("pricing renders workspace plans and Pro rate limits", () => {
  const html = pricingHtml();
  expect(html).toContain('aria-label="Plans"');
  expect(html).toContain('value="plan.pro.rate">10×</data> rate limits');
  expect(html).toContain('class="cells cells--4 plans"');
  expect(html).toContain('href="/auth/sign-up">Start for free');
  expect(html).toContain(`value="plan.pro.price">$${BILLING_PLANS.pro.priceCents / 100}</data>`);
  expect(html).toContain('value="plan.pro.included">$20</data>');
  expect(html).toContain('value="rate.input">$0.042</data>');
  expect(html).toContain('value="rate.smart">$2</data>');
  expect(html).toContain('value="rate.classifier-long">$0.042</data>');
  expect(html).toContain('href="/docs#classifier-long"');
  expect(html).toContain('<td class="n">Paid only</td>');
  expect(html).toContain('href="/auth/sign-up?returnTo=/app/plans"');
  expect(html).not.toContain("classifier_pro_");
  expect(html).toContain("30,000/min · 200,000/day");
  expect(html).toContain("shared across workspace keys and agents");
  expect(html).not.toContain("/pricing/manage");
  expect(PRICING).toContain(formatCreditsUsd(BILLING_PLANS.free.includedCredits));
  expect(PRICING).toContain(formatCreditsUsd(BILLING_PLANS.pro.includedCredits));
});
