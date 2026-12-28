import { Miniflare, convertV4MiniflareOptions, Response as WorkerResponse } from 'miniflare';
import { mkdir, writeFile, readdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { countTokens } from 'gpt-tokenizer/encoding/cl100k_base';

const report = { runtime: 'built Worker in workerd', upstream: 'deterministic HTTP fixtures, not an accuracy benchmark', results: [] };
const calls = [];

// Concurrent batches can arrive in either order. Each batch must preserve
// its internal order and every byte of the source must appear exactly once.
function assertScreened(requests, source) {
  const batches = requests.filter(c => c.screening).map(c => c.body.state.map(s => s.text).join(''));
  assert.equal(batches.reduce((n, batch) => n + batch.length, 0), source.length);
  function matches(offset, remaining) {
    if (!remaining.length) return offset === source.length;
    return remaining.some((batch, i) => remaining.indexOf(batch) === i && source.startsWith(batch, offset) &&
      matches(offset + batch.length, remaining.filter((_, j) => i !== j)));
  }
  assert.ok(matches(0, batches), 'screening batches must exactly reconstruct the input');
}
let mode = 'normal', measuredTokens = 123;
const estimatedTokens = text => {
  let ascii = 0, other = 0;
  for (let i = 0; i < text.length; i++) text.charCodeAt(i) < 128 ? ascii++ : other++;
  return Math.ceil(ascii / 3.5) + other * 2 + 1;
};
const modules = (await readdir('dist/server', { recursive: true })).filter(p => /\.(js|wasm)$/.test(p)).sort((a, b) => a === 'index.js' ? -1 : b === 'index.js' ? 1 : a.localeCompare(b)).map(p => ({ type: p.endsWith('.wasm') ? 'CompiledWasm' : 'ESModule', path: `dist/server/${p}` }));
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: 'long-context', modules, modulesRoot: 'dist/server', compatibilityDate: '2026-08-01', compatibilityFlags: ['nodejs_compat'],
  durableObjects: { LIMITER: { className: 'RateLimiter', useSQLite: true } }, kvNamespaces: ['STATS'],
  bindings: { TYPESAFE_API_KEY: 'fixture', PRIVACY_SALT: 'fixture', ENTERPRISE_API_KEY: 'long-fixture' },
  outboundService: async request => {
    assert.ok(request.url.includes('typesafe.ai'), 'no fallback or chunklaya');
    const body = await request.json();
    const stateTokens = body.state.reduce((sum, state) => sum + estimatedTokens(state.text) + (state.rubric ? estimatedTokens(state.rubric) : 0) + 20, 0);
    const questionTokens = Object.values(body.questions).map(question => estimatedTokens(JSON.stringify(question)) + (question.type === 'choice' ? Object.keys(question.criteria).length * 16 : 0) + 40);
    assert.ok(stateTokens + Math.max(...questionTokens) <= 28000, 'serialized state plus longest question fits');
    assert.ok(stateTokens + questionTokens.reduce((sum, n) => sum + n, 0) <= 48000, 'serialized total request fits');
    const screening = Object.values(body.questions).some(q => Object.hasOwn(q.criteria ?? {}, 'irrelevant'));
    calls.push({ screening, body });
    if (screening && mode === 'slow') await new Promise(resolve => setTimeout(resolve, 11000));
    if (!screening && mode === 'reject-full' && body.state.some(state => state.text.startsWith('DECISIVE START') && state.text.includes('DECISIVE END'))) return WorkerResponse.json({ detail: { error_type: 'max_tokens_exceeded' } }, { status: 400 });
    if (!screening && mode === 'fail-final') return WorkerResponse.json({ detail: { error_type: 'invalid_request' } }, { status: 400 });
    const answers = Object.fromEntries(Object.entries(body.questions).map(([id, q]) => {
      if (q.type === 'noul') return [id, { noul: 0.9 }];
      const labels = Object.keys(q.criteria);
      const state = body.state.find(s => s.id === id) ?? body.state[0];
      const chosen = screening ? (mode === 'none' ? 'irrelevant' : mode === 'all' ? 'relevant' : state.text.includes('DECISIVE') ? 'relevant' : 'irrelevant') : labels[0];
      return [id, { choice: chosen, confidence: 0.99, probabilities: Object.fromEntries(labels.map(k => [k, k === chosen ? 0.99 : 0.005])) }];
    }));
    return WorkerResponse.json({ model: 'jev-1.13.0', usage: { input_tokens: measuredTokens, output_tokens: 0 }, answers });
  },
}] }));
const filler = 'The meeting concerned routine office supplies and calendar arrangements.\n\n';
const document = `DECISIVE START: This contract renews automatically.\n\n${filler.repeat(1500)}DECISIVE END: The renewal clause remains in force.`;
const body = { input: document, labels: ['renewing', 'not-renewing'], instructions: 'Determine whether the contract renews automatically.' };
const send = (payload = body, funded = true) => mf.dispatchFetch('https://classifier.dev/v1/classify', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.99', ...(funded ? { authorization: 'Bearer long-fixture' } : {}) }, body: JSON.stringify(payload) });
try {
  await mf.ready;
  const free = await send(body, false);
  assert.equal(free.status, 402);
  assert.equal((await free.json()).code, 'long_context_payment_required');
  assert.equal(calls.length, 0);
  report.results.push({ name: 'free refusal before provider work', status: 402, calls: 0 });
  const fullDocument = `DECISIVE START\n${filler.repeat(500)}DECISIVE END`;
  assert.ok(fullDocument.length > 32000);
  for (const extra of [{}, { multi: true }, { dimensions: { renewal: ['yes', 'no'], type: ['contract', 'other'] }, labels: undefined }]) {
    const start = calls.length;
    const fullResponse = await send({ ...body, input: fullDocument, ...extra });
    assert.equal(fullResponse.status, 200, await fullResponse.clone().text());
    const full = await fullResponse.json();
    const fullCalls = calls.slice(start);
    assert.ok(fullCalls.length > 0 && fullCalls.every(call => !call.screening));
    assert.ok(fullCalls.every(call => call.body.state.every(state => state.text === fullDocument)));
    assert.equal(full.usage.long_context.full_input_passes, extra.dimensions ? 2 : 1);
    assert.equal(full.usage.long_context.screening_calls, 0);
    assert.equal(full.usage.long_context.omitted_chunks, 0);
    assert.equal(full.pricing.input_tokens, countTokens(fullDocument));
    assert.equal(full.pricing.estimated_usd, countTokens(fullDocument) * 84 / 1e9);
    report.results.push({ name: 'fitting original reaches final intact without screening', mode: extra.dimensions ? 'dimensions' : extra.multi ? 'multi' : 'single', usage: full.usage, pricing: full.pricing });
  }
  mode = 'reject-full';
  for (const extra of [{}, { dimensions: { renewal: ['yes', 'no'], type: ['contract', 'other'] }, labels: undefined }]) {
    const start = calls.length;
    const recovered = await send({ ...body, input: fullDocument, ...extra });
    assert.equal(recovered.status, 200, await recovered.clone().text());
    const payload = await recovered.json();
    const recoveryCalls = calls.slice(start);
    assert.equal(payload.usage.long_context.full_input_passes, 0);
    assert.ok(payload.usage.long_context.screening_calls > 0);
    assertScreened(recoveryCalls, fullDocument.repeat(extra.dimensions ? 2 : 1));
    assert.equal(payload.pricing.estimated_usd, countTokens(fullDocument) * 84 / 1e9);
    report.results.push({ name: 'provider context refusal recovers through honest screening', mode: extra.dimensions ? 'dimensions' : 'single', usage: payload.usage, pricing: payload.pricing });
  }
  mode = 'normal';
  const screenedStart = calls.length;
  const response = await send();
  assert.equal(response.status, 200, await response.clone().text());
  const result = await response.json();
  const stats = result.usage.long_context;
  assert.ok(stats.screened_chunks > 1);
  assert.equal(stats.screened_chunks, stats.chunks);
  assert.equal(stats.context_tokens, countTokens(document));
  assert.equal(result.pricing.input_tokens, countTokens(document));
  assert.equal(result.pricing.input_usd_per_million, 0.084);
  assert.equal(result.pricing.estimated_usd, countTokens(document) * 84 / 1e9);
  assert.equal(result.usage.input_tokens, (calls.length - screenedStart) * measuredTokens);
  assertScreened(calls.slice(screenedStart), document);
  const finalText = calls.slice(screenedStart).filter(c => !c.screening).flatMap(c => c.body.state.map(s => s.text)).join('\n');
  assert.ok(finalText.includes('DECISIVE START') && finalText.includes('DECISIVE END'));
  assert.ok(finalText.indexOf('DECISIVE START') < finalText.indexOf('DECISIVE END'));
  report.results.push({ name: 'all chunks screened, evidence ordered, exact original-context price', response: result });
  measuredTokens = 789;
  const differentlyMetered = await (await send()).json();
  assert.equal(differentlyMetered.pricing.estimated_usd, result.pricing.estimated_usd);
  assert.notEqual(differentlyMetered.usage.input_tokens, result.usage.input_tokens);
  report.results.push({ name: 'retail charge independent of upstream usage', estimatedUsd: result.pricing.estimated_usd });
  const multi = await send({ ...body, multi: true });
  assert.equal(multi.status, 200, await multi.clone().text());
  const dimensions = await send({ items: [document], dimensions: { renewal: ['yes', 'no'], type: ['contract', 'other'] } });
  assert.equal(dimensions.status, 200, await dimensions.clone().text());
  const dimensionsResult = await dimensions.json();
  assert.equal(dimensionsResult.pricing.input_tokens, countTokens(document));
  assert.equal(dimensionsResult.usage.classifications, 2);
  report.results.push({ name: 'multi-label and dimensions, context billed once', dimensions: dimensionsResult });
  mode = 'all';
  const overflow = await (await send({ ...body, input: document.repeat(3) })).json();
  assert.ok(overflow.usage.long_context.omitted_chunks > 0);
  report.results.push({ name: 'selection overflow disclosed', stats: overflow.usage.long_context });
  const escaped = await send({ ...body, input: document.repeat(3), instructions: '\u0001'.repeat(4000),
    labels: Array.from({ length: 32 }, (_, i) => `${i}-${'\u0001'.repeat(190)}`) });
  assert.ok([200, 400].includes(escaped.status), await escaped.clone().text());
  if (escaped.status === 400) assert.equal((await escaped.json()).code, 'long_context_input');
  report.results.push({ name: 'escaped rubrics and labels respect serialized provider budgets', status: escaped.status });
  mode = 'none';
  const none = await send();
  assert.equal(none.status, 422, await none.clone().text());
  report.results.push({ name: 'no evidence is an error, not a guessed label', status: none.status });
  mode = 'fail-final';
  const failed = await send();
  assert.equal(failed.status, 503, await failed.clone().text());
  const failedFull = await send({ ...body, input: fullDocument });
  assert.equal(failedFull.status, 503, await failedFull.clone().text());
  report.results.push({ name: 'failed final does not fall back', status: failed.status });
  mode = 'normal';
  const previous = calls.length;
  assert.equal((await send({ ...body, tier: 'smart' })).status, 400);
  assert.equal((await send({ ...body, inputs: Array(21).fill(document), input: undefined })).status, 400);
  const tooManyTokens = await send({ ...body, input: ' x'.repeat(250001) });
  assert.equal(tooManyTokens.status, 400);
  assert.equal((await tooManyTokens.json()).code, 'long_context_too_large');
  const unbroken = await send({ ...body, input: '😀'.repeat(125001) });
  assert.equal(unbroken.status, 400);
  assert.equal((await unbroken.json()).code, 'long_context_input');
  assert.equal(calls.length, previous);
  mode = 'all';
  const unicode = `${'文書の更新条件。😀 <|endoftext|>\n\n'.repeat(1500)}DECISIVE: renewal applies.`;
  const unicodeStart = calls.length;
  const unicodeResponse = await send({ ...body, input: unicode });
  assert.equal(unicodeResponse.status, 200, await unicodeResponse.clone().text());
  const unicodeResult = await unicodeResponse.json();
  assert.equal(unicodeResult.pricing.input_tokens, countTokens(unicode, { disallowedSpecial: new Set() }));
  assertScreened(calls.slice(unicodeStart), unicode);
  report.results.push({ name: 'Unicode and special-token text preserved; exact billable token count', usage: unicodeResult.usage });
  mode = 'normal';
  const short = await send({ input: 'A short ordinary request.', labels: ['yes', 'no'] });
  assert.equal(short.status, 200);
  assert.equal((await short.json()).usage.long_context, undefined);
  report.results.push({ name: 'limits before inference; short path unchanged', status: 'passed' });
  mode = 'slow';
  const slowStart = calls.length;
  const slow = await send();
  assert.equal(slow.status, 200, await slow.clone().text());
  const slowCalls = calls.slice(slowStart).filter(call => call.screening);
  assert.ok(slowCalls.every(call => call.body.state.length <= 8));
  assertScreened(slowCalls, document);
  report.results.push({ name: 'screening can take longer than the ordinary 10-second deadline without retries', screeningCalls: slowCalls.length });
} finally {
  await mkdir('captures', { recursive: true });
  await writeFile('captures/long-context-e2e.json', JSON.stringify(report, null, 2));
  await mf.dispose();
}
console.log(`${report.results.length} long-context E2E scenarios passed; captures/long-context-e2e.json`);
