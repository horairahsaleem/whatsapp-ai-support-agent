export interface RetryOptions {
  attempts: number;
  baseDelayMs: number;
  timeoutMs: number;
  retryOn?: (status: number) => boolean;
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  options: RetryOptions,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const attempts = Math.max(1, options.attempts);
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        ...init,
        signal: init.signal ?? AbortSignal.timeout(options.timeoutMs),
      });
      const retryable = options.retryOn?.(response.status) ?? (response.status === 429 || response.status >= 500);
      if (response.ok || !retryable || attempt === attempts) {
        return response;
      }
      lastError = new Error(`HTTP ${response.status}`);
    } catch (caught) {
      lastError = caught;
      if (attempt === attempts) break;
    }
    await delay(options.baseDelayMs * 2 ** (attempt - 1));
  }

  throw lastError instanceof Error ? lastError : new Error("Request failed after retries");
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
