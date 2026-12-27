export interface MediaOptions {
  apiKey?: string;
  endpoint?: string;
  instructions?: string;
  concurrency?: number;
  timeoutMs?: number;
}

export interface MediaResult {
  path: string;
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
