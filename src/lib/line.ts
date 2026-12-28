/**
 * The one way out to other people's services: models, letters, messengers. Every call has a time limit. It is tried again
 * only when that can help and cannot do the same thing twice. A service that keeps failing is left alone for a while, so
 * nobody here waits on it again and again. Nothing that was sent or received ever reaches a log.
 */
export type Why = "slow" | "busy" | "broken" | "refused" | "resting" | "stopped";
/** No answer came. `why` is for choosing what to say, never for showing. */
export class LineDown extends Error {
  constructor(readonly why: Why, readonly service: string) { super(`${service}: ${why}`); this.name = "LineDown"; }
}
export type Ways = {
  /** For one try, and for all of them together, in milliseconds. */
  wait?: number; total?: number; tries?: number;
  /** This would do something a second time if it were sent twice, and carries no key against it. Tried again only when it surely never arrived. */
  once?: boolean;
  /** The time for one try ends when the answer begins, for answers that come piece by piece. */
  stream?: boolean;
  /** The first pause between tries. */
  pause?: number;
};

/** After so many failures in a row a service rests this long. Then one call goes through first, to see. */
const FAILS = 4, REST = 30_000;
const shared = globalThis as unknown as { clinicLines?: Map<string, { fails: number; until: number }> };
const lines = (shared.clinicLines ??= new Map());
export const forgetLines = () => lines.clear();
const good = (s: string) => { lines.delete(s); };
const bad = (s: string) => { const l = lines.get(s) ?? { fails: 0, until: 0 }; l.fails++; if (l.fails >= FAILS) l.until = Date.now() + REST; lines.set(s, l); };
export const resting = (s: string) => (lines.get(s)?.until ?? 0) > Date.now();

const again = (status: number) => status === 408 || status === 429 || (status >= 500 && status !== 501 && status !== 505);
/** What the service itself asked for, in milliseconds. */
export function askedToWait(h: Headers, now = Date.now()): number | null {
  const v = h.get("retry-after")?.trim();
  if (!v) return null;
  const n = /^\d+$/.test(v) ? Number(v) * 1000 : Date.parse(v) - now;
  return Number.isFinite(n) ? Math.max(0, n) : null;
}
/** The request never reached the other side. */
const neverArrived = (e: unknown) => {
  const c = (e as { cause?: { code?: string } })?.cause?.code ?? "";
  return ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH", "UND_ERR_CONNECT_TIMEOUT"].includes(c);
};
const sleep = (ms: number, stop?: AbortSignal | null) => new Promise<void>((done) => { const t = setTimeout(end, ms); function end() { clearTimeout(t); stop?.removeEventListener("abort", end); done(); } stop?.addEventListener("abort", end); });

/** The answer, whatever its status, or LineDown. Reads like fetch, and can stand in for it. */
export async function call(service: string, url: string | URL | Request, init: RequestInit = {}, o: Ways = {}): Promise<Response> {
  const from = Date.now(), wait = o.wait ?? 15_000, total = o.total ?? Math.max(wait, 30_000), tries = o.tries ?? 3, left = () => total - (Date.now() - from);
  if (resting(service)) throw new LineDown("resting", service);
  // Whoever comes first after a rest goes to look. The others go on waiting until it is back.
  const l = lines.get(service);
  if (l && l.fails >= FAILS) l.until = Date.now() + Math.min(wait, REST);
  for (let n = 1; ; n++) {
    const timer = new AbortController(), clock = setTimeout(() => timer.abort(), Math.max(1, Math.min(wait, left())));
    (clock as { unref?: () => void }).unref?.();
    let res: Response | undefined, why: Why = "broken", safe = !o.once;
    try {
      res = await fetch(url, { ...init, signal: init.signal ? AbortSignal.any([init.signal, timer.signal]) : timer.signal });
      if (o.stream) clearTimeout(clock);
      if (!again(res.status)) { good(service); return res; }
      why = res.status === 429 || res.status === 503 ? "busy" : "broken";
      // Too many at once: it says itself that it did not take this one.
      if (res.status === 429) safe = true;
    } catch (e) {
      clearTimeout(clock);
      // Whoever asked has gone. That says nothing about the service.
      if (init.signal?.aborted) throw new LineDown("stopped", service);
      why = timer.signal.aborted ? "slow" : "broken";
      if (neverArrived(e)) safe = true;
    }
    bad(service);
    const asked = res && askedToWait(res.headers), pause = asked ?? (o.pause ?? 400) * 2 ** (n - 1) * (0.5 + Math.random() / 2);
    // The last answer is handed over as it is, so the caller can read what it says.
    if (n >= tries || !safe || pause > left() - 250 || resting(service)) { if (res) return res; throw new LineDown(why, service); }
    clearTimeout(clock);
    await res?.body?.cancel().catch(() => {});
    await sleep(pause, init.signal);
    if (init.signal?.aborted) throw new LineDown("stopped", service);
  }
}
/** The same, in the shape of fetch, for a library that asks for one. */
export const lineTo = (service: string, o: Ways = {}): typeof fetch => ((url: string | URL | Request, init?: RequestInit) => call(service, url, init, o)) as typeof fetch;
/** What a status that is not good means here. */
export const whyOf = (status: number): Why => (status === 429 || status === 503 ? "busy" : status === 408 ? "slow" : status >= 500 ? "broken" : "refused");
