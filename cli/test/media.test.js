import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const bin = fileURLToPath(new URL("../classify.js", import.meta.url));

// A bad file must not drop later rows. Hidden files and symlinks must never
// reach the server, even when responses arrive out of order or need a retry.
test("directory classification through the CLI and Node package", async t => {
  const dir = await mkdtemp(join(tmpdir(), "media-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, "nested"));
  await mkdir(join(dir, ".private"));
  for (const file of ["photo.JPG", ".private/no.mp4", "sound.m4a", "nested/clip.mp4", "notes.txt", ".hidden.wav"])
    await writeFile(join(dir, file), file);
  await symlink(join(dir, ".private"), join(dir, "link"));
  await symlink(join(dir, "notes.txt"), join(dir, "link.jpg"));
  const requests = [];
  let active = 0, peak = 0;
  const api = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    requests.push({ url: req.url, auth: req.headers.authorization, body });
    if (requests.length === 1) return res.writeHead(429, { "retry-after": "0.01" }).end("{}");
    peak = Math.max(peak, ++active);
    await new Promise(r => setTimeout(r, body.images ? 70 : 30));
    active--;
    const answer = { type: "choice", choice: "wolf", confidence: .9, probabilities: { wolf: .9, other: .1 } };
    if (body.images && body.questions.label.instructions === "invalid") answer.choice = "unknown";
    res.writeHead(200, { "x-usage-cost-usd": "0.000010000" });
    res.end(JSON.stringify({ model: "gemini-decision-2", answers: { label: answer }, usage: { input_tokens: 100, output_tokens: 0 } }));
  });
  t.after(() => api.close());
  await new Promise(resolve => api.listen(0, "127.0.0.1", resolve));
  const endpoint = "http://127.0.0.1:" + api.address().port;
  const run = (...args) => exec(process.execPath, [bin, "wolf,other", "--api-key", "fixture", "--endpoint", endpoint, ...args]);
  const { stdout } = await run("--dir", dir, "--recursive", "--json", "--concurrency", "2", "-i", "Identify animals");
  const rows = stdout.trim().split("\n").map(JSON.parse);
  assert.deepEqual(rows.map(r => r.path), ["nested/clip.mp4", "photo.JPG", "sound.m4a"]);
  assert.ok(rows.every(r => r.label === "wolf" && r.confidence === .9 && !r.converted && r.cost_usd === .00001));
  assert.equal(peak, 2);
  assert.equal(requests.length, 4);
  for (const { url, auth, body } of requests) {
    assert.equal(url, "/v1/systemone");
    assert.equal(auth, "Bearer fixture");
    assert.deepEqual(body.questions.label, { type: "choice", criteria: { wolf: "wolf", other: "other" }, instructions: "Identify animals" });
    assert.equal(body.state, "");
    assert.match((body.images || body.media)[0], /^data:(video\/mp4|image\/jpeg|audio\/mp4);base64,/);
  }
  await assert.rejects(run("--dir", dir, "--concurrency", "0"), /concurrency/);
  await assert.rejects(run("--file", join(dir, "link.jpg")), /file|link/);
  assert.equal(requests.length, 4);
  await assert.rejects(run("--dir", dir, "--json", "-i", "invalid"), error => {
    const results = error.stdout.trim().split("\n").map(JSON.parse);
    return error.code === 1 && results.length === 3 && !!results[1].error && results[2].label === "wolf";
  });
  const { classifyDirectory } = await import("../media.js");
  const output = [];
  for await (const row of classifyDirectory(dir, ["wolf", "other"], { apiKey: "fixture", endpoint })) output.push(row);
  assert.deepEqual(output, rows);
});
