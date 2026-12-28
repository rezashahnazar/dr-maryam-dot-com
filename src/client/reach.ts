/**
 * How a page asks the clinic for something. It never waits forever, and it says apart what a person can do something
 * about: no internet, a slow line, trouble on our side, signed out, too many tries, and a no with its reason.
 */
export type Why = "offline" | "slow" | "server" | "out" | "many" | "refused";
/** `said` is the clinic's own sentence, where it gave one. */
export class Unreached extends Error {
  constructor(readonly why: Why, readonly said = "", readonly status = 0) { super(why); this.name = "Unreached"; }
}
type Ways = { /** In milliseconds, until the whole answer is here. */ wait?: number; /** Asked once more when no answer came. Only for what may arrive twice. */ again?: boolean };
const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The answer as text and its status, or Unreached. */
export async function reachText(url: string, init: RequestInit = {}, { wait = 20_000, again = false }: Ways = {}): Promise<string> {
  for (let n = 0; ; n++) {
    if (!navigator.onLine) throw new Unreached("offline");
    const c = new AbortController(), clock = setTimeout(() => c.abort(), wait);
    try {
      const r = await fetch(url, { ...init, signal: c.signal }), body = await r.text();
      if (r.ok) return body;
      const said = read<{ why?: unknown }>(body)?.why;
      throw new Unreached(r.status === 401 ? "out" : r.status === 429 ? "many" : r.status >= 500 ? "server" : "refused", typeof said === "string" ? said : "", r.status);
    } catch (e) {
      if (e instanceof Unreached && (e.why !== "server" || e.said || !again || n)) throw e;
      if (!again || n) throw new Unreached(!navigator.onLine ? "offline" : "slow");
    } finally { clearTimeout(clock); }
    await rest(900);
  }
}
const read = <T>(s: string): T | null => { try { return JSON.parse(s) as T; } catch { return null; } };
/** The same, read as JSON. A page in place of it is the café's own door to the internet, not ours. */
export async function reach<T>(url: string, init: RequestInit = {}, o: Ways = {}): Promise<T> {
  const out = read<T>(await reachText(url, init, o));
  if (out === null) throw new Unreached("offline");
  return out;
}
export const whyNot = (e: unknown): Why => (e instanceof Unreached ? e.why : "server");
/** While this is held, leaving the page asks first. For something that exists nowhere else yet: a picture, a recording. */
export function hold() {
  const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); };
  addEventListener("beforeunload", ask);
  return () => removeEventListener("beforeunload", ask);
}
