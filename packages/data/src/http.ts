export type FetchLike = (url: string) => Promise<Response>;

export interface HttpOptions {
  /** Max requests per second (spacing between request starts). */
  rps?: number;
  /** Retries on 429 / 5xx / network error. */
  retries?: number;
  /** First backoff in ms; doubles each retry. Retry-After wins when the server sends it. */
  backoffMs?: number;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

// Jolpica's CDN answers 403 to Node's default User-Agent.
const defaultFetch: FetchLike = (url) => fetch(url, { headers: { 'user-agent': 'gridrival-optimizer/0.1' } });
const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** JSON GET with a shared throttle and retry/backoff. One client per API so each has its own rate. */
export function createClient(opts: HttpOptions = {}) {
  const { rps = 3, retries = 5, backoffMs = 1000, fetch: f = defaultFetch, sleep = realSleep, now = Date.now } = opts;
  const gap = 1000 / rps;
  let next = 0;
  let queue = Promise.resolve();

  // Chained so concurrent callers still start at most `rps` requests per second.
  const slot = () => {
    const turn = queue.then(async () => {
      const wait = next - now();
      if (wait > 0) await sleep(wait);
      next = Math.max(now(), next) + gap;
    });
    queue = turn;
    return turn;
  };

  return async function getJson<T>(url: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      await slot();
      let res: Response | undefined;
      try {
        res = await f(url);
      } catch (err) {
        if (attempt >= retries) throw err;
      }
      if (res?.ok) return (await res.json()) as T;
      const retryable = !res || res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= retries) throw new Error(`GET ${url} failed: ${res ? res.status : 'network error'}`);
      const after = Number(res?.headers.get('retry-after'));
      await sleep(after > 0 ? after * 1000 : backoffMs * 2 ** attempt);
    }
  };
}

export type GetJson = ReturnType<typeof createClient>;
