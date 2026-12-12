// HTTP 层：超时、重试、退避、限流感知。零依赖，可注入 fetch/sleep 便于测试。

export class HttpError extends Error {
  constructor(status, url, body = '') {
    super(`HTTP ${status} ${url}${body ? `: ${String(body).slice(0, 200)}` : ''}`);
    this.name = 'HttpError';
    this.status = status;
    this.url = url;
    this.body = body;
  }
}

export const isRetryableStatus = (status) => status === 429 || status >= 500;

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 返回成功的 Response；失败抛 HttpError（4xx 非 429）或原始网络错误。
 * 429 与 5xx 会重试；429 优先遵循 Retry-After。
 */
export async function request(url, options = {}) {
  const {
    method = 'GET',
    headers = {},
    timeoutMs = 30_000,
    retries = 2,
    backoffMs = 500,
    maxRetryWaitMs = 60_000,
    fetchImpl = globalThis.fetch,
    sleepImpl = defaultSleep,
  } = options;

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetchImpl(url, {
        method,
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) return res;

      const body = await res.text().catch(() => '');
      const error = new HttpError(res.status, url, body);
      if (!isRetryableStatus(res.status) || attempt === retries) throw error;

      const retryAfter = Number(res.headers.get('retry-after'));
      const waitMs =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, maxRetryWaitMs)
          : backoffMs * 2 ** attempt;
      await sleepImpl(waitMs);
      lastError = error;
    } catch (error) {
      if (error instanceof HttpError) throw error;
      lastError = error;
      if (attempt === retries) throw error;
      await sleepImpl(backoffMs * 2 ** attempt);
    }
  }
  throw lastError;
}

export async function requestText(url, options = {}) {
  const res = await request(url, options);
  return res.text();
}

export async function requestJson(url, options = {}) {
  const res = await request(url, options);
  return res.json();
}

export async function safeText(res) {
  try {
    return await res.text();
  } catch {
    return '';
  }
}
