/**
 * One answer to one question: a sentence that answers it, what belongs beside that sentence, and at most one thing to press.
 * Everything here is put together from what the practice has published. Where the site holds no answer, it says so and gives
 * the phone of the office. No medical text is ever written here.
 */
import { at, type Lang } from "@/content/lang";
import type { Slug } from "@/content/lexicon";
import { doctor, officeIds, officeOn, type OfficeId } from "@/content/practice";
import { replies } from "@/content/replies";
import { careIn, doctorIn, listOf, officeIn, treatmentIn } from "@/content/said";
import { bySlug } from "@/content/treatments";
import { plainText, subject, type Found } from "./concierge";
import { addDays, clockNow, dayIn, digitsIn, latinDigits, today, weekdayOf } from "./days";
import { dateIn, toman } from "./prices";

export type PriceRow = { id: string; name: string; note?: string; for?: readonly string[]; at: readonly [number | null, number | null] };
export type Site = { prices: { asOf: string; rows: PriceRow[] } | null; faq: { q: string; a: string }[]; open: boolean; hours: Record<OfficeId, string | null>; fee: string | null; /** Whether the guide may write an answer from the site's own pages. */ guide?: boolean; gift?: boolean; /** Whether she takes questions, and what she has answered so far. */ ask?: boolean; asked?: { q: string; a: string; href: string }[] };
/** What is known while prices, hours and written answers are not here: nothing that would have to be guessed. */
export const BARE: Site = { prices: null, faq: [], open: false, hours: { karaj: null, tehran: null }, fee: null };
export type Offered = Record<OfficeId, { day: string; times: string[] | null }[]>;
export type Days = { offers: Offered | null; closed: { day: string; office: OfficeId | null }[] } | null;

export type Press = { text: string; href: string; out?: boolean; book?: { office: OfficeId | ""; day?: string; clock?: string } };
/** `end` stands at the far side: a phone number, or what pressing it does. */
export type Line = { href: string; title: string; sub?: string; end?: string; number?: boolean; out?: boolean };
export type Reply = {
  say: string; more?: string; tell?: readonly string[];
  table?: { head: string; cols: string[]; rows: { id: string; name: string; note?: string; cells: (string | null)[] }[] };
  slots?: Press[]; lines?: Line[]; act?: Press; links?: Press[];
  /** Questions that usually come next. The field understands every one of them. */
  next: string[];
};

/** A phone number keeps its own order inside a Persian sentence. */
const ltr = (s: string) => `\u2066${s}\u2069`;
/** "امروز", "فردا", or the day with its date. */
const dayName = (lang: Lang, day: string) => { const w = replies[lang], now = today(); return day === now ? w.today_ : day === addDays(now, 1) ? w.tomorrow : dayIn.long(lang, day); };
/** The next day somebody is there, holidays left out. */
function openFrom(day: string, live: Days, only?: OfficeId) {
  for (let i = 0, d = day; i < 15; i++, d = addDays(d, 1)) { const o = officeOn(weekdayOf(d)); if (o && (!only || o === only) && !live?.closed.some((c) => c.day === d && (!c.office || c.office === o))) return { day: d, office: o }; }
  return null;
}
/** Whether the office has closed for the day, read from its published hours: "ساعت ۱۳ تا ۲۰". Where the days differ it does not judge. */
export function isOver(hours: string | null, clock = clockNow()) {
  const m = /^\D*[\d:]+\D+(\d{1,2})(?::(\d\d))?$/.exec(latinDigits(hours ?? ""));
  return Boolean(m) && clock >= `${m![1]!.padStart(2, "0")}:${m![2] ?? "00"}`;
}
/** The first free start, in one office or in either. */
export const firstFree = (o: Offered, office?: OfficeId, day?: string) =>
  (office ? [office] : officeIds).flatMap((id) => o[id].filter((x) => (!day || x.day === day) && x.times?.length !== 0).slice(0, 1).map((x) => ({ office: id, ...x }))).sort((a, b) => (a.day + (a.times?.[0] ?? "") < b.day + (b.times?.[0] ?? "") ? -1 : 1));

/** The rows of the price list that the sentence itself names: "زیر بغل", "پروفایلو", "اینتلا". */
const COMMON = new Set("قیمت هزینه چند چنده چقدر چقدره تومان تومن در کرج تهران مطب شما رو را با یا از برای price prices cost costs how much is the for in karaj tehran and or".split(" "));
export function namedRows(q: string, rows: readonly PriceRow[]): PriceRow[] {
  const asked = plainText(q).split(" ").filter((w) => w.length > 2 && !COMMON.has(w)), of = (r: PriceRow) => plainText(r.name).split(" ").filter((w) => w.length > 2 && !COMMON.has(w));
  const same = (a: string, b: string) => a === b || (a.length > 3 && b.startsWith(a)) || (b.length > 3 && a.startsWith(b));
  // A word that stands in every row tells nothing about which one is meant.
  const telling = asked.filter((w) => rows.length < 2 || !rows.every((r) => of(r).some((x) => same(w, x)))), hits = rows.map((r) => telling.filter((w) => of(r).some((x) => same(w, x))).length), most = Math.max(0, ...hits);
  return most ? rows.filter((_, i) => hits[i] === most) : [];
}
/** With the price list at hand, a name that stands in it is understood after all. */
export const settle = (f: Found | null, q: string, s: Site | null): Found | null => (f?.topic === "price" && !f.about.length && !f.sure && namedRows(q, s?.prices?.rows ?? []).length ? { ...f, sure: true, loose: false } : f);

/** `q` is the sentence itself. It decides which rows of the price list are meant and nothing else. */
export function replyTo(f: Found | null, q: string, s: Site, live: Days, lang: Lang): Reply {
  const w = replies[lang], d = doctorIn(lang), now = today(), topic = f?.topic, about = f?.about ?? [], office = f?.office, day = f?.day;
  const place = (o: OfficeId) => officeIn(lang, o), named = about.map((x) => treatmentIn(lang, bySlug(x)!)), one = named.length === 1 ? named[0] : undefined, inline = (x: (typeof named)[number]) => (lang === "fa" ? x.name : x.inline);
  const phones = (only?: OfficeId, sub: (o: OfficeId) => string = (o) => w.days(place(o).daysText, s.hours[o])): Line[] => (only ? [only] : officeIds).map((o) => ({ href: `tel:${place(o).tel}`, title: place(o).label, sub: sub(o), end: place(o).phone, number: true }));
  const maps = (): Line[] => officeIds.map((o) => ({ href: place(o).map, title: place(o).label, sub: place(o).address, end: w.route, out: true }));
  const pages = (list = named): Line[] => list.map((x) => ({ href: at(lang, `/treatments/${x.slug}`), title: x.name, sub: x.line }));
  const booking = (o: OfficeId | "" = ""): Press => ({ text: w.book, href: at(lang, o ? `/book?office=${o}` : "/book"), book: { office: o } }), asking: Press[] = lang === "fa" && s.ask ? [{ text: w.ask, href: "/ask" }] : [];
  const over = isOver(s.hours[officeOn(weekdayOf(now)) ?? "karaj"]) && Boolean(officeOn(weekdayOf(now))), from = (day_: string) => (day_ === now && over ? addDays(now, 1) : day_);
  const listed = Boolean(s.prices), priceQ = (x: (typeof named)[number]) => (listed ? [w.price(x.name)] : []);

  switch (topic) {
    case "doctor.studied": return { say: w.didStudy(w.family, d.school, d.hospital), next: [w.offices, w.soonest, w.services] };
    case "doctor.board": return { say: w.isBoard(w.family, d.school), ...(office && { more: w.open1(place(office).name, place(office).daysText, s.hours[office]), act: booking(office) }), next: [w.studied, w.offices, w.soonest] };
    case "doctor.who": return { say: w.who(d.name, d.school), more: w.whoMore, next: [w.studied, w.offices, w.services] };
    case "doctor.years": return { say: w.years(w.family, d.school), lines: phones(office), next: [w.studied, w.services] };
    case "doctor.number": return { say: w.number(w.family), lines: phones(office), next: [w.studied, w.board] };
    case "doctor.woman": return { say: w.woman(d.name), next: [w.studied, w.offices, w.soonest] };
    case "doctor.insta": return { say: w.insta, lines: [{ href: doctor.instagram, title: ltr(`@${doctor.instagram.split("/").pop()}`), end: w.open, out: true }], next: [w.studied, w.offices] };

    case "place.address": {
      if (!office) return { say: w.two, lines: maps(), next: [w.today, w.hours, w.phones] };
      const o = place(office);
      return { say: w.isAt(o.name, o.address), more: w.days(o.daysText, s.hours[office]), act: { text: w.route, href: o.map, out: true }, links: [{ text: ltr(o.phone), href: `tel:${o.tel}` }], next: [w.today, w.soonestIn(o.name)] };
    }
    case "place.else": return { say: w.only, lines: maps(), next: [w.today, w.hours, w.phones] };
    case "place.phone": return office ? { say: w.phoneOf(place(office).name, ltr(place(office).phone)), more: w.days(place(office).daysText, s.hours[office]), act: { text: w.call, href: `tel:${place(office).tel}` }, next: [w.soonestIn(place(office).name), w.offices] } : { say: w.phonesAre, lines: phones(), next: [w.today, w.soonest, w.offices] };
    case "place.hours": {
      if (office) return { say: w.open1(place(office).name, place(office).daysText, s.hours[office]), more: place(office).address, act: booking(office), next: [w.today, w.soonestIn(place(office).name), w.phones] };
      const h = s.hours.karaj;
      return { say: h && h === s.hours.tehran ? w.openBoth(h) : w.openDays, lines: phones(undefined, (o) => w.days(place(o).daysText, h && h === s.hours.tehran ? null : s.hours[o])), next: [w.today, w.soonest, w.offices] };
    }
    case "place.day": {
      const when = day ?? now, on = officeOn(weekdayOf(when)), shut = !on || Boolean(live?.closed.some((c) => c.day === when && (!c.office || c.office === on))), name = dayName(lang, when);
      if (!shut && on && when === now && over && (!office || office === on)) { const n = openFrom(addDays(now, 1), live, office); return { say: w.over(place(on).name), more: n ? w.nextIn(dayIn.long(lang, n.day), place(n.office).name) : undefined, lines: phones(office), next: [w.soonest, w.hours, w.offices] }; }
      if (!shut && on && (!office || office === on)) return { say: w.here(name, place(on).name, s.hours[on]), more: place(on).address, act: { text: w.route, href: place(on).map, out: true }, links: [{ text: ltr(place(on).phone), href: `tel:${place(on).tel}` }], next: [w.soonest, w.hours] };
      const after = openFrom(addDays(when, 1), live, office), more = after ? w.nextIn(dayIn.long(lang, after.day), place(after.office).name) : undefined;
      return { say: shut || !on ? w.shut(name) : w.notHere(name, place(office!).name, place(on).name), more, lines: phones(office), next: [w.soonest, w.hours, w.offices] };
    }

    case "price.visit": return s.fee && s.faq[5] ? { say: s.faq[5].a, act: booking(office), links: listed ? [{ text: w.seeAll, href: at(lang, "/prices") }] : [], next: [w.soonest, w.pay] } : { say: w.noFee, lines: phones(office), next: [w.prices, w.pay] };
    case "price": {
      if (!s.prices) return { say: w.noList, lines: phones(office), next: [w.offices, w.services] };
      const col = office ? officeIds.indexOf(office) : -1, day_ = dateIn(lang, s.prices.asOf), all: Press = { text: w.seeAll, href: at(lang, "/prices") }, money = (n: number | null) => (n === null ? null : toman(n, lang));
      const pool = about.length ? s.prices.rows.filter((r) => about.some((x) => r.for?.includes(x))) : s.prices.rows, meant = namedRows(q, pool), rows = meant.length ? meant : about.length ? pool : [];
      const here = office ? rows.filter((r) => r.at[col] !== null) : rows, next = [...(one ? [w.before(inline(one)), w.what(inline(one))] : []), w.soonest, w.pay].slice(0, 3);
      if (!rows.length) return about.length ? { say: w.noPrice(inline(named[0]!)), lines: pages(), links: [all], next: [w.soonest, w.offices] } : f?.loose ? { say: w.noSuch, act: undefined, links: [all, ...asking], lines: phones(office), next: [w.services, w.visitFee] } : { say: w.list(day_), act: all, next: [w.price(treatmentIn(lang, bySlug("botox")!).name), w.price(treatmentIn(lang, bySlug("filler")!).name), w.visitFee] };
      if (office && !here.length) return { say: w.notIn(rows.length === 1 ? rows[0]!.name : one?.name ?? w.these, place(office).name), more: rows.length === 1 ? w.costs(rows[0]!.name, money(rows[0]!.at[0]), money(rows[0]!.at[1])) : undefined, links: [all], act: booking(), next };
      if (here.length === 1) { const r = here[0]!; return { say: office ? w.costsIn(r.name, place(office).name, money(r.at[col]!)!) : w.costs(r.name, money(r.at[0]), money(r.at[1])), more: [r.note && `${r.note}.`, w.priceAt(day_)].filter(Boolean).join(" "), act: booking(office), links: [all], next }; }
      const figures = here.flatMap((r) => (office ? [r.at[col]!] : r.at.filter((n): n is number => n !== null))), title = one && here.every((r) => r.for?.includes(about[0]!)) ? one.name : w.these;
      return { say: w.range(title, office ? place(office).name : null, toman(Math.min(...figures), lang), toman(Math.max(...figures), lang)), table: { head: w.asOf(day_), cols: (office ? [office] : officeIds).map((o) => place(o).name), rows: here.slice(0, 6).map((r) => ({ id: r.id, name: r.name, note: r.note, cells: office ? [money(r.at[col]!)] : r.at.map(money) })) }, act: booking(office), links: [all], next };
    }

    case "time": {
      const want = office ?? (day ? officeOn(weekdayOf(day)) ?? undefined : undefined), next = [w.today, ...(one ? priceQ(one) : []), w.pay, w.offices].slice(0, 3);
      if (!s.open || !live?.offers) { const n = openFrom(from(day ?? now), live, want); return { say: n ? w.byPhone(dayName(lang, n.day), place(n.office).name) : w.byPhoneOnly, lines: phones(want), next }; }
      const then = day ? firstFree(live.offers, want, day) : [], list = then.length ? then : firstFree(live.offers, office), x = list[0], missed = day && !then.length ? w.notThen(dayName(lang, day)) : "";
      if (!x) return { say: missed + w.full, lines: phones(want), next };
      const other = list[1], link = { href: at(lang, `/book?office=${x.office}`) };
      if (!x.times) return { say: missed + w.firstDay(dayName(lang, x.day), place(x.office).name), act: { ...booking(x.office), book: { office: x.office, day: x.day } }, next: [...(other ? [w.soonestIn(place(other.office).name)] : []), ...next].slice(0, 3) };
      return { say: missed + w.first(dayName(lang, x.day), digitsIn(lang, x.times[0]!), place(x.office).name), slots: x.times.slice(0, 5).map((c) => ({ text: digitsIn(lang, c), ...link, book: { office: x.office, day: x.day, clock: c } })), links: [{ text: w.others, ...link, book: { office: x.office, day: x.day } }], next: [...(other ? [w.soonestIn(place(other.office).name)] : []), ...next].slice(0, 3) };
    }

    case "treatment": {
      if (!one) return { say: w.several, lines: pages(), more: w.exam, next: [...named.slice(0, 2).flatMap(priceQ), w.soonest] };
      return { say: w.isFor(one.name, one.line), more: w.exam, act: booking(), links: [{ text: w.about(inline(one)), href: at(lang, `/treatments/${one.slug}`) }], next: [...priceQ(one), w.before(inline(one)), w.soonest] };
    }
    case "services": return { say: w.kinds, lines: listOf(lang).map((g) => ({ href: at(lang, `/treatments#g-${g.id}`), title: g.name, sub: g.items.map((x) => x.name).join(lang === "fa" ? "، " : ", ") })), links: [{ text: w.all, href: at(lang, "/treatments") }], next: [...(listed ? [w.prices] : []), w.soonest, w.offices] };
    case "before": if (/بار ?دار|حامله|شیر ?(?:ده|می ?د)|pregnan|breast ?feed|nursing/.test(plainText(q))) return { say: w.carrying, lines: phones(office), links: asking, next: [...(one ? [w.before(inline(one))] : []), w.soonest, w.offices].slice(0, 3) };
      return { say: w.tell(named[0] && inline(named[0])), tell: careIn(lang, about[0] ? bySlug(about[0])!.care : "injection").before, more: w.exam, links: one ? [{ text: w.about(inline(one)), href: at(lang, `/treatments/${one.slug}`) }] : [], next: [...(one ? priceQ(one) : []), w.soonest, w.phones].slice(0, 3) };
    case "after": return { say: w.after, more: careIn(lang, about[0] ? bySlug(about[0])!.care : "injection").urgent, lines: phones(office), links: asking, next: [w.today, w.soonest] };
    case "result": return { say: s.faq[3]?.a ?? w.exam2, links: one ? [{ text: w.about(inline(one)), href: at(lang, `/treatments/${one.slug}`) }] : [], act: booking(office), next: [...(one ? priceQ(one) : []), w.studied, w.soonest].slice(0, 3) };
    case "pay": case "pay.parts": return { say: s.faq[4]?.a ?? w.other.other!, more: topic === "pay.parts" ? w.parts : undefined, lines: topic === "pay.parts" || !s.faq[4] ? phones(office) : undefined, next: [...(listed ? [w.prices] : []), w.visitFee, w.soonest] };
    case "mine": return { say: w.mine, act: { text: w.enter, href: "/me" }, next: [w.phones, w.soonest] };
    case "ask": return { say: w.exam2, more: asking.length ? w.askOr : w.toOffice, act: asking[0], lines: phones(office), links: one ? [{ text: w.about(inline(one)), href: at(lang, `/treatments/${one.slug}`) }] : [], next: [...(one ? [w.before(inline(one)), ...priceQ(one)] : []), w.soonest].slice(0, 3) };
    case "hello": return { say: w.hello, next: [w.today, ...(listed ? [w.prices] : []), w.services, w.soonest] };
    case "hello.thanks": return { say: w.thanks, next: [w.soonest, w.offices] };
    case "hello.self": return { say: w.self, next: [w.today, w.services, w.studied] };
    case "other.gift": if (s.gift && lang === "fa") return { say: w.other.giftOpen!, act: { text: w.gift, href: "/gift" }, next: [w.prices, w.offices] };
  }
  if (f && subject(f.topic) === "other") return { say: w.other[f.topic.split(".")[1] ?? "other"]!, more: w.toOffice, lines: phones(office), links: f.topic === "other.unlisted" ? [{ text: w.all, href: at(lang, "/treatments") }, ...asking] : asking, next: [w.services, w.today, w.soonest] };
  return { say: w.lost, more: w.toOffice, lines: phones(), links: asking, next: [w.services, ...(listed ? [w.prices] : []), w.offices] };
}
