/**
 * One card, in millimetres, as flat shapes. The screen draws them as SVG and the printer gets the same ones as a PDF, so
 * what is approved is what is printed. Nothing on a card says whose it is or that it belongs to a patient.
 * The face is her logo, whole and untouched, and her name: one foil on one solid ground.
 */
import { art } from "@/content/cardart";
import { designs, type DesignId } from "@/content/club";
import { officeIds, offices } from "@/content/practice";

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
const { w: W, h: H, bleed: B } = CARD, EDGE = 7, RIGHT = W - EDGE, FOOT = H - EDGE;
type Line = { readonly d: string; readonly w: number };

const n3 = (n: number) => Number(n.toFixed(3));
function box(x: number, y: number, w: number, h: number, fill: string, r = 0): Shape {
  const c = r * 0.5523, a = [x, x + r, x + w - r, x + w].map(n3), b = [y, y + r, y + h - r, y + h].map(n3), k = (n: number) => n3(n);
  const d = r
    ? `M${a[1]} ${b[0]}L${a[2]} ${b[0]}C${k(x + w - r + c)} ${b[0]} ${a[3]} ${k(y + r - c)} ${a[3]} ${b[1]}L${a[3]} ${b[2]}C${a[3]} ${k(y + h - r + c)} ${k(x + w - r + c)} ${b[3]} ${a[2]} ${b[3]}L${a[1]} ${b[3]}C${k(x + r - c)} ${b[3]} ${a[0]} ${k(y + h - r + c)} ${a[0]} ${b[2]}L${a[0]} ${b[1]}C${a[0]} ${k(y + r - c)} ${k(x + r - c)} ${b[0]} ${a[1]} ${b[0]}Z`
    : `M${a[0]} ${b[0]}L${a[3]} ${b[0]}L${a[3]} ${b[3]}L${a[0]} ${b[3]}Z`;
  return { d, m: [1, 0, 0, 1, 0, 0], fill };
}
/** A line of type that ends at `x`, with its foot on `y`. */
const right = (g: Line, x: number, y: number, k: number, fill: string): Shape => ({ d: g.d, m: [k, 0, 0, k, x - g.w * k, y], fill });
/** Figures that end at `x`: each group stands a little apart. */
function figures(groups: readonly string[], set: readonly Line[], x: number, y: number, k: number, fill: string, track: number, apart: number): Shape[] {
  const out: Shape[] = [];
  let at = x;
  [...groups].reverse().forEach((g, i) => {
    if (i) at -= apart;
    [...g].reverse().forEach((c, j) => { if (j) at -= track; const s = set[Number(c)]!; at -= s.w * k; out.push({ d: s.d, m: [k, 0, 0, k, at, y], fill }); });
  });
  return out;
}
const ground = (fill: string) => box(-B, -B, W + 2 * B, H + 2 * B, fill);

export function front(design: string, gift = false): Shape[] {
  const t = tones[known(design)], k = (FOOT - EDGE) / art.mark.h;
  const face: Shape[] = [
    { d: art.mark.d, m: [k, 0, 0, k, EDGE, EDGE], fill: t.ink, even: true },
    right(art.name, RIGHT, FOOT - 3.4, 0.0031, t.ink),
    right(art.latin, RIGHT, FOOT, 0.00182, t.ink),
    ...(gift ? [right(art.gift, RIGHT, EDGE + 2.6, 0.0031, t.ink)] : []),
  ];
  return [ground(t.base), ...face.map((s) => ({ ...s, foil: true as const }))];
}
/** The foil plate on its own, in black, for a printer who makes the plate from a separate page. */
export const foil = (design: string, gift = false): Shape[] => front(design, gift).filter((s) => s.foil).map(({ d, m, even }) => ({ d, m, fill: "#000000", ...(even && { even }) }));

export function back(design: string, number: string, qr: readonly (readonly boolean[])[], gift = false): Shape[] {
  const t = tones[known(design)], n = qr.length, side = t.tile ? 21.5 : 18.6, quiet = t.tile ? 2 : 0, u = (side - 2 * quiet) / n, x0 = EDGE + quiet, y0 = FOOT - side + quiet;
  const out = [ground(t.base)];
  if (t.tile) out.push(box(EDGE, FOOT - side, side, side, t.tile, 1.1));
  // Neighbouring squares are joined, so no hairline shows between them.
  let d = "";
  qr.forEach((row, r) => { for (let c = 0; c < n; c++) if (row[c]) { let e = c; while (row[e + 1]) e++; d += `M${(x0 + c * u).toFixed(3)} ${(y0 + r * u).toFixed(3)}L${(x0 + (e + 1) * u).toFixed(3)} ${(y0 + r * u).toFixed(3)}L${(x0 + (e + 1) * u).toFixed(3)} ${(y0 + (r + 1) * u + 0.01).toFixed(3)}L${(x0 + c * u).toFixed(3)} ${(y0 + (r + 1) * u + 0.01).toFixed(3)}Z`; c = e; } });
  out.push({ d, m: [1, 0, 0, 1, 0, 0], fill: t.code });
  // Both offices, so the card is also where their numbers are kept.
  officeIds.forEach((o, i) => { const y = EDGE + 2 + i * 4.1, tel = offices[o].tel.replace("+98", "0"); out.push(right(art[o], RIGHT, y, 0.0024, t.ink), ...figures([tel.slice(0, 4), tel.slice(4, 7), tel.slice(7)], art.digits, RIGHT - 7.8, y, 0.0024, t.ink, 0.06, 0.8)); });
  out.push(...figures([number.slice(0, 4), number.slice(4)], art.figures, RIGHT, FOOT - 5.7, 0.0052, t.ink, 0.26, 2.3), right(art.site, RIGHT, FOOT, 0.00225, t.ink));
  if (gift) out.push(right(art.gift, EDGE + art.gift.w * 0.0031, EDGE + 2.6, 0.0031, t.ink));
  return out;
}
