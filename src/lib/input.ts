/** What a request for a visit must look like. The form and the server use the same rules. */
import { isLang, type Lang } from "@/content/lang";
import { isOfficeId, type OfficeId } from "@/content/practice";
import { DAYS_OFFERED, latinDigits, nextDays } from "./days";

/** Marks that steer the direction of a line. They come along unseen when a name or a number is copied from a contact or a message. */
const unseen = (s: string) => s.replace(/[\u200b\u200e\u200f\u061c\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g, "");
/** One spelling for a name, whichever keyboard wrote it: Arabic letters, joined shapes, a stretched line, and stray joiners. */
export const tidyName = (raw: string) => unseen(raw.normalize("NFKC")).replace(/[يىۍې]/g, "ی").replace(/[كڪ]/g, "ک").replace(/ـ/g, "").replace(/[\u200c\u200d]+/g, "\u200c").replace(/\s+/g, " ").replace(/\u200c(?= |$)|(^| )\u200c/g, "$1").replace(/ +/g, " ").trim();
export const validName = (name: string) => name.length >= 3 && name.length <= 80 && /^[\p{L}\p{M}\u200c' .-]+$/u.test(name);

/** Accepts 0912…, 912…, 98912…, +98912… in Persian or Latin digits, and keeps one form. */
export function normalMobile(raw: string) {
  const m = /^(?:(?:\+|00)?98)?0?(9\d{9})$/.exec(latinDigits(unseen(raw).normalize("NFKC")).replace(/[\s\-()./\u200c\u2010-\u2015]/g, ""));
  return m ? `0${m[1]}` : null;
}

/** One plain address, or null. */
export const readEmail = (raw: string) => { const e = latinDigits(unseen(raw)).trim().replace(/\u200c/g, "").toLowerCase(); return e.length <= 120 && /^[^@\s<>"',;]+@[^@\s<>"',;]+\.[^@\s<>"',;]{2,}$/.test(e) ? e : null; };

export type NewRequest = { office: OfficeId; day: string; name: string; mobile: string; clock?: string | null; email?: string | null; news?: boolean; /** The language of the form. Left out when the clinic writes the visit down itself. */ lang?: Lang };
export type Problem = "office" | "day" | "clock" | "name" | "mobile" | "email";
/** The days and times on offer when the request arrived. */
export type OnOffer = { day: string; times: string[] | null }[];

export function readRequest(data: Record<string, unknown>, now = new Date(), offered?: Record<OfficeId, OnOffer>): { ok: true; value: NewRequest } | { ok: false; why: Problem } {
  const text = (k: string) => (typeof data[k] === "string" ? (data[k] as string).slice(0, 200) : "");
  const office = text("office");
  if (!isOfficeId(office)) return { ok: false, why: "office" };
  const day = text("day");
  const clock = text("clock") || null;
  const offer = offered?.[office].find((o) => o.day === day);
  if (offered && !offer) return { ok: false, why: "day" };
  if (offer?.times && !(clock && /^([01]\d|2[0-3]):[0-5]\d$/.test(clock))) return { ok: false, why: "clock" };
  // One day of slack, so a page left open over midnight still works.
  if (!offered && !nextDays(office, DAYS_OFFERED + 1, new Date(now.getTime() - 864e5)).includes(day) && !nextDays(office, DAYS_OFFERED, now).includes(day)) return { ok: false, why: "day" };
  const name = tidyName(text("name"));
  if (!validName(name)) return { ok: false, why: "name" };
  const mobile = normalMobile(text("mobile"));
  if (!mobile) return { ok: false, why: "mobile" };
  const email = text("email").trim() ? readEmail(text("email")) : null;
  if (text("email").trim() && !email) return { ok: false, why: "email" };
  return { ok: true, value: { office, day, name, mobile, ...(offer?.times ? { clock } : {}), ...(email ? { email, ...(data.news ? { news: true } : {}) } : {}), ...(isLang(data.lang) ? { lang: data.lang } : {}) } };
}

/** Whole tomans from "۳٬۹۰۰٬۰۰۰" or "3900000". Null when it is not a number. */
export function readToman(raw: string) {
  const t = latinDigits(raw).replace(/[\s,،٬٫]/g, "");
  const n = /^-?\d{1,12}$/.test(t) ? Number(t) : NaN;
  return Number.isSafeInteger(n) && n !== 0 ? n : null;
}
/** An amount such as ۰٫۵ or 0.5. */
export function readAmount(raw: string) {
  const t = latinDigits(raw).replace(/\s/g, "").replace(/[٫،/]/g, ".");
  const n = /^\d{1,6}(\.\d{1,3})?$/.test(t) ? Number(t) : NaN;
  return n > 0 ? n : null;
}
