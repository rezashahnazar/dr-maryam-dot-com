/** Sets Persian, with digits and Latin words inside it, as flat outlines for a print file. Letters join, numbers run their own way, and no font travels with the page. */
import { letters } from "@/content/letters";
import type { Shape } from "./cardface";

const BOTH = new Set("بپتثجچحخسشصضطظعغفقکگلمنهیئ"), RIGHT = new Set("اآأدذرزژوؤة"), ALEF = new Set("اآأ");
const joins = (c: string | undefined) => c !== undefined && (BOTH.has(c) || RIGHT.has(c)), MIRROR: Record<string, string> = { "(": ")", ")": "(", "«": "»", "»": "«" };
const tidy = (t: string) => t.normalize("NFC").replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/ۀ/g, "ه").replace(/إ/g, "ا").replace(/[\u064b-\u065f\u0670]/g, "").replace(/[٠-٩]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"["٠١٢٣٤٥٦٧٨٩".indexOf(d)]!).replace(/[\u00a0\t\n\r ]+/g, " ").replace(/…/g, "...");
/** Pieces that read from the left inside a line that reads from the right. A figure space holds the parts of a phone number together. */
const LEFT = /(?:(?<=^| )-)?[0-9۰-۹A-Za-z](?:[0-9۰-۹A-Za-z٬٫,.:/@_&+\u2007-]*[0-9۰-۹A-Za-z٪%])?/g;
export const together = (s: string) => s.replace(/ /g, "\u2007");

/** The shapes of a line in the order they stand on the paper, from the right. */
function lay(text: string): string[] {
  const t = tidy(text), out: string[] = [];
  const persian = (s: string) => {
    const cs = [...s];
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i]!, before = i > 0 && BOTH.has(cs[i - 1]!) && joins(c);
      if (c === "ل" && ALEF.has(cs[i + 1] ?? "")) { out.push(`ل${cs[++i]}${before ? 1 : 0}`); continue; }
      if (!joins(c) && c !== "ء") { out.push(MIRROR[c] ?? c); continue; }
      const after = BOTH.has(c) && joins(cs[i + 1]);
      const k = `${c}${before ? (after ? 2 : 1) : after ? 3 : 0}`;
      out.push(letters[k] ? k : `${c}0`);
    }
  };
  let at = 0;
  for (const m of t.matchAll(LEFT)) { persian(t.slice(at, m.index)); out.push(...[...m[0]].map((c) => (c === "\u2007" ? " " : c)).reverse()); at = m.index + m[0].length; }
  persian(t.slice(at));
  return out.filter((k) => letters[k]);
}
const wide = (ks: readonly string[]) => ks.reduce((n, k) => n + letters[k]![0], 0);
/** How wide a line is, in the unit of `size`. */
export const widthOf = (text: string, size: number) => (wide(lay(text)) * size) / 1000;
export type Place = { x: number; y: number; size: number; fill: string; /** `x` is where the line begins (right), ends (left), or its middle. */ align?: "start" | "end" | "middle"; /** No wider than this: first a little smaller, then cut. */ max?: number };
/** One line of text. `y` is the line the letters stand on. */
export function words(text: string, p: Place): Shape[] {
  let ks = lay(text), size = p.size;
  if (p.max) {
    size = Math.max(p.size * 0.78, Math.min(p.size, (p.max * 1000) / Math.max(1, wide(ks))));
    if ((wide(ks) * size) / 1000 > p.max + 0.01) { while (ks.length && ((wide(ks) + wide([".", ".", "."])) * size) / 1000 > p.max) ks = ks.slice(0, -1); ks = [...ks, ".", ".", "."]; }
  }
  const k = size / 1000, all = wide(ks) * k, out: Shape[] = [];
  let x = p.align === "end" ? p.x + all : p.align === "middle" ? p.x + all / 2 : p.x;
  for (const g of ks) { const [w, d] = letters[g]!; x -= w * k; if (d) out.push({ d, m: [k, 0, 0, -k, x, p.y], fill: p.fill }); }
  return out;
}
export const boxOf = (x: number, y: number, w: number, h: number, fill: string, r = 0): Shape => {
  const c = r * 0.4477, n = (v: number) => Number(v.toFixed(3));
  return { m: [1, 0, 0, 1, 0, 0], fill, d: r ? `M${n(x + r)} ${n(y)}L${n(x + w - r)} ${n(y)}C${n(x + w - c)} ${n(y)} ${n(x + w)} ${n(y + c)} ${n(x + w)} ${n(y + r)}L${n(x + w)} ${n(y + h - r)}C${n(x + w)} ${n(y + h - c)} ${n(x + w - c)} ${n(y + h)} ${n(x + w - r)} ${n(y + h)}L${n(x + r)} ${n(y + h)}C${n(x + c)} ${n(y + h)} ${n(x)} ${n(y + h - c)} ${n(x)} ${n(y + h - r)}L${n(x)} ${n(y + r)}C${n(x)} ${n(y + c)} ${n(x + c)} ${n(y)} ${n(x + r)} ${n(y)}Z` : `M${n(x)} ${n(y)}L${n(x + w)} ${n(y)}L${n(x + w)} ${n(y + h)}L${n(x)} ${n(y + h)}Z` };
};
