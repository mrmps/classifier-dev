import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";

const origin = process.env.CLASSIFIER_TEST_ORIGIN || "https://classifier.dev";
const key = process.env.CLASSIFY_API_KEY;
const checks = [];
const catalog = await (await fetch(origin + "/v1/models")).json();
assert.ok(catalog.models.some((m) => m.name === "classifier-long"));
assert.equal(catalog.default_model, "classifier-auto");
assert.equal(catalog.classifiers.length, 5);
async function send(body, status, funded = false, endpoint = "classify") {
  const r = await fetch(origin + "/v1/" + endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      ...(funded && { authorization: "Bearer " + key }),
    },
    body: JSON.stringify({ ...body, share_data: false }),
  });
  const data = await r.json();
  assert.equal(r.status, status, JSON.stringify(data).slice(0, 250));
  if (r.ok) {
    assert.ok(data.classifier.latency_ms >= 0);
    assert.equal(
      data.classifier.cost_usd,
      Number(r.headers.get("x-usage-cost-usd") || 0),
    );
  }
  checks.push({
    model: body.model,
    endpoint,
    funded,
    status,
    code: data.code,
    route: data.classifier,
  });
  return data;
}
const labels = ["billing", "support"];
const input = "I was charged twice for my invoice.";
for (const n of [4, 5, 9]) {
  const inputs = Array(n).fill(input);
  const legacy = await send({ inputs, labels }, 200, !!key);
  const auto = await send(
    { model: "classifier-auto-v1", inputs, labels },
    200,
    !!key,
  );
  assert.deepEqual(
    auto.results.map((r) => r.label),
    legacy.results.map((r) => r.label),
  );
  assert.equal(auto.classifier.resolved, "classifier-fast");
}
const fast = await send(
  { input, labels, model: "classifier-fast", provider_model: "jev-1.13.0" },
  200,
);
assert.equal(fast.classifier.provider_model, "jev-1.13.0");
await send({ input, labels, model: "classifier-smart" }, 403);
await send({ input, labels, model: "classifier-fast", tier: "smart" }, 400);
await send({ input, labels, model: "classifier-auto-v2" }, 400);
await send({ input, labels, model: "classifier-long" }, 402);
const image =
  "data:image/webp;base64," +
  (await readFile("public/site/assets/ex/photos/237.webp")).toString("base64");
const photo = { input: image, labels: ["dog", "car"] };
await send(photo, 402);
if (key) {
  await send({ input, labels, model: "classifier-smart-v1" }, 200, true);
  const long = await send(
    { input, labels, model: "classifier-long-v1" },
    200,
    true,
  );
  assert.equal(long.results[0].label, "billing");
  for (const provider_model of ["d1.3", "gemini-decision-2"]) {
    const res = await send(
      { ...photo, provider_model, model: "classifier-omni" },
      200,
      true,
    );
    assert.equal(res.classifier.provider_model, provider_model);
    assert.equal(res.results[0].label, "dog");
  }
  const typed = await send(
    {
      model: "classifier-auto",
      images: [image],
      state: "",
      questions: {
        label: {
          type: "choice",
          instructions: "Main subject?",
          criteria: { dog: null, car: null },
        },
      },
    },
    200,
    true,
    "systemone",
  );
  assert.equal(typed.model, "d1.3");
  assert.equal(typed.answers.label.choice, "dog");
}
await mkdir("captures", { recursive: true });
await writeFile(
  "captures/model-family.json",
  JSON.stringify({ origin, checks }, null, 2),
);
console.log(checks.length, "checks passed");
