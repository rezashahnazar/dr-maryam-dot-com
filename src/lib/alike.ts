/** How near two questions are, by their own words. It runs in the visitor's browser and on the server alike, and no model takes part. */
import { treatmentsIn } from "@/content/lexicon";
import { flat } from "./warning";

const EMPTY = new Set("از به با در که را رو و یا تا بر برای این ان است هست می شود کنم کند ایا چرا چطور چه چقدر چند من ما شما ام ای یک هم اگر پس بعد قبل خوب خیلی دکتر سلام ممنون لطفا سوال هستم دارم دارد باید میشه کنید کرد شد های ها ی".split(" "));
const stem = (w: string) => w.replace(/(?:هایم|هایش|هایی|های|هام|هاش|ها|مان|تان|شان|ترین|تر|ام|ات|اش|ی|م|ش|ه)$/u, (m) => (w.length - m.length >= 3 ? "" : m));
const keys = (t: string) => new Set(flat(t).replace(/(?<=^| )ن?می (?=\p{L})/gu, "").split(" ").filter((w) => w.length > 1 && !EMPTY.has(w)).map(stem));
/** How much two questions share, from 0 to 1. Two that name different treatments are never the same. */
export function closeness(a: string, b: string): number {
  const x = keys(a), y = keys(b), ta = treatmentsIn(flat(a)), tb = treatmentsIn(flat(b));
  if (!x.size || !y.size || (ta.length && tb.length && !ta.some((t) => tb.includes(t)))) return 0;
  const both = [...x].filter((w) => y.has(w)).length;
  return (2 * both) / (x.size + y.size);
}
/** The beginning of a text, cut between two words. */
export const firstWords = (t: string, room = 150) => { const s = t.replace(/\s+/g, " ").trim(); return s.length <= room ? s : `${s.slice(0, s.lastIndexOf(" ", room)).replace(/[،؛:.]$/, "")}…`; };
