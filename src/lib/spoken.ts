/** Numbers as people say them, so what a model heard can be checked against what was said. */
import { latinDigits } from "./days";

const units: Record<string, number> = { یک: 1, یه: 1, دو: 2, سه: 3, چهار: 4, چار: 4, پنج: 5, شش: 6, شیش: 6, هفت: 7, هشت: 8, نه: 9, ده: 10, یازده: 11, دوازده: 12, سیزده: 13, چهارده: 14, پانزده: 15, پونزده: 15, شانزده: 16, شونزده: 16, هفده: 17, هجده: 18, هیجده: 18, نوزده: 19 };
const tens: Record<string, number> = { بیست: 20, سی: 30, چهل: 40, پنجاه: 50, شصت: 60, هفتاد: 70, هشتاد: 80, نود: 90 };
const hundreds: Record<string, number> = { صد: 100, دویست: 200, سیصد: 300, چهارصد: 400, پانصد: 500, پونصد: 500, ششصد: 600, هفتصد: 700, هشتصد: 800, نهصد: 900 };
const worth = (w: string) => units[w] ?? tens[w] ?? hundreds[w];
/** One spelling for each letter, keeping where in the original each one stood. */
function letters(s: string) {
  const at: number[] = [];
  let t = "";
  const d = latinDigits(s);
  for (let i = 0; i < d.length; i++) {
    const c = d[i]!;
    if (/[\u064b-\u065f\u0640]/.test(c)) continue;
    t += /[يى]/.test(c) ? "ی" : c === "ك" ? "ک" : /[أإآ]/.test(c) ? "ا" : c === "ة" ? "ه" : c === "ؤ" ? "و" : /[\u200c-\u200f\u00a0]/.test(c) ? " " : c.toLowerCase();
    at.push(i);
  }
  return { t, at };
}
type Word = { w: string; from: number; to: number };
export function wordsIn(s: string): Word[] {
  const { t, at } = letters(s), out: Word[] = [];
  for (const m of t.matchAll(/\d+(?:[.٫/]\d+)?|\p{L}+/gu)) {
    const from = at[m.index]!, to = at[m.index + m[0].length - 1]! + 1, last = out.at(-1);
    // "سی‌سی" is a unit, not thirty.
    if (m[0] === "سی" && last?.w === "سی") { last.w = "cc"; last.to = to; } else out.push({ w: m[0], from, to });
  }
  return out;
}
export type Said = { n: number; next: string; from: number; to: number; nextTo: number };
/** Every number in a text, in digits or in words, with the word that follows it and the place it stands. */
export function numbersSaid(text: string): Said[] {
  const words = wordsIn(text), out: Said[] = [], w = (i: number) => words[i]?.w ?? "";
  for (let i = 0; i < words.length; i++) {
    const from = words[i]!.from, put = (n: number) => out.push({ n, next: w(i + 1), from, to: words[i]!.to, nextTo: (words[i + 1] ?? words[i]!).to });
    if (/^\d/.test(w(i))) { put(Number(w(i).replace(/[٫/]/, "."))); continue; }
    let n = worth(w(i));
    if (n === undefined) { if (w(i) === "نیم") put(0.5); continue; }
    let last = n;
    // "بیست و چهار": each part after "و" is smaller than the one before it.
    while (w(i + 1) === "و" && worth(w(i + 2)) !== undefined && worth(w(i + 2))! < last && last >= 20) { last = worth(w(i + 2))!; n += last; i += 2; }
    if (w(i + 1) === "و" && w(i + 2) === "نیم") { n += 0.5; i += 2; }
    put(n);
  }
  return out;
}
export const saidNumber = (text: string, n: number) => numbersSaid(text).some((x) => Math.abs(x.n - n) < 1e-6);
const DAYS: [RegExp, number][] = [[/^روز/, 1], [/^هفته/, 7], [/^ماه/, 30], [/^سال/, 365]];
const spans = (x: Said, days: number) => DAYS.some(([r, k]) => r.test(x.next) && Math.abs(x.n * k - days) <= (k >= 30 ? Math.ceil(x.n * 0.5) : 0));
/** Whether a span of days was really said, as days, weeks or months. */
export const saidDays = (text: string, days: number) => numbersSaid(text).some((x) => spans(x, days));

export type Trace = { key: string; from: number; to: number };
/** Where in her words each filled value came from, so she can see it at a glance. Only for the eye: nothing depends on it. */
export function traces(said: string, f: { name: string | null; areas: { area: string; amount: number | null }[]; review: number | null; repeat: number | null }): Trace[] {
  const words = wordsIn(said), nums = numbersSaid(said), out: Trace[] = [];
  const add = (key: string, from: number, end: number) => {
    // To the end of the word: "هفته‌ی" and not "هفته".
    let to = end;
    while (to < said.length && /[\p{L}\p{M}\u200c]/u.test(said[to]!)) to++;
    if (!out.some((x) => from < x.to && to > x.from)) out.push({ key, from, to });
  };
  /** The places where the first words of a name stand, the longest run first. */
  const find = (name: string) => { const own = wordsIn(name).map((x) => x.w); return words.flatMap((x, i) => { let k = 0; while (k < own.length && words[i + k]?.w === own[k]) k++; return k ? [{ from: x.from, to: words[i + k - 1]!.to, k, all: k === own.length }] : []; }).sort((a, b) => b.k - a.k); };
  for (const a of f.areas) {
    const at = find(a.area).filter((x) => x.all), near = at.flatMap((p) => nums.filter((n) => n.n === a.amount).map((n) => ({ p, n, gap: n.from >= p.to ? n.from - p.to : p.from - n.to + 6 }))).sort((x, y) => x.gap - y.gap)[0];
    if (near && near.gap <= 14) add(`a:${a.area}`, Math.min(near.p.from, near.n.from), Math.max(near.p.to, near.n.to, /^(واحد|cc)$/.test(near.n.next) ? near.n.nextTo : 0));
    else if (at[0]) add(`a:${a.area}`, at[0].from, at[0].to);
  }
  for (const [key, days] of [["review", f.review], ["repeat", f.repeat]] as const) { const x = days === null ? undefined : nums.find((n) => spans(n, days)); if (x) add(key, x.from, x.nextTo); }
  const item = f.name ? find(f.name)[0] : undefined;
  if (item) add("item", item.from, item.to);
  return out.sort((a, b) => a.from - b.from);
}
