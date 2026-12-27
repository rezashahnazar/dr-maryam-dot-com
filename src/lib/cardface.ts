/**
 * One card, in millimetres, as flat shapes. The screen draws them as SVG and the printer gets the same ones as a PDF, so
 * what is approved is what is printed. Nothing on a card says whose it is or that it belongs to a patient.
 */
import { art } from "@/content/cardart";
import { designs, type DesignId } from "@/content/club";

export const CARD = { w: 85.6, h: 53.98, bleed: 3, round: 3.18 } as const;
/** `m` is an SVG matrix. `even` fills like the emblem was drawn. */
export type Shape = { d: string; m: readonly [number, number, number, number, number, number]; fill: string; even?: true };
const rect = (x: number, y: number, w: number, h: number, fill: string): Shape => ({ d: `M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`, m: [1, 0, 0, 1, 0, 0], fill });
/** Tones for each face: the emblem is one step away from the ground, so it is felt before it is seen. */
const tones: Record<DesignId, { base: string; ghost: string; ink: string; tile: string; code: string }> = {
  wine: { base: "#651d32", ghost: "#742a40", ink: "#f3e3d8", tile: "#f3e3d8", code: "#3c0f1d" },
  paper: { base: "#f4efe9", ghost: "#e9e0d6", ink: "#651d32", tile: "", code: "#651d32" },
  night: { base: "#1c1618", ghost: "#2b2225", ink: "#d9b99b", tile: "#ecd9c6", code: "#1c1618" },
};
const known = (d: string): DesignId => designs.find((x) => x.id === d)?.id ?? "wine";
const { w: W, h: H, bleed: B } = CARD, EDGE = 7;
const fit = (d: string, x: number, y: number, k: number, fill: string, even?: true): Shape => ({ d, m: [k, 0, 0, k, x, y], fill, ...(even && { even }) });
/** The big emblem, running off the left and the foot of the card. */
const emblem = (fill: string) => fit(art.mark, -14, -5.5, 0.0925, fill, true);

export function front(design: string, gift = false): Shape[] {
  const t = tones[known(design)], name = 30 / 530;
  return [rect(-B, -B, W + 2 * B, H + 2 * B, t.base), emblem(t.ghost), fit(art.name, W - EDGE - 534.8 * name, H - EDGE - 18.6 * name, name, t.ink), ...(gift ? [fit(art.gift.d, W - EDGE - art.gift.w * 0.0034, EDGE + 2.4, 0.0034, t.ink)] : [])];
}
/** The same emblem alone, for the glossy layer that goes over a matte card. */
export const gloss = (): Shape[] => [emblem("#000000")];

export function back(design: string, number: string, qr: readonly (readonly boolean[])[], gift = false): Shape[] {
  const t = tones[known(design)], n = qr.length, tile = 27, quiet = t.tile ? 2.4 : 0, side = tile - 2 * quiet, u = side / n, x0 = EDGE + quiet, y0 = H - EDGE - tile + quiet;
  const out = [rect(-B, -B, W + 2 * B, H + 2 * B, t.base)];
  if (t.tile) out.push(rect(EDGE, H - EDGE - tile, tile, tile, t.tile));
  // Neighbouring squares are joined, so no hairline shows between them.
  let d = "";
  qr.forEach((row, r) => { for (let c = 0; c < n; c++) if (row[c]) { let e = c; while (row[e + 1]) e++; d += `M${(x0 + c * u).toFixed(3)} ${(y0 + r * u).toFixed(3)}L${(x0 + (e + 1) * u).toFixed(3)} ${(y0 + r * u).toFixed(3)}L${(x0 + (e + 1) * u).toFixed(3)} ${(y0 + (r + 1) * u + 0.01).toFixed(3)}L${(x0 + c * u).toFixed(3)} ${(y0 + (r + 1) * u + 0.01).toFixed(3)}Z`; c = e; } });
  out.push({ d, m: [1, 0, 0, 1, 0, 0], fill: t.code });
  const k = 0.0062, gap = 260, wide = [...number].reduce((x, c) => x + art.digits[Number(c)]!.w, gap) * k;
  let x = W - EDGE - wide;
  [...number].forEach((c, i) => { if (i === 4) x += gap * k; const g = art.digits[Number(c)]!; out.push(fit(g.d, x, H - EDGE - 5.4, k, t.ink)); x += g.w * k; });
  out.push(fit(art.site.d, W - EDGE - art.site.w * 0.0029, H - EDGE - 0.4, 0.0029, t.ink));
  if (gift) out.push(fit(art.gift.d, W - EDGE - art.gift.w * 0.0034, EDGE + 2.4, 0.0034, t.ink));
  return out;
}
