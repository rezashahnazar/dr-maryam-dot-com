/**
 * Reads the time limits in a plan the doctor wrote and signed: "تا فردا ورزش نکنید" becomes a line that knows when it is
 * over. Fixed rules only, no model: the words shown are always her own, and a line that could be read in two ways simply
 * has no clock. When in doubt a limit ends later, never sooner.
 */
import { addDays, today } from "./days";
import { numbersSaid, wordsIn } from "./spoken";

/** `end` is a moment for hours, and the last day still in force for days. */
export type Limit = { until: string; end: number; days: number | null };
export type CourseLine = { text: string; limit: Limit | null };

const NOT = /^(?:ن(?:کن|رو|خور|کش|زن|خواب|مال|ده|گیر|شو|بر|پوش|یا|نوش|خار|گذار|باش|دار|نشین|ساب|تراش)\p{L}*|پرهیز|خودداری|دوری|استراحت|ادامه|بزنید|بمالید|بخورید|بپوشید|استفاده)$/u;
/** The start of the day after, in Tehran. A day in a plan lasts to its midnight. */
const midnightAfter = (day: string) => Date.parse(`${addDays(day, 1)}T00:00:00+03:30`);

export function limitIn(line: string, signed: Date): Limit | null {
  const words = wordsIn(line), w = words.map((x) => x.w), day = today(signed);
  // Someone has to do or leave something, or it is only a remark: "نتیجه تا دو هفته دیده می‌شود".
  if (!w.some((x) => NOT.test(x))) return null;
  // "هر چهار ساعت", "روزی دو بار", "بعد از سه روز", "دو تا سه روز": a rhythm, a beginning or a guess, never an end.
  if (w.some((x, i) => /^(?:هر|بار|بعد|حدود|تقریبا|معمولا|اگر)$/.test(x) || (x === "پس" && w[i + 1] !== "فردا"))) return null;
  const limits: Limit[] = [], days = (n: number, until: string) => limits.push({ until, end: midnightAfter(addDays(day, n)), days: n });
  for (let i = 0; i < w.length; i++) {
    if (w[i] !== "تا") continue;
    if (w[i + 1] === "فردا") days(1, "فردا");
    else if (/^(?:امشب|شب)$/.test(w[i + 1] ?? "")) days(0, "امشب");
    else if (w[i + 1] === "پس" && w[i + 2] === "فردا") days(2, "پس‌فردا");
  }
  const nums = numbersSaid(line);
  for (const x of nums) {
    const i = words.findIndex((y) => y.from === x.from), before = w[i - 1] ?? "";
    // "دو سه روز" is a guess as well.
    if (nums.some((y) => y !== x && line.slice(y.to, x.from).trim() === "" && y.to <= x.from)) return null;
    // "دو تا سه": the number before it says this is a range.
    if (before === "تا" && nums.some((y) => y.to <= words[i - 1]!.from && line.slice(y.to, words[i - 1]!.from).trim() === "")) return null;
    if (/^ساعت/.test(x.next) && x.n > 0 && x.n <= 72) limits.push({ until: line.slice(x.from, x.nextTo), end: signed.getTime() + x.n * 3_600_000, days: null });
    else { const k = /^روز/.test(x.next) ? 1 : /^هفته/.test(x.next) ? 7 : 0; if (k && Number.isInteger(x.n) && x.n > 0 && x.n * k <= 60) days(x.n * k, line.slice(x.from, x.nextTo)); else if (k || /^(?:ساعت|ماه)/.test(x.next)) return null; }
  }
  return limits.length === 1 ? limits[0]! : null;
}
/** Her plan, line by line and in her order. A line with several sentences keeps each one apart only when one of them has a clock. */
export function courseOf(body: string, signed: Date): CourseLine[] {
  return body.split(/\n+/).map((x) => x.trim()).filter(Boolean).flatMap((line) => {
    const parts = line.split(/(?<=[.!؟])\s+/), each = parts.map((text) => ({ text, limit: limitIn(text, signed) }));
    return parts.length > 1 && each.some((x) => x.limit) ? each : [{ text: line, limit: parts.length > 1 ? null : limitIn(line, signed) }];
  });
}
