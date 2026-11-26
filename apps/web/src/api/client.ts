export const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export interface ApiErrorBody {
  error?: string;
  message?: string;
  requestId?: string;
  [key: string]: unknown;
}

export class ApiRequestError extends Error {
  override name = "ApiRequestError";
  constructor(
    readonly status: number,
    readonly code: string,
    readonly body: ApiErrorBody | null,
    message?: string,
  ) {
    super(message ?? (status === 0 ? "Network error" : `HTTP ${status}`));
  }
  get isNetwork() {
    return this.status === 0;
  }
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  ifMatch?: number;
  token?: string | null;
  signal?: AbortSignal;
}

export interface ApiResponse<T> {
  data: T;
  etag: string | null;
}

/** Thin fetch wrapper: bearer auth, JSON, If-Match, normalised errors. No caching anywhere. */
export async function apiFetch<T>(path: string, opts: RequestOptions = {}): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (opts.token) {
    headers.authorization = `Bearer ${opts.token}`;
    // Same token on a second carrier: some preview/reverse proxies rewrite or drop Authorization.
    headers["x-auth-token"] = opts.token;
  }
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  if (opts.ifMatch !== undefined) headers["if-match"] = `"${opts.ifMatch}"`;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
      cache: "no-store",
      credentials: "omit",
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiRequestError(0, "network", null, "Can't reach the server");
  }

  const text = await res.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  if (!res.ok) {
    const body = (json ?? null) as ApiErrorBody | null;
    throw new ApiRequestError(res.status, body?.error ?? "http_error", body, body?.message);
  }
  return { data: json as T, etag: res.headers.get("etag") };
}
