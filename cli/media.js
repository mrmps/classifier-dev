import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { constants, createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { lstat, mkdtemp, open, readFile, readdir, readlink, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

export { classify, listModels, trace } from "./client.js";

const exec = promisify(execFile);
const types = new Map(Object.entries({
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  wav: "audio/wav", mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg",
  opus: "audio/opus", flac: "audio/flac", mp4: "video/mp4", webm: "video/webm",
  bmp: "image", mov: "video", mkv: "video", avi: "video", aif: "audio", aiff: "audio",
}));
const mime = path => types.get(extname(path).slice(1).toLowerCase());
// The API limits a media data URI to 900,000 characters including base64.
const MAX_BYTES = 665_000;


async function* walk(root, prefix = "") {
  let entries;
  try {
    const dir = join(root, prefix);
    if (!(await lstat(dir)).isDirectory()) throw new Error("Expected a directory, not a file or link.");
    entries = await readdir(dir, { withFileTypes: true });
  } catch (e) {
    yield { path: prefix || ".", error: e.message };
    return;
  }
  entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
    const path = prefix + entry.name;
    if (entry.isDirectory()) yield* walk(root, path + "/");
    else if (entry.isFile() && mime(path)) yield { path };
  }
}

async function tool(name, args) {
  try {
    const { stdout } = await exec(name, args, { timeout: 120_000, killSignal: "SIGKILL" });
    return stdout;
  } catch (error) {
    if (error.code === "ENOENT") throw new Error("Install FFmpeg (ffmpeg and ffprobe) to convert this file.");
    throw new Error(`${name} could not process this file. Check the media or convert it manually.`);
  }
}

// Restrict the demuxers to media files. A playlist disguised as a video must
// never trigger downloads or allow FFmpeg to read arbitrary companion files.
function ffmpegInput(file, start) {
  const input = ["-v", "error", "-protocol_whitelist", "file", "-format_whitelist",
    "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,aiff,wav,ogg,flac,aac,mp3,jpeg_pipe,png_pipe,webp_pipe,bmp_pipe,gif"];
  const format = { ".jpg": "jpeg_pipe", ".jpeg": "jpeg_pipe", ".png": "png_pipe", ".bmp": "bmp_pipe" }[extname(file).toLowerCase()];
  if (format) input.push("-f", format);
  if (start) input.push("-ss", String(start));
  return [...input, "-i", file];
}

async function probe(file) {
  const input = ffmpegInput(file);
  const info = JSON.parse(await tool("ffprobe", [...input, "-show_entries", "format=duration:stream=codec_type", "-of", "json"]));
  const audio = info.streams?.some(s => s.codec_type === "audio");
  const duration = Number(info.format?.duration);
  if (!(duration > 0 && Number.isFinite(duration))) throw new Error("Unknown duration. Convert to a shorter MP4 or M4A first.");
  return { duration, audio };
}

async function convert(file, kind, clip) {
  const image = kind === "image";
  const video = kind === "video";
  const { duration, audio } = clip || (image ? {} : await probe(file));
  const input = ffmpegInput(file, clip?.start_seconds);
  if (clip) input.push("-t", String(duration));
  const budget = image ? 0 : Math.floor(MAX_BYTES * 8 * 0.8 / duration / 1000);
  const audioRate = video ? (audio ? 32 : 0) : Math.min(96, budget);
  if (!image && (video ? budget - audioRate < 64 : audioRate < 24))
    throw new Error("Too long for a single request. Use --segment-seconds 15 or split into shorter clips.");
  const output = image ? "image/jpeg" : video ? "video/mp4" : "audio/mpeg";
  const dir = await mkdtemp(join(tmpdir(), "classify-"));
  const dest = join(dir, image ? "output.jpg" : video ? "output.mp4" : "output.mp3");
  try {
    const args = ["-nostdin", "-xerror", "-abort_on", "empty_output", ...input, "-map_metadata", "-1", "-threads", "2"];
    if (image) {
      if ([".gif", ".webp"].includes(extname(file).toLowerCase()))
        throw new Error("Oversized GIF or WebP. Resize first or convert animations to MP4.");
      args.push("-frames:v", "1", "-vf", "scale=1280:1280:force_original_aspect_ratio=decrease", "-q:v", "4");
    } else {
      const rate = Math.min(1600, budget - audioRate);
      if (video) args.push("-map", "0:v:0", "-vf", "fps=4:round=up,scale=640:640:force_original_aspect_ratio=decrease:force_divisible_by=2",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-b:v", rate + "k", "-maxrate", rate + "k", "-bufsize", Math.floor(rate / 2) + "k");
      if (audioRate) args.push("-map", "0:a:0", "-c:a", video ? "aac" : "libmp3lame", "-ac", "1", "-b:a", audioRate + "k");
    }
    await tool("ffmpeg", [...args, dest]);
    if ((await stat(dest)).size > MAX_BYTES) throw new Error("Media still exceeds the upload limit. Resize or split first.");
    return { bytes: await readFile(dest), type: output };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function settings(labels, options) {
  const { apiKey = process.env.CLASSIFY_API_KEY || process.env.CLASSIFIER_API_KEY,
    endpoint = process.env.CLASSIFY_ENDPOINT || process.env.CLASSIFIER_ENDPOINT || "https://classifier.dev",
    model, providerModel, segmentSeconds, concurrency = 4, instructions = "Which label best describes this file?", timeoutMs = 180_000 } = options;
  if (model !== undefined && !/^classifier-(auto|omni)(-v1)?$/.test(model))
    throw new Error("Media requires classifier-auto or classifier-omni.");
  if (providerModel !== undefined && !["d1.3", "gemini-decision-2"].includes(providerModel))
    throw new Error("Use d1.3 or gemini-decision-2 to pin media inference.");
  if (!apiKey) throw new Error("Set a workspace API key (CLASSIFY_API_KEY) to upload media.");
  if (!Array.isArray(labels) || labels.length < 2 || labels.length > 255 ||
      !labels.every(l => typeof l === "string" && l.trim()) || new Set(labels).size !== labels.length)
    throw new Error("Provide 2–255 distinct non-empty media labels.");
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 32) throw new Error("Media concurrency must be 1–32.");
  if (typeof instructions !== "string" || !instructions.trim()) throw new Error("Provide non-empty instructions.");
  if (segmentSeconds !== undefined && (!Number.isSafeInteger(segmentSeconds) || segmentSeconds < 1))
    throw new Error("Use a positive whole number for --segment-seconds.");
  const url = new URL("/v1/systemone", endpoint);
  const questions = { label: { type: "choice", instructions, criteria: Object.fromEntries(labels.map(l => [l, l])) } };
  return { apiKey, model, providerModel, concurrency, segmentSeconds, url, labels, questions, timeoutMs };
}

// Canonicalize only the caller's parent (e.g. /tmp on macOS), never a
// descendant encountered during traversal or the requested file itself.
async function canonicalPath(path) {
  const absolute = resolve(path);
  return join(await realpath(dirname(absolute)), basename(absolute));
}

async function prepare(file, segment = false) {
  const expected = await lstat(file, { bigint: true });
  const type = mime(file);
  if (!expected.isFile() || !expected.size || !type) throw new Error("Expected a nonempty supported media file, not a directory or link.");
  // Darwin's O_NOFOLLOW_ANY also rejects links in ancestor components.
  const noFollow = process.platform === "darwin" ? 0x20000000 : constants.O_NOFOLLOW;
  const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK | noFollow);
  try {
    const info = await handle.stat({ bigint: true });
    const actual = process.platform === "linux" ? await readlink(`/proc/self/fd/${handle.fd}`) : await realpath(file);
    if (actual !== file || expected.dev !== info.dev || expected.ino !== info.ino || !info.isFile())
      throw new Error("File changed or a link was encountered during traversal.");
    if (!segment && info.size <= MAX_BYTES && type.includes("/"))
      return { bytes: await handle.readFile(), type, converted: false };

    if (type === "application/pdf") throw new Error("Split the PDF into smaller files before uploading.");
    // Both ffprobe and ffmpeg must use the same verified bytes, even if
    // a path is replaced between probing and encoding multiple clips.
    const dir = await mkdtemp(join(tmpdir(), "classify-input-"));
    const staged = join(dir, "input" + extname(file));
    let keep = false;
    try {
      await pipeline(handle.createReadStream(), createWriteStream(staged, { flags: "wx", mode: 0o600 }));
      keep = segment;
      if (segment) return { staged };
      return { ...await convert(staged, type.split("/")[0]), converted: true };
    } finally {
      if (!keep) await rm(dir, { recursive: true, force: true });
    }
  } finally {
    await handle.close();
  }
}

async function submit(file, path, config, clip) {
  const { url, apiKey, questions, labels, timeoutMs } = config;
  const { bytes, type, converted } = clip
    ? { ...await convert(file, mime(file).split("/")[0], clip), converted: true }
    : await prepare(file);
  const field = type.startsWith("image/") ? "images" : "media";
  const body = JSON.stringify({ model: config.model, provider_model: config.providerModel, state: "", [field]: [`data:${type};base64,${bytes.toString("base64")}`], questions });
  // A lost reply may have already been billed. Reuse one key for this
  // file or clip so admission rejects a duplicate instead of charging twice.
  const headers = { authorization: "Bearer " + apiKey, "content-type": "application/json", "idempotency-key": randomUUID() };
  for (let attempt = 0; ; attempt++) {
    if (config.stop) throw config.stop;
    let res, result;
    try {
      res = await fetch(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(timeoutMs), body, headers });
      result = await res.json();
    } catch (error) {
      if (error instanceof SyntaxError) result = null;
      else if (attempt < 2 && error instanceof TypeError && error.cause?.code) {
        await sleep(250 * 2 ** attempt);
        continue;
      } else throw error;
    }
    if (!res.ok) {
      const delay = Number(res.headers.get("retry-after")) || 2 ** attempt;
      if (res.status === 429 && result?.code !== "rate_limit_day" && attempt < 3 && delay <= 60) {
        // A quota refusal did no inference but can consume the reservation key.
        if (result?.code === "rate_limit_minute") headers["idempotency-key"] = randomUUID();
        await sleep(delay * 1000);
        continue;
      }
      const error = new Error(`HTTP ${res.status}: ${result?.code || result?.error || "Media classification failed"}`);
      if ([401, 402, 403].includes(res.status) || result?.code === "rate_limit_day") config.stop = error;
      throw error;
    }
    const answer = result?.answers?.label;
    const probability = n => typeof n === "number" && n >= 0 && n <= 1;
    if (!["gemini-decision-2", "d1.3"].includes(result?.model) || answer?.type !== "choice" || !labels.includes(answer.choice) ||
        !probability(answer.confidence) || !labels.every(l => probability(answer.probabilities?.[l])) ||
        !Number.isSafeInteger(result.usage?.input_tokens) || result.usage.input_tokens < 1)
      throw new Error("The API returned an invalid media decision.");
    const cost = res.headers.get("x-usage-cost-usd");
    return { path, label: answer.choice, confidence: answer.confidence, scores: answer.probabilities,
      ...(result.classifier && { classifier: result.classifier }),
      usage: result.usage, cost_usd: cost === null ? null : Number(cost), converted };
  }
}

export async function classifyFile(path, labels, options = {}) {
  if (options.segmentSeconds !== undefined) throw new Error("Use classifySegments for individual clips.");
  return submit(await canonicalPath(path), basename(path), settings(labels, options));
}

async function* jobs(root, paths, segmentSeconds) {
  for await (const { path, error } of paths) {
    if (error) { yield { path, error }; continue; }
    const file = join(root, path);
    if (!segmentSeconds || mime(path)?.startsWith("image") || mime(path) === "application/pdf") {
      yield { file, path };
      continue;
    }
    let staged;
    const active = new Set();
    try {
      ({ staged } = await prepare(file, true));
      const { duration, audio } = await probe(staged);
      for (let start = 0; start < duration; start += segmentSeconds) {
        const end = Math.min(start + segmentSeconds, duration);
        yield { file: staged, path, active, clip: { start_seconds: start, end_seconds: end, duration: end - start, audio } };
      }
    } catch (e) {
      yield { path, error: e.message };
    } finally {
      await Promise.all(active);
      if (staged) await rm(dirname(staged), { recursive: true, force: true });
    }
  }
}

async function* classifyMany(root, paths, config) {
  // Bound pending work and preserve traversal order even if the first item stalls.
  const pending = [];
  let failure;
  try {
    for await (const { file, path, clip, active, error } of jobs(root, paths, config.segmentSeconds)) {
      if (config.stop) break;
      const times = clip ? { start_seconds: clip.start_seconds, end_seconds: clip.end_seconds } : {};
      const row = error ? { path, error } : submit(file, path, config, clip)
        .then(result => ({ ...result, ...times }), e => ({ path, ...times, error: e.message }));
      if (active) {
        active.add(row);
        row.then(() => active.delete(row));
      }
      pending.push(row);
      if (pending.length === config.concurrency) yield await pending.shift();
    }
  } catch (error) {
    failure = error;
  }
  for (const row of pending) yield await row;
  if (failure) throw failure;
  if (config.stop) throw new Error(`Stopped media uploads. ${config.stop.message}`);
}

export async function* classifySegments(file, labels, options = {}) {
  const config = settings(labels, options);
  if (!config.segmentSeconds) throw new Error("Provide segmentSeconds for classifySegments.");
  const absolute = await canonicalPath(file);
  yield* classifyMany(dirname(absolute), [{ path: basename(absolute) }], config);
}

export async function* classifyDirectory(directory, labels, options = {}) {
  const config = settings(labels, options);
  if (!directory) throw new Error("Provide a media directory.");
  const root = await canonicalPath(directory);
  yield* classifyMany(root, walk(root), config);
}
