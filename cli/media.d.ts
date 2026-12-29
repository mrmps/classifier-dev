export type Classifier = "classifier-auto" | "classifier-fast" | "classifier-smart" | "classifier-omni" | "classifier-long";
export type Model = Classifier | `${Classifier}-v1`;
export type MediaProvider = "gemini-decision-2" | "d1.3";
export interface ClassifierInfo {
  requested: string;
  resolved: Classifier;
  version: string;
  provider_model: string | null;
  provider_models: string[];
  cost_usd: number | null;
  latency_ms: number;
}
export interface ModelCard {
  id: Classifier;
  version: string;
  description: string;
  inputs: string[];
  pricing: string;
  limits: string;
  access: string;
  providers: string[];
}
export interface ClientOptions {
  apiKey?: string;
  endpoint?: string;
  timeoutMs?: number;
}
export interface ClassifyOptions extends ClientOptions {
  model?: Model;
  providerModel?: MediaProvider | "jev-1.13.0";
  instructions?: string;
  shareData?: boolean;
}
export interface Classification {
  results: { label: string; confidence?: number | null; scores?: Record<string, number> }[];
  classifier?: ClassifierInfo;
  usage: Record<string, unknown>;
  pricing?: Record<string, unknown>;
}
export type TraceQuestion = { instructions: string } & (
  | { type: "choice"; criteria: Record<string, string | null> }
  | { type: "score"; criteria: string[] }
  | { type: "noul" }
);
export type TraceAnswer = { evidence: { text: string; start: number; end: number; score: number }[] } & (
  | { type: "choice"; choice: string; confidence: number; probabilities: Record<string, number> }
  | { type: "score"; score: number; confidence: number; probabilities: Record<string, number>; legend: Record<string, string> }
  | { type: "noul"; noul: number }
);
export interface TraceResponse {
  model: string;
  answers: Record<string, TraceAnswer>;
  usage: { input_tokens: number; output_tokens: number };
  classifier?: ClassifierInfo;
}
export type TraceMessage = { role: string; [key: string]: unknown } & (
  | { content: string | readonly unknown[] }
  | { tool_calls: readonly unknown[] }
);
export function trace(messages: readonly TraceMessage[], questions: Record<string, TraceQuestion>, options?: ClientOptions): Promise<TraceResponse>;
export function listModels(options?: ClientOptions): Promise<ModelCard[]>;
export function classify(input: string, labels: readonly string[], options?: ClassifyOptions): Promise<Classification>;

export interface MediaOptions extends ClientOptions {
  model?: Extract<Model, `classifier-auto${string}` | `classifier-omni${string}`>;
  providerModel?: MediaProvider;
  instructions?: string;
  concurrency?: number;
}

export interface MediaResult {
  path: string;
  classifier?: ClassifierInfo;
  label: string;
  confidence: number;
  scores: Record<string, number>;
  usage: { input_tokens: number; output_tokens: number };
  cost_usd: number | null;
  converted: boolean;
}

export type MediaRow = (MediaResult | { path: string; error: string }) & {
  start_seconds?: number;
  end_seconds?: number;
};

export function classifyFile(path: string, labels: readonly string[], options?: MediaOptions): Promise<MediaResult>;
export function classifySegments(path: string, labels: readonly string[],
  options: MediaOptions & { segmentSeconds: number }): AsyncGenerator<MediaRow>;
export function classifyDirectory(directory: string, labels: readonly string[],
  options?: MediaOptions & { segmentSeconds?: number }): AsyncGenerator<MediaRow>;
