// Run from cli/ with a funded CLASSIFY_API_KEY. Uses the public demo photo.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import * as client from "./media.js";

const run = async (...args) => JSON.parse((await promisify(execFile)(process.execPath,
  [fileURLToPath(new URL("classify.js", import.meta.url)), ...args, "--json"],
  { env: { ...process.env, CLASSIFY_NO_UPDATE_CHECK: "1" } })).stdout);
const catalog = await run("models");
const ids = (await client.listModels()).map(m => m.id);
assert.deepEqual(catalog.map(m => m.id), ids);
for (const id of ["auto", "fast", "smart", "omni", "long"]) assert.ok(ids.includes("classifier-" + id));
const labels = ["billing", "technical"];
const text = "I have been charged twice for my invoice.";
const legacy = await run(labels.join(","), text, "--no-share-data");
const fast = await run(labels.join(","), text, "--model", "classifier-fast-v1", "--no-share-data");
const auto = await client.classify(text, labels, { shareData: false });
assert.equal(fast.classifier.resolved, "classifier-fast");
assert.equal(auto.classifier.resolved, "classifier-fast");
assert.equal(fast.label, legacy.label);
assert.equal(auto.results[0].label, legacy.label);
const image = fileURLToPath(new URL("../public/site/assets/ex/photos/237.webp", import.meta.url));
const photo = await client.classifyFile(image, ["dog", "car"], { model: "classifier-omni", providerModel: "d1.3" });
const pinned = await run("dog,car", "--file", image, "--provider-model", "gemini-decision-2");
assert.equal(photo.label, "dog");
assert.equal(pinned.label, photo.label);
assert.equal(photo.classifier.provider_model, "d1.3");
assert.equal(pinned.classifier.provider_model, "gemini-decision-2");
const report = { ids, legacy, fast, auto, photo, pinned };
const captures = new URL("../captures/", import.meta.url);
await mkdir(captures, { recursive: true });
await writeFile(new URL("node-models.json", captures), JSON.stringify(report, null, 2));
console.log("Node SDK and CLI models verified. See captures/node-models.json");
