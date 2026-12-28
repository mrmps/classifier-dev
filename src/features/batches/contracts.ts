export const MAX_BATCH_BYTES = 1_000_000;
export const MAX_BATCH_REQUESTS = 100;
export const BATCH_RETENTION_HOURS = 24;

export type BatchFile = { id: string; name: string; bytes: number; total: number; expires: number };
export type Batch = {
  id: string;
  fileName: string;
  status: "queued" | "running" | "completed" | "failed" | "canceling" | "canceled";
  total: number;
  processed: number;
  errors: number;
  expires: number;
};
export type BatchRequest = {
  custom_id: string;
  method: "POST";
  url: "/v1/classify" | "/v1/systemone";
  body: Record<string, unknown>;
};
export type BatchAction =
  | { type: "list" }
  | { type: "upload"; name: string; text: string }
  | { type: "delete"; id: string }
  | { type: "start"; id: string; keyId: string; operationId: string }
  | { type: "cancel" | "input" | "output"; id: string };
export type BatchResponse = {
  files: BatchFile[];
  batches: Batch[];
  download?: { name: string; text: string };
};
