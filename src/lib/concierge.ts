/**
 * Understands a sentence typed on the public site and answers it with what the practice itself has published: a price, a
 * place, a free time, a treatment, a written answer. It runs in the visitor's own browser while they type. When it is not
 * sure, the server asks a model that can only choose between the same answers. No medical text is ever written here.
 */
import { treatmentsIn, type Slug } from "@/content/lexicon";
import { officeIds, officeOn, offices, type OfficeId, type Weekday } from "@/content/practice";
import { addDays, today, weekdayOf } from "./days";
import { flat } from "./warning";

export type Need = "price" | "time" | "place" | "treatment" | "before" | "result" | "pay" | "mine" | "doctor";
export const needs: readonly Need[] = ["price", "time", "place", "treatment", "before", "result", "pay", "mine", "doctor"];
export type Found = { need: Need; about: Slug[]; office?: OfficeId; day?: string; sure: boolean };

const says: Record<Exclude<Need, "treatment">, RegExp> = {
  mine: /(?:نوبت|وقت|پرونده|برنامه|کارت|اعتبار|امتیاز)(?:م|ام| ?ا?ی من| من| خودم)(?= |$)|باشگاه|صفحه ?ی? من|کارت هدیه|پیگیری نوبت|کنسل|لغو|جابه ?جا|\bmy (?:visit|appointment|plan|record|card|page)|cancel|reschedule/u,
  price: /قیمت|هزینه|چند ?ه(?= |$)|چند (?:تومن|تومان|در ?میاد|می ?شه|میشه|است)|چقدر ?(?:می ?شه|میشه|در ?میاد|پول|است|ه)|تعرفه|ارزون|ارزان|گرون|گران|gheymat|hazine|price|costs?(?= |$)|how much|fees?(?= |$)/u,
  before: /(?:قبل|پیش) از|بار ?دار|شیر ?ده|حامله|امادگی|چی بگم|چه بگویم|before|pregnan|breast ?feed|prepare/u,
  pay: /پرداخت|کارت ?خوان|کارت به کارت|نقد|قسط|بیعانه|(?:^| )pay|card reader|cash|instal/u,
  result: /نتیجه|تضمین|دائمی|دایمی|ماندگار|چقدر می ?مونه|جواب می ?ده|guarantee|permanent|results?(?= |$)|how long does .* last/u,
  time: /نوبت|(?:^| )وقت|رزرو|ویزیت|زود ?ترین|نزدیک ?ترین|خالی|کی بیام|nobat|appointment|book|earliest|available|free time|visit(?= |$)/u,
  place: /کجا|ادرس|نشانی|لوکیشن|نقشه|مسیر|پارکینگ|تلفن|شماره|تماس|ساعت|باز(?:ه|ید|ین| است)?(?= |$)|تعطیل|چه روز|چند شنبه|امروز|فردا|مطب|address|where|location|(?:^| )map|phone|number|open|hours?(?= |$)|today|tomorrow|which days?/u,
  doctor: /مدرک|بورد|تخصص|متخصص|دانشگاه|سابقه|نظام پزشکی|کیه|کیست|credentials?|qualif|certified|who is|graduate/u,
};
const where: Record<OfficeId, RegExp> = { karaj: /کرج|طالقانی|البرز|karaj/u, tehran: /تهران|تهرون|شهرک|غرب|حافظی|tehran/u };
const days: readonly [Weekday, RegExp][] = [["Sun", /یک ?شنبه|sunday/u], ["Mon", /دو ?شنبه|monday/u], ["Tue", /سه ?شنبه|tuesday/u], ["Wed", /چهار ?شنبه|چارشنبه|wednesday/u], ["Thu", /پنج ?شنبه|thursday/u], ["Fri", /جمعه|friday/u], ["Sat", /(?:^| )شنبه|saturday/u]];

/** The next date that is meant: "امروز", "فردا", or the coming day with that name. */
function dayIn(t: string, now: string): string | undefined {
  if (/امروز|today|الان/u.test(t)) return now;
  if (/پس ?فردا/u.test(t)) return addDays(now, 2);
  if (/فردا|tomorrow/u.test(t)) return addDays(now, 1);
  const hit = days.find(([, r]) => r.test(t))?.[0];
  if (!hit) return;
  for (let i = 0; i < 7; i++) if (weekdayOf(addDays(now, i)) === hit) return addDays(now, i);
}

/** Null when nothing in the sentence is known here. `sure` is false when it could be about something else as well. */
export function understand(raw: string, now = today()): Found | null {
  const t = flat(raw).replace(/[^\p{L}\p{N} ]/gu, " ").replace(/ +/g, " ").trim();
  if (t.length < 2) return null;
  const about = treatmentsIn(t), office = officeIds.find((o) => where[o].test(t)), day = dayIn(t, now), many = t.split(" ").length;
  const hit = (Object.keys(says) as (keyof typeof says)[]).filter((k) => says[k].test(t));
  let need: Need | undefined = hit[0];
  // "نوبت بوتاکس" wants a time, "وقت خالی دوشنبه" too; "ساعت" beside a treatment is about the treatment.
  if (need === "place" && about.length) need = "treatment";
  if (!need) need = about.length ? "treatment" : office || day ? "place" : undefined;
  if (!need) return null;
  // Someone who describes themselves at length, or asks how, why or whether, wants more than a card.
  const asks = /چرا|چطور|چجوری|چگونه|(?:^| )(?:ایا|میشه|می شه|میتونم|می توانم|خوبه|بهتره|لازم|ضرر|عوارض|خطر|درد)|\b(?:why|should i|can i|is it|does it|hurt|safe|side effects?)\b/u.test(t);
  const plain = need === "price" || need === "place" || need === "mine" || need === "doctor" || need === "pay" || need === "time" || need === "before" || need === "result";
  return { need, about, ...(office && { office }), ...(day && { day }), sure: plain ? many <= 14 : !asks && many <= 8 };
}

/* what is shown */
export type PriceRow = { id: string; name: string; note?: string; for?: readonly string[]; at: readonly [number | null, number | null] };
export type Site = { prices: { asOf: string; rows: PriceRow[] } | null; faq: { q: string; a: string }[]; open: boolean; hours: Record<OfficeId, string | null>; fee: string | null; /** Whether she takes questions, and what she has answered so far. */ ask?: boolean; asked?: { q: string; a: string; href: string }[] };
export type Offered = Record<OfficeId, { day: string; times: string[] | null }[]>;
export type Card =
  | { kind: "prices"; about: Slug[]; rows: PriceRow[]; asOf: string; office?: OfficeId }
  | { kind: "office"; office: OfficeId; day?: string; here?: boolean }
  | { kind: "closed"; day: string }
  | { kind: "times"; office?: OfficeId; day?: string }
  | { kind: "treatments"; about: Slug[] }
  | { kind: "before"; about: Slug[] }
  | { kind: "written"; q: string; a: string }
  | { kind: "mine" } | { kind: "doctor" } | { kind: "person" };

/** At most three, the answer first and then the step that usually comes next. */
export function cardsFor(f: Found | null, s: Site): Card[] {
  if (!f) return [{ kind: "person" }];
  const out: Card[] = [], { about, office } = f, ask = (i: number): Card[] => (s.faq[i] ? [{ kind: "written", ...s.faq[i]! }] : []);
  if (f.need === "price") {
    const rows = (s.prices?.rows ?? []).filter((r) => about.some((x) => r.for?.includes(x)) && (!office || r.at[officeIds.indexOf(office)] !== null));
    if (s.prices && rows.length) out.push({ kind: "prices", about, rows: rows.slice(0, 5), asOf: s.prices.asOf, office });
    // A visit itself has a price as well.
    else if (!about.length && s.faq[5]) out.push(...ask(5));
    if (about.length) out.push({ kind: "treatments", about });
    else if (s.prices) out.push({ kind: "prices", about: [], rows: [], asOf: s.prices.asOf });
  } else if (f.need === "time") out.push({ kind: "times", office: office ?? (f.day ? officeOn(weekdayOf(f.day)) ?? undefined : undefined), day: f.day }, ...(about.length ? [{ kind: "treatments", about } as Card] : []));
  else if (f.need === "place") {
    const on = f.day ? officeOn(weekdayOf(f.day)) : null;
    if (f.day && (!on || (office && office !== on))) out.push(office && on ? { kind: "office", office, day: f.day, here: false } : { kind: "closed", day: f.day });
    else out.push(...(office ?? on ? [office ?? on!] : officeIds).map((o): Card => ({ kind: "office", office: o, day: f.day, here: f.day ? true : undefined })));
  } else if (f.need === "treatment") out.push({ kind: "treatments", about }, ...cardsFor({ ...f, need: "price" }, s).filter((c) => c.kind === "prices" && c.rows.length));
  else if (f.need === "before") out.push({ kind: "before", about }, ...(about.length ? [{ kind: "treatments", about } as Card] : []));
  else if (f.need === "result") out.push(...ask(3), ...(about.length ? [{ kind: "treatments", about } as Card] : []));
  else if (f.need === "pay") out.push(...ask(4));
  else out.push({ kind: f.need });
  return out.length ? out.slice(0, 3) : [{ kind: "person" }];
}
/** The first free start, in one office or in either. */
export function firstFree(o: Offered, office?: OfficeId, day?: string) {
  return (office ? [office] : officeIds).flatMap((id) => o[id].filter((x) => !day || x.day === day).slice(0, 1).map((x) => ({ office: id, ...x }))).sort((a, b) => (a.day < b.day ? -1 : 1));
}
export const nameOf = (o: OfficeId) => offices[o].name;
