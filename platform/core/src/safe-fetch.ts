// Outbound fetches Almanac makes on a service's behalf (manifests, examples, OpenAPI, agent cards, health).
// In-account services are reached through service bindings; anything else goes over HTTPS after a private-range check.
// Every fetch has a 5 second timeout and a 256 KB limit. The only credential ever sent is Almanac's own 60-second
// discovery token for the service whose allowed host is read (added by the registry, platform/api/src/describe.ts).

export const FETCH_TIMEOUT_MS = 5000;
export const FETCH_MAX_BYTES = 256 * 1024;

export class FetchRefused extends Error {}

export interface SafeFetchOptions {
  /** host -> Fetcher for in-account services (SERVICE_BINDINGS). */
  bindings: Map<string, Fetcher>;
  /** Only a local development registry accepts http://localhost (always through a binding). */
  development: boolean;
  /** DNS lookup for the private-range check. Defaults to DNS over HTTPS. */
  resolve?: (host: string) => Promise<string[]>;
  fetch?: typeof fetch;
}

export type SafeFetch = (url: string, init?: { method?: string; body?: string; headers?: Record<string, string> }) => Promise<{ status: number; ok: boolean; text: string; contentType: string; ms: number }>;

export function parseBindingMap(spec: string | undefined, env: Record<string, unknown>): Map<string, Fetcher> {
  const map = new Map<string, Fetcher>();
  for (const pair of (spec ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const [host, name] = pair.split("=");
    const f = env[name] as Fetcher | undefined;
    if (host && f && typeof f.fetch === "function") map.set(host.toLowerCase(), f);
  }
  return map;
}

const PRIVATE_V4 = [/^10\./, /^127\./, /^0\./, /^169\.254\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];
export function isPrivateAddress(ip: string): boolean {
  const a = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (/^\d+\.\d+\.\d+\.\d+$/.test(a)) return PRIVATE_V4.some((r) => r.test(a));
  if (a.includes(":")) return a === "::1" || a === "::" || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || a.startsWith("::ffff:");
  return false;
}
const isIpLiteral = (h: string) => /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith("[");

async function dohResolve(host: string, f: typeof fetch): Promise<string[]> {
  const out: string[] = [];
  for (const type of ["A", "AAAA"]) {
    const r = await f(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    const j = (await r.json()) as { Answer?: { type: number; data: string }[] };
    for (const a of j.Answer ?? []) if (a.type === 1 || a.type === 28) out.push(a.data);
  }
  return out;
}

export function createSafeFetch(o: SafeFetchOptions): SafeFetch {
  const f = o.fetch ?? fetch;
  return async (url, init = {}) => {
    let u: URL;
    try { u = new URL(url); } catch { throw new FetchRefused(`Not a URL: ${url}`); }
    const host = u.host.toLowerCase();
    const binding = o.bindings.get(host);
    const local = u.hostname === "localhost";
    if (u.protocol !== "https:" && !(o.development && local && u.protocol === "http:")) throw new FetchRefused(`${url} is not HTTPS`);
    if (u.username || u.password) throw new FetchRefused(`${url} contains credentials`);
    if (!binding) {
      if (local || isIpLiteral(u.hostname) || /\.(local|internal|localhost)$/.test(u.hostname)) throw new FetchRefused(`${host} is a private address`);
      const ips = await (o.resolve ?? ((h) => dohResolve(h, f)))(u.hostname).catch(() => [] as string[]);
      if (!ips.length) throw new FetchRefused(`${u.hostname} does not resolve`);
      if (ips.some(isPrivateAddress)) throw new FetchRefused(`${u.hostname} resolves to a private address`);
    }
    const started = Date.now();
    const req = new Request(url, { method: init.method ?? "GET", body: init.body, headers: { accept: "application/json", "user-agent": "almanac-registry", ...init.headers }, redirect: "manual", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    let res: Response;
    try { res = await (binding ? binding.fetch(req) : f(req)); }
    catch (e) { throw new FetchRefused(e instanceof Error && e.name === "TimeoutError" ? `${url} timed out after ${FETCH_TIMEOUT_MS / 1000}s` : `${url} could not be fetched`); }
    if (res.status >= 300 && res.status < 400) throw new FetchRefused(`${url} redirects; redirects are not followed`);
    const text = await readLimited(res, url);
    return { status: res.status, ok: res.ok, text, contentType: res.headers.get("content-type") ?? "", ms: Date.now() - started };
  };
}

async function readLimited(res: Response, url: string): Promise<string> {
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > FETCH_MAX_BYTES) throw new FetchRefused(`${url} is larger than 256 KB`);
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > FETCH_MAX_BYTES) { await reader.cancel(); throw new FetchRefused(`${url} is larger than 256 KB`); }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { all.set(c, off); off += c.byteLength; }
  return new TextDecoder().decode(all);
}
