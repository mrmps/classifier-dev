import {
  BATCH_RETENTION_HOURS, MAX_BATCH_BYTES, MAX_BATCH_REQUESTS,
  type Batch, type BatchAction, type BatchFile, type BatchRequest,
} from "../features/batches/contracts";
import type { Env } from "../index";
import { AppError, type AppEnv } from "./db";
import { appEnvironment } from "./environment";
import { runWorkspaceInference } from "./workspace-inference";

const LIFETIME = BATCH_RETENTION_HOURS * 60 * 60 * 1_000;
const MAX_FILES = 15;
const MAX_JOBS = 15;
const MAX_REQUEST_BYTES = 24_000;
const MAX_RESULT_BYTES = 48_000;
const encoder = new TextEncoder();

function inputRecords(text: string) {
  const records = text.trim().split(/\r?\n/);
  if (!text.trim() || records.length > MAX_BATCH_REQUESTS)
    throw new AppError(400, `Upload 1 to ${MAX_BATCH_REQUESTS} requests.`);
  const seen = new Set<string>();
  return records.map((line, index): BatchRequest => {
    try {
      if (encoder.encode(line).length > MAX_REQUEST_BYTES)
        throw new Error("Each line must be 24 KB or less.");
      const record = JSON.parse(line) as BatchRequest;
      if (!record || typeof record.custom_id !== "string" || !record.custom_id.trim() || record.custom_id.length > 128)
        throw new Error("Include a custom_id of 1–128 characters.");
      if (seen.has(record.custom_id)) throw new Error("Use a unique custom_id for each request.");
      if (record.method !== "POST" || !["/v1/classify", "/v1/systemone"].includes(record.url) ||
          !record.body || typeof record.body !== "object" || Array.isArray(record.body))
        throw new Error("Use POST /v1/classify or POST /v1/systemone and include a body object.");
      seen.add(record.custom_id);
      return { custom_id: record.custom_id, method: record.method, url: record.url, body: record.body };
    } catch (error) {
      throw new AppError(400, `Line ${index + 1}: ${error instanceof SyntaxError ? "Expected a JSON object." : (error as Error).message}`);
    }
  });
}

type Job = Batch & { workspace: string; keyId: string; fileId: string };

export class DashboardBatches {
  private sql: SqlStorage;
  private env: AppEnv & Partial<Env>;
  private running = false;

  constructor(private state: DurableObjectState, bindings: Env & Partial<AppEnv>) {
    this.env = appEnvironment(bindings);
    this.sql = state.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS files (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, bytes INTEGER NOT NULL, total INTEGER NOT NULL, expires INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS inputs (
        fileId TEXT NOT NULL, ordinal INTEGER NOT NULL, request TEXT NOT NULL,
        PRIMARY KEY (fileId, ordinal)
      );
      CREATE TABLE IF NOT EXISTS batches (
        id TEXT PRIMARY KEY, workspace TEXT NOT NULL, keyId TEXT NOT NULL, fileId TEXT NOT NULL,
        fileName TEXT NOT NULL, status TEXT NOT NULL, total INTEGER NOT NULL,
        processed INTEGER NOT NULL DEFAULT 0, errors INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS outputs (
        batchId TEXT NOT NULL, ordinal INTEGER NOT NULL, result TEXT NOT NULL,
        PRIMARY KEY (batchId, ordinal)
      );`);
  }

  private file(id: string) {
    const file = this.sql.exec<BatchFile>("SELECT * FROM files WHERE id=?", id).toArray()[0];
    if (!file) throw new AppError(404, "File not found or expired.");
    return file;
  }

  private batch(id: string) {
    const batch = this.sql.exec<Job>("SELECT * FROM batches WHERE id=?", id).toArray()[0];
    if (!batch) throw new AppError(404, "Batch not found or expired.");
    return batch;
  }

  private purgeExpired() {
    this.state.storage.transactionSync(() => {
      const now = Date.now();
      this.sql.exec("DELETE FROM outputs WHERE batchId IN (SELECT id FROM batches WHERE expires<=?)", now);
      this.sql.exec("DELETE FROM batches WHERE expires<=?", now);
      this.sql.exec("DELETE FROM inputs WHERE fileId IN (SELECT id FROM files WHERE expires<=?)", now);
      this.sql.exec("DELETE FROM files WHERE expires<=?", now);
    });
  }

  private async schedule() {
    if (this.running) return;
    if (this.sql.exec("SELECT 1 FROM batches WHERE status IN ('queued','running','canceling') LIMIT 1").toArray().length) {
      await this.state.storage.setAlarm(Date.now() + 50);
      return;
    }
    const { expires } = this.sql.exec<{ expires: number | null }>(
      "SELECT MIN(expires) AS expires FROM (SELECT expires FROM files UNION ALL SELECT expires FROM batches)",
    ).one();
    if (expires !== null) await this.state.storage.setAlarm(expires);
    else await this.state.storage.deleteAlarm();
  }

  async fetch(request: Request) {
    try {
      const workspace = request.headers.get("x-workspace-id");
      if (request.method !== "POST" || !workspace) throw new AppError(400, "Invalid batch operation.");
      const action = await request.json<BatchAction>();
      this.purgeExpired();
      let download: { name: string; text: string } | undefined;
      switch (action.type) {
        case "list": break;
        case "upload": {
          const bytes = encoder.encode(action.text).length;
          if (bytes > MAX_BATCH_BYTES) throw new AppError(413, "Batch files must be 1 MB or less.");
          const records = inputRecords(action.text);
          if (this.sql.exec("SELECT id FROM files").toArray().length >= MAX_FILES)
            throw new AppError(429, "This workspace already has 15 files. Delete one before uploading.");
          const id = crypto.randomUUID();
          this.state.storage.transactionSync(() => {
            this.sql.exec("INSERT INTO files VALUES(?,?,?,?,?)", id, action.name, bytes, records.length, Date.now() + LIFETIME);
            records.forEach((record, index) =>
              this.sql.exec("INSERT INTO inputs VALUES(?,?,?)", id, index, JSON.stringify(record)));
          });
          await this.schedule();
          break;
        }
        case "delete": {
          this.file(action.id);
          if (this.sql.exec("SELECT id FROM batches WHERE fileId=? AND status IN ('queued','running','canceling')", action.id).toArray().length)
            throw new AppError(409, "Cancel or finish the active batch before deleting its input.");
          this.state.storage.transactionSync(() => {
            this.sql.exec("DELETE FROM inputs WHERE fileId=?", action.id);
            this.sql.exec("DELETE FROM files WHERE id=?", action.id);
          });
          await this.schedule();
          break;
        }
        case "start": {
          if (this.sql.exec("SELECT id FROM batches WHERE id=?", action.operationId).toArray().length) {
            await this.schedule();
            break;
          }
          if (this.sql.exec("SELECT id FROM batches").toArray().length >= MAX_JOBS)
            throw new AppError(429, "This workspace already has 15 batches. Wait for a batch to expire.");
          const file = this.file(action.id);
          this.sql.exec(
            "INSERT INTO batches(id,workspace,keyId,fileId,fileName,status,total,expires) VALUES(?,?,?,?,?,'queued',?,?)",
            action.operationId, workspace, action.keyId, file.id, file.name, file.total, file.expires,
          );
          await this.schedule();
          break;
        }
        case "cancel":
          this.batch(action.id);
          this.sql.exec(
            "UPDATE batches SET status=CASE WHEN status='queued' THEN 'canceled' ELSE 'canceling' END WHERE id=? AND status IN ('queued','running')",
            action.id,
          );
          await this.schedule();
          break;
        case "input": {
          const file = this.file(action.id);
          const rows = this.sql.exec<{ request: string }>("SELECT request FROM inputs WHERE fileId=? ORDER BY ordinal", file.id).toArray();
          download = { name: file.name, text: rows.map((row) => row.request).join("\n") + "\n" };
          break;
        }
        case "output": {
          const job = this.batch(action.id);
          if (["queued", "running", "canceling"].includes(job.status)) throw new AppError(409, "Wait for the batch to finish before downloading.");
          const rows = this.sql.exec<{ result: string }>("SELECT result FROM outputs WHERE batchId=? ORDER BY ordinal", job.id).toArray();
          download = { name: `classifier-${job.id}.jsonl`, text: rows.map((row) => row.result).join("\n") + (rows.length ? "\n" : "") };
          break;
        }
      }
      return Response.json({
        files: this.sql.exec<BatchFile>("SELECT * FROM files ORDER BY expires DESC").toArray(),
        batches: this.sql.exec<Batch>("SELECT id,fileName,status,total,processed,errors,expires FROM batches ORDER BY rowid DESC").toArray(),
        ...(download ? { download } : {}),
      });
    } catch (error) {
      return Response.json({ error: error instanceof AppError ? error.message : "Batch storage is temporarily unavailable." },
        { status: error instanceof AppError ? error.status : 503 });
    }
  }

  async alarm() {
    this.running = true;
    try {
      this.purgeExpired();
      const job = this.sql.exec<Job>(
        "SELECT * FROM batches WHERE status IN ('queued','running','canceling') ORDER BY rowid LIMIT 1",
      ).toArray()[0];
      if (!job) return;
      if (job.status === "canceling") {
        this.sql.exec("UPDATE batches SET status='canceled' WHERE id=?", job.id);
        return;
      }
      const { request } = this.sql.exec<{ request: string }>(
        "SELECT request FROM inputs WHERE fileId=? AND ordinal=?", job.fileId, job.processed,
      ).one();
      const input = JSON.parse(request) as BatchRequest;
      this.sql.exec("UPDATE batches SET status='running' WHERE id=?", job.id);
      // A lost result is reported to the user. The existing ledger rejects the same
      // row key on recovery so a retry cannot bill for the same request twice.
      let outcome: { status: number; requestId: string | null; body: unknown };
      try {
        if (this.env.SPENDING_ENABLED !== "true") throw new AppError(503, "Batch billing is unavailable.");
        const response = await runWorkspaceInference(this.env, {
          workspaceId: job.workspace, keyId: job.keyId, endpoint: input.url === "/v1/classify" ? "classify" : "systemone",
          origin: "https://classifier.dev", body: input.body,
          idempotencyKey: `dashboard-batch:${job.id}:${job.processed}`,
          signal: AbortSignal.timeout(90_000),
        }, (promise) => this.state.waitUntil(promise));
        const requestId = response.headers.get("x-request-id");
        const body: unknown = await response.json().catch(() => ({ error: "The API returned an unreadable response." }));
        outcome = { status: response.status, requestId, body };
        if (response.status === 409 && body && typeof body === "object" && "code" in body && body.code === "duplicate_request") {
          outcome.body = { code: "result_unavailable", error: "This request was already admitted, but its response could not be recovered.", ...("requestId" in body ? { requestId: body.requestId } : {}) };
        }
      } catch (error) {
        outcome = { status: error instanceof AppError ? error.status : 502, requestId: null,
          body: { error: error instanceof AppError ? error.message : "The API did not return a result." } };
      }
      let result = JSON.stringify({ custom_id: input.custom_id, ...outcome });
      const truncated = encoder.encode(result).length > MAX_RESULT_BYTES;
      const failed = outcome.status < 200 || outcome.status > 299 || truncated;
      if (truncated)
        result = JSON.stringify({ custom_id: input.custom_id, status: outcome.status, requestId: outcome.requestId,
          body: { error: "The API response exceeded the batch download limit." } });
      if (Date.now() >= job.expires) return;
      this.state.storage.transactionSync(() => {
        this.sql.exec("INSERT INTO outputs VALUES(?,?,?)", job.id, job.processed, result);
        this.sql.exec(
          `UPDATE batches SET processed=processed+1,errors=errors+?,
            status=CASE WHEN status IN ('canceled','canceling') THEN 'canceled' WHEN processed+1<total THEN 'running'
              WHEN errors+?=total THEN 'failed' ELSE 'completed' END WHERE id=?`,
          Number(failed), Number(failed), job.id,
        );
      });
    } finally {
      this.running = false;
      await this.schedule();
    }
  }
}
