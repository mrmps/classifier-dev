import { execFile } from "node:child_process";
import { lstat, mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

const exec = promisify(execFile);
const types = new Map(Object.entries({
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  wav: "audio/wav", mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg",
  opus: "audio/opus", flac: "audio/flac", mp4: "video/mp4", webm: "video/webm",
  bmp: "image", mov: "video", mkv: "video", avi: "video", aif: "audio", aiff: "audio",
}));
const mime = path => types.get(extname(path).slice(1).toLowerCase());
// The API limits a media data URI to 900,000 characters including base64.
const MAX_BYTES = 665_000;
const MODEL = "gemini-decision-2";

async function* walk(root, prefix = "") {
  const entries = await readdir(join(root, prefix), { withFileTypes: true });
  entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
    const path = prefix + entry.name;
    if (entry.isDirectory()) yield* walk(root, path + "/");
    else if (entry.isFile() && mime(path)) yield path;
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
  const output = image ? "image/jpeg" : video ? "video/mp4" : "audio/mp4";
  const dir = await mkdtemp(join(tmpdir(), "classify-"));
  const dest = join(dir, image ? "output.jpg" : video ? "output.mp4" : "output.m4a");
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
      if (audioRate) args.push("-map", "0:a:0", "-c:a", "aac", "-ac", "1", "-b:a", audioRate + "k");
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
    segmentSeconds, concurrency = 4, instructions = "Which label best describes this file?", timeoutMs = 180_000 } = options;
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
  return { apiKey, concurrency, segmentSeconds, url, labels, questions, timeoutMs };
}

async function checkFile(file) {
  const info = await lstat(file);
  if (!info.isFile() || !info.size || !mime(file)) throw new Error("Expected a nonempty supported media file, not a directory or link.");
  return info;
}

async function submit(file, path, config, clip) {
  const { url, apiKey, questions, labels, timeoutMs } = config;
  const info = await checkFile(file);
  const converted = !!clip || info.size > MAX_BYTES || !mime(file).includes("/");
  const { bytes, type } = converted ? await convert(file, mime(file).split("/")[0], clip) : { bytes: await readFile(file), type: mime(file) };
  const field = type.startsWith("image/") ? "images" : "media";
  const body = JSON.stringify({ model: MODEL, state: "", [field]: [`data:${type};base64,${bytes.toString("base64")}`], questions });
  for (let attempt = 0; ; attempt++) {
    if (config.stop) throw config.stop;
    const res = await fetch(url, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(timeoutMs), body,
      headers: { authorization: "Bearer " + apiKey, "content-type": "application/json" },
    });
    const result = await res.json().catch(() => null);
    if (!res.ok) {
      const delay = Number(res.headers.get("retry-after")) || 2 ** attempt;
      if (res.status === 429 && result?.code !== "rate_limit_day" && attempt < 3 && delay <= 60) {
        await sleep(delay * 1000);
        continue;
      }
      const error = new Error(`HTTP ${res.status}: ${result?.code || result?.error || "Media classification failed"}`);
      if ([401, 402, 403].includes(res.status) || result?.code === "rate_limit_day") config.stop = error;
      throw error;
    }
    const answer = result?.answers?.label;
    const probability = n => typeof n === "number" && n >= 0 && n <= 1;
    if (result?.model !== MODEL || answer?.type !== "choice" || !labels.includes(answer.choice) ||
        !probability(answer.confidence) || !labels.every(l => probability(answer.probabilities?.[l])) ||
        !Number.isSafeInteger(result.usage?.input_tokens) || result.usage.input_tokens < 1)
      throw new Error("The API returned an invalid media decision.");
    const cost = res.headers.get("x-usage-cost-usd");
    return { path, label: answer.choice, confidence: answer.confidence, scores: answer.probabilities,
      usage: result.usage, cost_usd: cost === null ? null : Number(cost), converted };
  }
}

export async function classifyFile(path, labels, options = {}) {
  if (options.segmentSeconds !== undefined) throw new Error("Use classifySegments for individual clips.");
  return submit(resolve(path), basename(path), settings(labels, options));
}

async function* jobs(root, paths, segmentSeconds) {
  for await (const path of paths) {
    const file = join(root, path);
    if (!segmentSeconds || mime(path)?.startsWith("image")) {
      yield { file, path };
      continue;
    }
    try {
      await checkFile(file);
      const { duration, audio } = await probe(file);
      for (let start = 0; start < duration; start += segmentSeconds) {
        const end = Math.min(start + segmentSeconds, duration);
        yield { file, path, clip: { start_seconds: start, end_seconds: end, duration: end - start, audio } };
      }
    } catch (e) {
      yield { path, error: e.message };
    }
  }
}

async function* classifyMany(root, paths, config) {
  // Bound pending work and preserve traversal order even if the first item stalls.
  const pending = [];
  for await (const { file, path, clip, error } of jobs(root, paths, config.segmentSeconds)) {
    if (config.stop) break;
    const times = clip ? { start_seconds: clip.start_seconds, end_seconds: clip.end_seconds } : {};
    pending.push(error ? { path, error } : submit(file, path, config, clip)
      .then(row => ({ ...row, ...times }), e => ({ path, ...times, error: e.message })));
    if (pending.length === config.concurrency) yield await pending.shift();
  }
  for (const row of pending) yield await row;
  if (config.stop) throw new Error(`Stopped media uploads. ${config.stop.message}`);
}

export async function* classifySegments(file, labels, options = {}) {
  const config = settings(labels, options);
  if (!config.segmentSeconds) throw new Error("Provide segmentSeconds for classifySegments.");
  yield* classifyMany(dirname(resolve(file)), [basename(resolve(file))], config);
}

export async function* classifyDirectory(directory, labels, options = {}) {
  const config = settings(labels, options);
  if (!directory) throw new Error("Provide a media directory.");
  if (!directory) throw new Error("Provide a directory path.");
  const root = resolve(directory);
  if (!(await lstat(root)).isDirectory()) throw new Error("Expected a directory, not a file or link.");
  yield* classifyMany(root, walk(root), config);
}
