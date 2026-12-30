/**
 * Tells the site's own counter that a page was read, that booking was opened, a time chosen, a request sent. What kind of
 * place someone came from is kept in this page's memory alone: it is gone when the page is closed.
 */
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { placeOf, type Source, type Step } from "@/content/found";

const OWN = /^#from=(reel|friend|letter|share)$/;
let from: Source | null = null, timer: ReturnType<typeof setTimeout> | undefined;
const done = new Set<string>(), waiting: [Step, string][] = [];

/** The first page of a stay, and where it began. Our own short links say so behind the #, which is taken away at once. */
function begin() {
  if (from) return;
  const own = OWN.exec(location.hash)?.[1] as Source | undefined, kind = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
  let host = "";
  try { host = document.referrer ? new URL(document.referrer).host : ""; } catch { /* an app that writes something else there */ }
  if (own) history.replaceState(history.state, "", location.pathname + location.search);
  const place = own ?? placeOf(host, location.host);
  from = place ?? "straight";
  // Loading a page again, going back to it, or changing the language is the same stay.
  if (place && (own || kind === "navigate" || !kind)) note("visit");
}
function hand() {
  clearTimeout(timer); timer = undefined;
  const hits = waiting.splice(0);
  // Without cookies: nothing goes with it that could say who this is.
  if (hits.length && from) void fetch("/api/count", { method: "POST", keepalive: true, credentials: "omit", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ from, hits }) }).catch(() => {});
}
function note(step: Step, page = location.pathname) {
  const k = `${step} ${page}`;
  if (done.has(k)) return;
  done.add(k); waiting.push([step, page]);
  // Someone who leaves within a second did not read it, and most programs do.
  timer ??= setTimeout(hand, 1500);
}
const off = () => typeof navigator === "undefined" || navigator.webdriver === true;
export const count = (step: Step, page?: string) => { if (!off()) { begin(); note(step, page); } };
/** For the request itself, so a visit can say what led to it. */
export const cameBy = () => from ?? undefined;

export function useCount() {
  const page = usePathname();
  useEffect(() => { count("view", page); }, [page]);
  useEffect(() => { const go = () => { if (document.visibilityState === "hidden") hand(); }; document.addEventListener("visibilitychange", go); return () => document.removeEventListener("visibilitychange", go); }, []);
}
