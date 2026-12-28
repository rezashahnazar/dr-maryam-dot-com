/**
 * One card, in millimetres, as flat shapes. The screen draws them as SVG and the printer gets the same ones as a PDF, so
 * what is approved is what is printed. Nothing on a card says whose it is or that it belongs to a patient.
 * The face is her logo, whole and untouched, and her name: one foil on one solid ground.
 */
import { art } from "@/content/cardart";
import { designs, type DesignId } from "@/content/club";

export const CARD = { w: 85.6, h: 53.98, bleed: 3, round: 3.18 } as const;
/** `m` is an SVG matrix. `even` fills like the emblem was drawn. `foil` goes on the foil plate at the printer's. */
export type Shape = { d: string; m: readonly [number, number, number, number, number, number]; fill: string; even?: true; foil?: true };
/** `tile` is the light ground a phone needs behind the code on a dark card. */
const tones: Record<DesignId, { base: string; ink: string; tile: string; code: string }> = {
  wine: { base: "#651d32", ink: "#dfbe9b", tile: "#f3e3d8", code: "#3c0f1d" },
  paper: { base: "#f4efe9", ink: "#651d32", tile: "", code: "#651d32" },
  night: { base: "#1c1618", ink: "#d8b48e", tile: "#ecd9c6", code: "#1c1618" },
};
const known = (d: string): DesignId => designs.find((x) => x.id === d)?.id ?? "wine";
const { w: W, h: H, bleed: B } = CARD;
type Line = { readonly d: string; readonly w: number };

const n3 = (n: number) => Number(n.toFixed(3));
function box(x: number, y: number, w: number, h: number, fill: string, r = 0): Shape {
  const c = r * 0.5523, a = [x, x + r, x + w - r, x + w].map(n3), b = [y, y + r, y + h - r, y + h].map(n3), k = (n: number) => n3(n);
  const d = r
    ? `M${a[1]} ${b[0]}L${a[2]} ${b[0]}C${k(x + w - r + c)} ${b[0]} ${a[3]} ${k(y + r - c)} ${a[3]} ${b[1]}L${a[3]} ${b[2]}C${a[3]} ${k(y + h - r + c)} ${k(x + w - r + c)} ${b[3]} ${a[2]} ${b[3]}L${a[1]} ${b[3]}C${k(x + r - c)} ${b[3]} ${a[0]} ${k(y + h - r + c)} ${a[0]} ${b[2]}L${a[0]} ${b[1]}C${a[0]} ${k(y + r - c)} ${k(x + r - c)} ${b[0]} ${a[1]} ${b[0]}Z`
    : `M${a[0]} ${b[0]}L${a[3]} ${b[0]}L${a[3]} ${b[3]}L${a[0]} ${b[3]}Z`;
  return { d, m: [1, 0, 0, 1, 0, 0], fill };
}
/** Both faces hang on one line down the middle and share one skeleton: something 27 mm tall, and one line of type under it. */
const MID = W / 2, TOP = 8.4, TALL = 27, LINE = H - 8.6;
const middle = (g: Line, y: number, k: number, fill: string): Shape => ({ d: g.d, m: [k, 0, 0, k, n3(MID - (g.w * k) / 2), y], fill });
/** Four and four, a little apart, set as one line in the middle. */
function figures(number: string, y: number, k: number, fill: string): Shape[] {
  const track = 0.22, apart = 1.9, ds = [...number].map((c) => art.digits[Number(c)]!);
  let x = MID - (ds.reduce((w, d) => w + d.w * k, 0) + track * (ds.length - 2) + apart) / 2;
  return ds.map((d, i) => { const s: Shape = { d: d.d, m: [k, 0, 0, k, n3(x), y], fill }; x += d.w * k + (i === 3 ? apart : track); return s; });
}
const ground = (fill: string) => box(-B, -B, W + 2 * B, H + 2 * B, fill);

export function front(design: string, gift = false): Shape[] {
  const t = tones[known(design)], k = TALL / art.mark.h;
  // The moon opens to the right, so the drawing stands a third of a millimetre left of the middle to look centred.
  const face: Shape[] = [{ d: art.mark.d, m: [k, 0, 0, k, n3(MID - (art.mark.w * k) / 2 - 0.35), TOP], fill: t.ink, even: true }, middle(gift ? art.gift : art.name, LINE, 0.0032, t.ink)];
  return [ground(t.base), ...face.map((s) => ({ ...s, foil: true as const }))];
}
/** The foil plate on its own, in black, for a printer who makes the plate from a separate page. */
export const foil = (design: string, gift = false): Shape[] => front(design, gift).filter((s) => s.foil).map(({ d, m, even }) => ({ d, m, fill: "#000000", ...(even && { even }) }));

export function back(design: string, number: string, qr: readonly (readonly boolean[])[], gift = false): Shape[] {
  const t = tones[known(design)], n = qr.length, side = t.tile ? 23.4 : 20, quiet = t.tile ? 2.1 : 0, u = (side - 2 * quiet) / n, x0 = MID - side / 2 + quiet, y0 = TOP + (TALL - side) / 2 + quiet;
  const out = [ground(t.base)];
  if (t.tile) out.push(box(MID - side / 2, TOP + (TALL - side) / 2, side, side, t.tile, 1.2));
  // Neighbouring squares are joined, so no hairline shows between them.
  let d = "";
  qr.forEach((row, r) => { for (let c = 0; c < n; c++) if (row[c]) { let e = c; while (row[e + 1]) e++; d += `M${(x0 + c * u).toFixed(3)} ${(y0 + r * u).toFixed(3)}L${(x0 + (e + 1) * u).toFixed(3)} ${(y0 + r * u).toFixed(3)}L${(x0 + (e + 1) * u).toFixed(3)} ${(y0 + (r + 1) * u + 0.01).toFixed(3)}L${(x0 + c * u).toFixed(3)} ${(y0 + (r + 1) * u + 0.01).toFixed(3)}Z`; c = e; } });
  out.push({ d, m: [1, 0, 0, 1, 0, 0], fill: t.code }, ...figures(number, LINE, 0.0040, t.ink));
  return out;
}
