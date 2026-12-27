/** What a request for a visit must look like. The form and the server use the same rules. */
import { isOfficeId, type OfficeId } from "@/content/practice";
import { DAYS_OFFERED, latinDigits, nextDays } from "./days";

export const tidyName = (raw: string) => raw.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\s+/g, " ").trim();
export const validName = (name: string) => name.length >= 3 && name.length <= 80 && /^[\p{L}\p{M}\u200c' .-]+$/u.test(name);

/** Accepts 0912…, 912…, 98912…, +98912… in Persian or Latin digits, and keeps one form. */
export function normalMobile(raw: string) {
  const m = /^(?:\+98|0098|98|0)?(9\d{9})$/.exec(latinDigits(raw).replace(/[\s\-()\u200c\u200e\u200f]/g, ""));
  return m ? `0${m[1]}` : null;
}

export type NewRequest = { office: OfficeId; day: string; name: string; mobile: string };
export type Problem = "office" | "day" | "name" | "mobile";

export function readRequest(data: Record<string, unknown>, now = new Date()): { ok: true; value: NewRequest } | { ok: false; why: Problem } {
  const text = (k: string) => (typeof data[k] === "string" ? (data[k] as string).slice(0, 200) : "");
  const office = text("office");
  if (!isOfficeId(office)) return { ok: false, why: "office" };
  const day = text("day");
  // One day of slack, so a page left open over midnight still works.
  if (!nextDays(office, DAYS_OFFERED + 1, new Date(now.getTime() - 864e5)).includes(day) && !nextDays(office, DAYS_OFFERED, now).includes(day)) return { ok: false, why: "day" };
  const name = tidyName(text("name"));
  if (!validName(name)) return { ok: false, why: "name" };
  const mobile = normalMobile(text("mobile"));
  if (!mobile) return { ok: false, why: "mobile" };
  return { ok: true, value: { office, day, name, mobile } };
}
