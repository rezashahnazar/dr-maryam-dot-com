/** Every day is a day in Tehran. Safe to use in the browser and on the server. */
import type { Lang } from "@/content/lang";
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
const english = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o });
const nameEn = english({ weekday: "long" }), dateEn = english({ month: "long", day: "numeric" }), fullEn = english({ month: "long", day: "numeric", year: "numeric" });
/** The same day as a reader of each language says it: دوشنبه ۷ دی, or Monday, December 28. */
export const dayIn = {
  name: (lang: Lang, day: string) => (lang === "fa" ? dayName(day) : nameEn.format(noon(day))),
  date: (lang: Lang, day: string) => (lang === "fa" ? dayDate(day) : dateEn.format(noon(day))),
  long: (lang: Lang, day: string) => (lang === "fa" ? longDay(day) : `${nameEn.format(noon(day))}, ${dateEn.format(noon(day))}`),
  withYear: (day: string) => fullEn.format(noon(day)),
};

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
export const digitsIn = (lang: Lang, s: string) => (lang === "fa" ? faDigits(s) : s);
export const latinDigits = (s: string) =>
  s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

const numeric = persian({ year: "numeric", month: "2-digit", day: "2-digit" });
const monthOnly = persian({ month: "long" });
const yearOnly = persian({ year: "numeric" });
const latinParts = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", { timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric" });
/** ۱۴۰۵/۱۰/۰۶ */
export const shortDay = (day: string) => numeric.format(noon(day));
export const monthName = (day: string) => `${monthOnly.format(noon(day))} ${yearOnly.format(noon(day)).replace(/[^۰-۹]/g, "")}`;
/** Year, month and day of the Persian calendar. */
export function persianParts(day: string): [number, number, number] {
  const p = Object.fromEntries(latinParts.formatToParts(noon(day)).map((x) => [x.type, Number(x.value)]));
  return [p.year!, p.month!, p.day!];
}
/** Turns ۱۴۰۵/۱۰/۶ into 2026-12-27, or null when there is no such day. */
export function fromPersian(text: string) {
  const m = /^(1[34]\d{2})[/\-. ](\d{1,2})[/\-. ](\d{1,2})$/.exec(latinDigits(text).trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  // Close by arithmetic, then exact by looking.
  const guess = new Date(Date.UTC(y + 621, 2, 21 + (mo <= 7 ? (mo - 1) * 31 : 186 + (mo - 7) * 30) + d - 1, 12)).toISOString().slice(0, 10);
  for (const n of [0, -1, 1, -2, 2]) {
    const day = addDays(guess, n), [py, pm, pd] = persianParts(day);
    if (py === y && pm === mo && pd === d) return day;
  }
  return null;
}
/** The first and last day of the Persian month that holds this day. */
export function persianMonth(day: string): [string, string] {
  const first = addDays(day, 1 - persianParts(day)[2]);
  let last = addDays(first, 28);
  while (persianParts(addDays(last, 1))[2] !== 1) last = addDays(last, 1);
  return [first, last];
}
/** The same day some Persian months later, or that month's last day. `keep` is the day of the month it was first set for. */
export function addPersianMonths(day: string, n: number, keep?: number | null) {
  const [y, m, at0] = persianParts(day), d = keep ?? at0;
  const at = m - 1 + n, year = y + Math.floor(at / 12), month = (((at % 12) + 12) % 12) + 1;
  for (let k = d; k > 27; k--) { const out = fromPersian(`${year}/${month}/${k}`); if (out) return out; }
  return fromPersian(`${year}/${month}/${Math.min(d, 28)}`)!;
}
export const daysBetween = (from: string, to: string) => Math.round((noon(to).getTime() - noon(from).getTime()) / 864e5);
/** امروز، فردا، ۳ روز دیگر، ۵ روز پیش */
export function near(day: string, now = today()) {
  const n = daysBetween(now, day);
  return n === 0 ? "امروز" : n === 1 ? "فردا" : n === -1 ? "دیروز" : n > 0 ? `${faDigits(n)} روز دیگر` : `${faDigits(-n)} روز پیش`;
}
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", hour12: false });
export const clockNow = (now = new Date()) => clock.format(now);
/** When something happened: the hour if it was today, otherwise the day. */
export const when = (at: Date) => (today(at) === today() ? `امروز ${faDigits(clockNow(at))}` : dayDate(today(at)));
/** The next working day of an office, today included. */
export const nextOpen = (office: OfficeId, from = today()) => {
  for (let i = 0; i < 8; i++) if (offices[office].days.includes(weekdayOf(addDays(from, i)))) return addDays(from, i);
  return from;
};
