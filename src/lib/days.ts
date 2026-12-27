/** Every day is a day in Tehran. Safe to use in the browser and on the server. */
import { offices, type OfficeId, type Weekday } from "@/content/practice";

export const ZONE = "Asia/Tehran";
const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" });
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
const persian = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fa-IR-u-ca-persian", { timeZone: "UTC", ...o });
const name = persian({ weekday: "long" });
const date = persian({ day: "numeric", month: "long" });

export const today = (now = new Date()) => ymd.format(now);
export const addDays = (day: string, n: number) => {
  const d = noon(day);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const weekdayOf = (day: string) => weekday.format(noon(day)) as Weekday;
export const dayName = (day: string) => name.format(noon(day));
export const dayDate = (day: string) => date.format(noon(day));
export const longDay = (day: string) => `${dayName(day)} ${dayDate(day)}`;

/** The next working days of an office, starting tomorrow. For today, people phone. */
export function nextDays(office: OfficeId, count: number, now = new Date()) {
  const out: string[] = [];
  const from = today(now);
  for (let i = 1; i < 60 && out.length < count; i++) {
    const day = addDays(from, i);
    if (offices[office].days.includes(weekdayOf(day))) out.push(day);
  }
  return out;
}

/** How far ahead a request can be made. */
export const DAYS_OFFERED = 6;

export const faDigits = (s: string | number) => String(s).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]!);
export const latinDigits = (s: string) =>
  s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
