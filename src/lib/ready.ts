/** Whole questions offered while someone is still typing. Each is one the field answers for certain (tests/concierge.test.ts asks them all). */
import type { Lang } from "@/content/lang";
import { markTreatments } from "@/content/lexicon";
import { replies } from "@/content/replies";
import { treatmentIn } from "@/content/said";
import { treatments } from "@/content/treatments";
import { plainText } from "./concierge";

type Ready = { text: string; words: string[]; slug?: string };
const made: Partial<Record<string, Ready[]>> = {};
/** `prices` is whether a price list is published. */
export function ready(lang: Lang, prices: boolean): Ready[] {
  const w = replies[lang], put = (text: string, slug?: string): Ready => ({ text, words: plainText(text).split(" "), slug });
  return (made[`${lang}${prices}`] ??= [
    ...[...(prices ? [w.prices] : []), w.soonest, w.studied, w.offices, w.today, w.hours, w.phones, w.board, w.services, w.visitFee, w.pay, w.result].map((x) => put(x)),
    ...treatments.flatMap((t) => { const x = treatmentIn(lang, t), name = lang === "fa" ? x.name : x.inline; return [...(prices ? [put(w.price(x.name), t.slug)] : []), put(w.what(name), t.slug), put(w.before(name), t.slug)]; }),
  ]);
}
/** What someone begins with, before the word that matters. Alone it is no reason to offer anything. */
const small = new Set("از به در را رو و یا برای من ما شما یه یک سلام دکتر چه چی چند آیا the a an is are i do you what how where can of for in".split(" ").map(plainText));
/** The few whose words begin the way the typed ones do, the nearest first. A treatment is found by any of its names: "ژل" offers filler. The one read last (`seen`) comes before the others. */
export function offer(typed: string, lang: Lang, prices: boolean, seen?: string, most = 4): string[] {
  const t = plainText(typed), words = t.split(" ").filter(Boolean);
  if (t.length < 2) return [];
  const { about, marks } = markTreatments(t);
  let at = 0; const named = words.map((w) => { const from = at, to = at + w.length; at = to + 1; return marks.some(([a, b]) => a < to && b > from); });
  const last = words.length - 1, list = ready(lang, prices).map((r, i) => {
    let hit = 0, all = 0, met = false;
    words.forEach((w, k) => {
      const weight = small.has(w) ? 0.3 : 1, here = (named[k] && r.slug && about.includes(r.slug as never)) || r.words.some((x) => (k === last || w.length > 3 ? x.startsWith(w) : x === w));
      all += weight; if (here) { hit += weight; met ||= weight === 1 || k === last; }
    });
    return { text: r.text, i, n: met ? hit / all : 0, first: !r.slug ? (about.length ? 8 : 0) : about.includes(r.slug as never) ? about.indexOf(r.slug as never) : r.slug === seen ? 1 : 9 };
  });
  return list.filter((x) => x.n >= 0.6 && plainText(x.text) !== t).sort((a, b) => b.n - a.n || a.first - b.first || a.i - b.i).slice(0, most).map((x) => x.text);
}
