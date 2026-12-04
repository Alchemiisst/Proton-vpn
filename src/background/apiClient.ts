import { API_TIMEOUT_MS, BASE_API_URL, FULL_APP_VERSION } from '../config';
import type { ProtonSession } from '../shared/types';

export class ProtonApiError extends Error {
  readonly status: number;
  readonly code?: number;
  readonly isNetworkError: boolean;
  readonly isTimeout: boolean;
  readonly retryAfterMs?: number;

  constructor(
    message: string,
    opts: {
      status?: number;
      code?: number;
      isNetworkError?: boolean;
      isTimeout?: boolean;
      retryAfterMs?: number;
    } = {},
  ) {
    super(message);
    this.name = 'ProtonApiError';
    this.status = opts.status ?? 0;
    this.code = opts.code;
    this.isNetworkError = opts.isNetworkError ?? false;
    this.isTimeout = opts.isTimeout ?? false;
    this.retryAfterMs = opts.retryAfterMs;
  }
}

export interface ApiFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'HEAD';
  headers?: Record<string, string>;
  body?: unknown;
  session?: Pick<ProtonSession, 'uid' | 'accessToken'> | null;
  timeoutMs?: number;
  retryOnNetworkError?: boolean;
  fetchImpl?: typeof fetch;
}

export interface ApiFetchResult<T> {
  status: number;
  data: T;
  headers: Headers;
}

const RETRY_DELAYS_MS = [1000, 3000];
const throttleUntilByRoute = new Map<string, number>();

function parseRetryAfterMs(headerVal: string | null): number | undefined {
  if (!headerVal) return undefined;
  const seconds = Number(headerVal);
  if (!Number.isNaN(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 60_000);
  }
  const dateMs = Date.parse(headerVal);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, Math.min(dateMs - Date.now(), 60_000));
  }
  return undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createTimeoutSignal(timeoutMs: number): AbortSignal {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(timeoutMs);
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), timeoutMs);
  return controller.signal;
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<ApiFetchResult<T>> {
  const method = options.method ?? 'GET';
  const normalizedPath = path.replace(/^\/+/, '');
  const routeKey = normalizedPath.split('?')[0];
  const throttledUntil = throttleUntilByRoute.get(routeKey);

  if (throttledUntil && Date.now() < throttledUntil) {
    throw new ProtonApiError('Rate limited by Proton API. Try again shortly.', {
      status: 429,
      retryAfterMs: throttledUntil - Date.now(),
    });
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'x-pm-appversion': FULL_APP_VERSION,
    ...options.headers,
  };

  if (options.session?.uid) {
    headers['x-pm-uid'] = options.session.uid;
    if (options.session.accessToken) {
      headers['Authorization'] = `Bearer ${options.session.accessToken}`;
    }
  }

  let bodyStr: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    bodyStr = JSON.stringify(options.body);
  }

  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const shouldRetry =
    options.retryOnNetworkError ?? (method === 'GET' || method === 'HEAD');
  const maxAttempts = shouldRetry ? RETRY_DELAYS_MS.length + 1 : 1;
  const timeoutMs = options.timeoutMs ?? API_TIMEOUT_MS;

  let lastError: ProtonApiError | null = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      await sleep(RETRY_DELAYS_MS[attempt - 1]);
    }

    try {
      const response = await fetchFn(`${BASE_API_URL}${normalizedPath}`, {
        method,
        headers,
        body: bodyStr,
        signal: createTimeoutSignal(timeoutMs),
      });

      const retryAfterMs = parseRetryAfterMs(response.headers.get('Retry-After'));
      if ((response.status === 429 || response.status === 503) && retryAfterMs) {
        throttleUntilByRoute.set(routeKey, Date.now() + retryAfterMs);
      }

      if (response.status === 304) {
        return {
          status: 304,
          data: undefined as T,
          headers: response.headers,
        };
      }

      let parsedBody: Record<string, unknown> | undefined;
      const contentType = response.headers.get('Content-Type') ?? '';
      if (contentType.includes('application/json')) {
        try {
          parsedBody = (await response.json()) as Record<string, unknown>;
        } catch {
          parsedBody = undefined;
        }
      }

      if (!response.ok) {
        const apiMessage =
          typeof parsedBody?.Error === 'string'
            ? parsedBody.Error
            : `Proton API error (${response.status})`;
        const apiCode = typeof parsedBody?.Code === 'number' ? parsedBody.Code : undefined;
        const err = new ProtonApiError(apiMessage, {
          status: response.status,
          code: apiCode,
          retryAfterMs,
        });

        // Retry transient 5xx only for idempotent requests
        if (shouldRetry && response.status >= 500 && response.status < 600 && attempt < maxAttempts - 1) {
          lastError = err;
          continue;
        }
        throw err;
      }

      return {
        status: response.status,
        data: parsedBody as T,
        headers: response.headers,
      };
    } catch (error) {
      if (error instanceof ProtonApiError) {
        throw error;
      }
      const isTimeout =
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError');
      lastError = new ProtonApiError(
        isTimeout
          ? 'Connection to Proton API timed out. Check your internet connection.'
          : 'Network error reaching Proton API.',
        {
          status: 0,
          isNetworkError: true,
          isTimeout,
        },
      );

      if (attempt >= maxAttempts - 1) {
        throw lastError;
      }
    }
  }

  throw lastError ?? new ProtonApiError('Unknown Proton API error', { isNetworkError: true });
}

export function resetApiThrottles(): void {
  throttleUntilByRoute.clear();
}
