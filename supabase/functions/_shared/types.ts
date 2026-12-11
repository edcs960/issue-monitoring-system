// Shared Edge Function types (SI v1.6 6장).

export type Category =
  | 'SPORTS'
  | 'ENTERTAINMENT'
  | 'SOCIETY'
  | 'LIFE'
  | 'AI_TECH'
  | 'UNCLASSIFIED';

export type Urgency = 'S' | 'A' | 'B';

export interface RawSignal {
  keyword: string;
  sourceId: string;
  rankValue?: number | null;
  metricValue?: number | null;
  sourceUrl?: string | null;
  rawPayload?: Record<string, unknown>;
}

export interface CollectResult {
  sourceId: string;
  status: 'OK' | 'FAILED';
  itemsCollected: number;
  error?: string;
}
