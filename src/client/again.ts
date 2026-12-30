/**
 * A page that was open when a new version came can ask for a piece that is no longer there. It then loads itself again:
 * once, only when the clinic can really be reached, with whatever was typed. If that did not help, or this browser cannot
 * remember that it has already tried, it stays as it is and a person decides.
 */
import { keepTyped } from "./typed";

const KEY = "again", MINUTES = 5;
export const isMissing = (e: unknown) => { const x = e as { name?: string; message?: string } | null; return x?.name === "ChunkLoadError" || /Loading (?:CSS )?chunk|Failed to load chunk|dynamically imported module|importing a module script failed/i.test(x?.message ?? ""); };
/** True when the page is on its way. */
export async function loadAgain(say?: string): Promise<boolean> {
  try {
    if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(KEY)) < MINUTES * 60_000) return false;
    const r = await fetch(location.href, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(8_000) });
    if (r.status >= 500) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
    if (!keepTyped({ say })) return false;
  } catch { return false; }
  location.reload();
  return true;
}

/**
 * The framework itself sets no time limit, and does what a page asks one thing after another: one question that hangs would
 * hold up every press after it. `patience.ms` is how long the next one may take, longer where a model has to think.
 */
export const USUAL = 45_000;
export const patience = { ms: USUAL };
export function limitActions() {
  const real = window.fetch;
  const limited: typeof fetch = (input, init) => {
    const h = init?.headers && !init.signal ? new Headers(init.headers) : null;
    if (!h?.has("next-action")) return real(input, init);
    const c = new AbortController(), stop = () => c.abort(new DOMException("slow", "TimeoutError"));
    let clock = setTimeout(stop, patience.ms);
    return real(input, { ...init, signal: c.signal }).then((r) => { clearTimeout(clock); clock = setTimeout(stop, 60_000); return r; }, (e) => { clearTimeout(clock); throw e; });
  };
  window.fetch = limited;
  return () => { if (window.fetch === limited) window.fetch = real; };
}
