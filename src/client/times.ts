/** The free times and the closed days of the coming week, asked for once and shared by everything on the page that shows them. */
import type { OfficeId } from "@/content/practice";
import type { OnOffer } from "@/lib/input";

export type Live = { offers: Record<OfficeId, OnOffer> | null; closed: { day: string; office: OfficeId | null }[] };
let last: { at: number; live: Promise<Live | null> } | null = null;
/** Null when they could not be read. A failure is not remembered. */
export function liveTimes(fresh = false): Promise<Live | null> {
  if (last && !fresh && Date.now() - last.at < 30_000) return last.live;
  const mine = { at: Date.now(), live: fetch("/api/times", { signal: AbortSignal.timeout(8_000) }).then((r) => (r.ok ? (r.json() as Promise<Live>) : null)).then((x) => { if (!x && last === mine) last = null; return x; }, () => { if (last === mine) last = null; return null; }) };
  last = mine;
  return mine.live;
}
export const forgetTimes = () => { last = null; };
