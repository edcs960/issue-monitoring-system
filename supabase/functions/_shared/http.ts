// Shared HTTP helpers for Edge Functions (SI 4.3 실패 처리).
// 일시 오류·타임아웃은 지수 백오프 재시도 최대 3회, 그 뒤에는 실패를
// collect_log에 기록하고 해당 커넥터만 중단한다. 우회 수집은 하지 않는다.

const USER_AGENT =
  'issue-monitoring-system/0.1 (+https://github.com/edcs960/issue-monitoring-system)';

export interface FetchOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  retries?: number;
}

/** 타임아웃 + 지수 백오프 재시도(기본 3회)가 적용된 fetch. */
export async function fetchWithRetry(
  url: string,
  opts: FetchOptions = {},
): Promise<Response> {
  const { method = 'GET', headers = {}, body, timeoutMs = 10_000, retries = 3 } = opts;
  let lastError: Error | undefined;
  for (let attempt = 1; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'User-Agent': USER_AGENT, ...headers },
        body,
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      return res;
    } catch (e) {
      lastError = e instanceof Error ? e : new Error(String(e));
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 2 ** attempt * 1000));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError ?? new Error(`fetch failed: ${url}`);
}

export async function fetchText(url: string, opts: FetchOptions = {}): Promise<string> {
  const res = await fetchWithRetry(url, opts);
  return await res.text();
}

/**
 * EUC-KR 등 UTF-8이 아닌 응답을 지정 인코딩으로 디코딩한다.
 * (네이트 실시간 검색어 JSON은 EUC-KR로 내려온다.)
 */
export async function fetchTextWithEncoding(
  url: string,
  encoding: string,
  opts: FetchOptions = {},
): Promise<string> {
  const res = await fetchWithRetry(url, opts);
  const buf = await res.arrayBuffer();
  return new TextDecoder(encoding).decode(buf);
}

export async function fetchJson<T>(url: string, opts: FetchOptions = {}): Promise<T> {
  const res = await fetchWithRetry(url, opts);
  return (await res.json()) as T;
}
