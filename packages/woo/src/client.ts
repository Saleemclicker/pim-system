import { oauthParams } from "./oauth";

export interface WooCallLog {
  method: string;
  path: string;
  httpStatus: number | null;
  ok: boolean;
  durationMs: number;
  request: unknown;
  response: unknown;
  error: string | null;
}

export interface WooClientOptions {
  url: string;
  consumerKey: string;
  consumerSecret: string;
  fetch?: typeof fetch;
  /** Called after every HTTP call (used to write the SyncLog). */
  onCall?: (call: WooCallLog) => void | Promise<void>;
  timeoutMs?: number;
}

export class WooError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly resourceId: number | null = null,
  ) {
    super(message);
    this.name = "WooError";
  }
}

type Query = Record<string, string | number | boolean | undefined>;

export class WooClient {
  private readonly base: string;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: WooClientOptions) {
    this.base = opts.url.replace(/\/+$/, "") + "/wp-json/wc/v3/";
    this.fetchImpl = opts.fetch ?? fetch;
  }

  /** Returns a copy of this client whose calls are reported to `onCall` (in addition to none). */
  withLogger(onCall: WooClientOptions["onCall"]): WooClient {
    return new WooClient({ ...this.opts, onCall });
  }

  get<T>(path: string, query?: Query) {
    return this.request<T>("GET", path, { query });
  }
  post<T>(path: string, body: unknown) {
    return this.request<T>("POST", path, { body });
  }
  put<T>(path: string, body: unknown) {
    return this.request<T>("PUT", path, { body });
  }
  delete<T>(path: string, query?: Query) {
    return this.request<T>("DELETE", path, { query });
  }

  async getAll<T>(path: string, query: Query = {}): Promise<T[]> {
    const out: T[] = [];
    for (let page = 1; ; page++) {
      const { data, headers } = await this.raw<T[]>("GET", path, { query: { per_page: 100, ...query, page } });
      out.push(...data);
      const total = Number(headers.get("x-wp-totalpages") ?? "1");
      if (page >= total || data.length === 0) return out;
    }
  }

  async request<T>(method: string, path: string, init: { query?: Query; body?: unknown } = {}): Promise<T> {
    return (await this.raw<T>(method, path, init)).data;
  }

  private async raw<T>(
    method: string,
    path: string,
    { query = {}, body }: { query?: Query; body?: unknown },
  ): Promise<{ data: T; headers: Headers }> {
    const url = this.base + path.replace(/^\/+/, "");
    const q: Record<string, string> = {};
    for (const [k, v] of Object.entries(query)) if (v !== undefined) q[k] = String(v);
    const signed = oauthParams({
      method,
      url,
      query: q,
      consumerKey: this.opts.consumerKey,
      consumerSecret: this.opts.consumerSecret,
    });
    const full = url + "?" + new URLSearchParams({ ...q, ...signed }).toString();

    const started = Date.now();
    let status: number | null = null;
    let parsed: unknown = null;
    try {
      const res = await this.fetchImpl(full, {
        method,
        headers: { "content-type": "application/json", accept: "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 30_000),
      });
      status = res.status;
      const text = await res.text();
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text.slice(0, 2000);
      }
      if (!res.ok) {
        const e = (parsed ?? {}) as { code?: string; message?: string; data?: { resource_id?: number } };
        throw new WooError(
          e.message ?? `HTTP ${res.status}`,
          res.status,
          e.code ?? "http_error",
          e.data?.resource_id ?? null,
        );
      }
      await this.log({ method, path, httpStatus: status, ok: true, started, request: body, response: parsed, error: null });
      return { data: parsed as T, headers: res.headers };
    } catch (err) {
      const woo =
        err instanceof WooError
          ? err
          : new WooError(`Cannot reach WooCommerce: ${(err as Error).message}`, 0, "network_error");
      await this.log({ method, path, httpStatus: status, ok: false, started, request: body, response: parsed, error: woo.message });
      throw woo;
    }
  }

  private async log(c: {
    method: string;
    path: string;
    httpStatus: number | null;
    ok: boolean;
    started: number;
    request: unknown;
    response: unknown;
    error: string | null;
  }) {
    if (!this.opts.onCall) return;
    try {
      await this.opts.onCall({
        method: c.method,
        path: c.path,
        httpStatus: c.httpStatus,
        ok: c.ok,
        durationMs: Date.now() - c.started,
        request: c.request ?? null,
        response: c.response,
        error: c.error,
      });
    } catch {
      // logging must never break a sync
    }
  }
}

export function wooClientFromEnv(env: NodeJS.ProcessEnv = process.env, extra: Partial<WooClientOptions> = {}): WooClient {
  const url = env.WOO_URL;
  const consumerKey = env.WOO_CONSUMER_KEY;
  const consumerSecret = env.WOO_CONSUMER_SECRET;
  if (!url || !consumerKey || !consumerSecret) {
    throw new Error("WOO_URL, WOO_CONSUMER_KEY and WOO_CONSUMER_SECRET must be set (see .env.example)");
  }
  return new WooClient({ url, consumerKey, consumerSecret, ...extra });
}
