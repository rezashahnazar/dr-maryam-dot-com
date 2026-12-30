/**
 * Every public page: its address, the languages it is in, the day what it says last changed, its pictures, and a short
 * print of its content. The sitemap, the date on a treatment page and IndexNow all read this one list, so they agree.
 */
import { createHash } from "node:crypto";
import { cache } from "react";
import { langs, paired, type Lang } from "@/content/lang";
import { factsChecked, officeIds, offices, privacyChanged, type OfficeId } from "@/content/practice";
import { careIn, officeIn, pricesIn, treatmentIn } from "@/content/said";
import { textChanged, textRead, treatments } from "@/content/treatments";
import { today } from "./days";
import { hasDb, many, one, pool } from "./db";
import { publicFacts } from "./facts";
import { sitePairs } from "./gallery";
import { ORIGIN } from "./origin";
import { sitePieces } from "./pieces";
import { askPage } from "./questions";
import { siteParts } from "./community";
import { currentPrices } from "./pricebook";
import { priced } from "./prices";
import { shareImage } from "./share";
import { note } from "./note";
import { bookingOpen, publicHours } from "./site";

export type PublicPage = { path: string; langs: readonly Lang[]; /** A day in Tehran, YYYY-MM-DD. */ changed: string; images: Record<Lang, string[]>; print: string };

/** When the facts and hours kept in the clinic app were last saved, and when pictures last came or went. Nothing here may stop a page. */
const keptDays = cache(async () => {
  const none = { facts: null as string | null, parts: null as string | null, hours: null as string | null, pairs: {} as Record<string, string> };
  if (!hasDb()) return none;
  const day = (at: Date | null | undefined) => (at ? today(at) : null);
  try {
    const kept = await one<{ facts: Date | null; parts: Date | null; hours: Date | null }>(pool(), "select (select at from clinic.settings where key = 'facts') as facts, (select at from clinic.settings where key = 'community') as parts, (select max(at) from clinic.audit where action = 'hours.save') as hours");
    const pairs = await many<{ treatment: string; at: Date }>(pool(), "select treatment, max(coalesce(withdrawn_at, published_at)) as at from clinic.gallery group by treatment");
    return { facts: day(kept?.facts), parts: day(kept?.parts), hours: day(kept?.hours), pairs: Object.fromEntries(pairs.map((p) => [p.treatment, today(p.at)])) };
  } catch (e) { note("The days of the pages could not be read", e); return none; }
});
/** The latest of these days, and never one still to come. */
const latest = (...days: (string | null | undefined)[]) => { const now = today(); return days.filter((d): d is string => Boolean(d) && d! <= now).sort().at(-1) ?? factsChecked; };

/** The day a treatment page last changed. A price list, a pair of pictures or an article that shows there counts too. */
export async function treatmentChanged(slug: string, kept?: Awaited<ReturnType<typeof keptDays>>) {
  const prices = await currentPrices(), reads = (await sitePieces()).filter((p) => p.treatment === slug), days = kept ?? (await keptDays());
  return latest(textChanged, textRead, prices && priced(prices, slug).length ? prices.asOf : null, days.pairs[slug], ...reads.map((p) => today(p.updated_at)));
}

export async function publicPages(): Promise<PublicPage[]> {
  const [prices, pairs, pieces, facts, hours, open, kept, ask, parts] = await Promise.all([currentPrices(), sitePairs(), sitePieces(), publicFacts(), publicHours(), bookingOpen(), keptDays(), askPage(), siteParts()]);
  const print = (...x: unknown[]) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);
  const page = (path: string, changed: string, said: unknown, more: string[] = []): PublicPage => {
    const own: readonly Lang[] = paired(path) ? langs : ["fa"], images = (lang: Lang) => [`${ORIGIN}${shareImage(lang, path).url}`, ...more];
    return { path, langs: own, changed, images: { fa: images("fa"), en: images("en") }, print: print(changed, said) };
  };
  const where = (id: OfficeId) => [...langs.map((l) => officeIn(l, id, facts.unit[id])), offices[id].map, hours[id], facts.english];
  const pairDay = latest(...Object.values(kept.pairs)), money = prices && { asOf: prices.asOf, rows: langs.map((l) => pricesIn(l, priced(prices))), figures: prices.figures, fee: facts.visit };
  const ones = await Promise.all(treatments.map(async (t) => page(`/treatments/${t.slug}`, await treatmentChanged(t.slug, kept), [langs.map((l) => [treatmentIn(l, t), careIn(l, t.care)]), prices && priced(prices, t.slug).map((g) => g.items.map((i) => prices.figures[i.id])), pairs.filter((p) => p.treatment === t.slug).map((p) => p.id), pieces.filter((p) => p.treatment === t.slug).map((p) => p.slug)])));
  const visits = [officeIds.map(where), open];
  return [
    page("/", latest(factsChecked, textChanged, kept.facts, kept.hours, prices?.asOf, pairs.length ? pairDay : null), [visits, facts, prices?.asOf, pairs.slice(0, 3).map((p) => p.id), ones.map((o) => o.print)]),
    page("/treatments", textChanged, langs.map((l) => treatments.map((t) => { const s = treatmentIn(l, t); return [s.name, s.line]; }))),
    ...ones,
    ...(money ? [page("/prices", latest(prices!.asOf, kept.facts), money)] : []),
    ...officeIds.map((id) => page(`/offices/${id}`, latest(factsChecked, kept.facts, kept.hours), where(id))),
    page("/book", latest(factsChecked, kept.hours), visits),
    ...(pairs.length ? [page("/before-after", pairDay, pairs, pairs.flatMap((p) => [`${ORIGIN}/before-after/${p.id}/before`, `${ORIGIN}/before-after/${p.id}/after`]))] : []),
    ...(pieces.length ? [page("/read", latest(...pieces.map((p) => today(p.updated_at))), pieces.map((p) => [p.slug, p.title])), ...pieces.map((p) => page(`/read/${p.slug}`, latest(today(p.updated_at)), [p.title, p.body]))] : []),
    ...(ask.shown ? [page("/ask", latest(...ask.all.map((a) => today(a.updated_at)), kept.parts), [ask.open, ask.all.map((a) => [a.slug, a.title])]), ...ask.all.map((a) => page(`/ask/${a.slug}`, latest(today(a.updated_at)), [a.title, a.answer]))] : []),
    ...(parts.gifts ? [page("/gift", latest(kept.parts), "gift")] : []),
    page("/privacy", privacyChanged, privacyChanged),
  ];
}
/** The day one page last changed, by its Persian address. */
export const changedOn = async (path: string) => (await publicPages()).find((p) => p.path === path)?.changed ?? factsChecked;
