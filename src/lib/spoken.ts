/** Numbers as people say them, so what a model heard can be checked against what was said. */
import { latinDigits } from "./days";
import { flat } from "./warning";

const units: Record<string, number> = { یک: 1, یه: 1, دو: 2, سه: 3, چهار: 4, چار: 4, پنج: 5, شش: 6, شیش: 6, هفت: 7, هشت: 8, نه: 9, ده: 10, یازده: 11, دوازده: 12, سیزده: 13, چهارده: 14, پانزده: 15, پونزده: 15, شانزده: 16, شونزده: 16, هفده: 17, هجده: 18, هیجده: 18, نوزده: 19 };
const tens: Record<string, number> = { بیست: 20, سی: 30, چهل: 40, پنجاه: 50, شصت: 60, هفتاد: 70, هشتاد: 80, نود: 90 };
const hundreds: Record<string, number> = { صد: 100, دویست: 200, سیصد: 300, چهارصد: 400, پانصد: 500, پونصد: 500, ششصد: 600, هفتصد: 700, هشتصد: 800, نهصد: 900 };
const worth = (w: string) => units[w] ?? tens[w] ?? hundreds[w];
/** Every number in a text, in digits or in words, with the word that follows it. */
export function numbersSaid(text: string): { n: number; next: string }[] {
  const out: { n: number; next: string }[] = [];
  // "سی‌سی" is a unit, not thirty. Decimals are read before punctuation is dropped.
  const words = flat(latinDigits(text).replace(/سی[\s\u200c]?سی/g, "cc").replace(/(\d)[.٫/](?=\d)/g, "$1dot")).split(" ");
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    if (/^\d+(dot\d+)?$/.test(w)) { out.push({ n: Number(w.replace("dot", ".")), next: words[i + 1] ?? "" }); continue; }
    let n = worth(w);
    if (n === undefined) { if (w === "نیم") out.push({ n: 0.5, next: words[i + 1] ?? "" }); continue; }
    let last = n;
    // "بیست و چهار": each part after "و" is smaller than the one before it.
    while (words[i + 1] === "و" && worth(words[i + 2] ?? "") !== undefined && worth(words[i + 2]!)! < last && last >= 20) { last = worth(words[i + 2]!)!; n += last; i += 2; }
    if (words[i + 1] === "و" && words[i + 2] === "نیم") { n += 0.5; i += 2; }
    out.push({ n, next: words[i + 1] ?? "" });
  }
  return out;
}
export const saidNumber = (text: string, n: number) => numbersSaid(text).some((x) => Math.abs(x.n - n) < 1e-6);
const DAYS: [RegExp, number][] = [[/^روز/, 1], [/^هفته/, 7], [/^ماه/, 30], [/^سال/, 365]];
/** Whether a span of days was really said, as days, weeks or months. */
export const saidDays = (text: string, days: number) => numbersSaid(text).some((x) => DAYS.some(([r, k]) => r.test(x.next) && Math.abs(x.n * k - days) <= (k >= 30 ? Math.ceil(x.n * 0.5) : 0)));
