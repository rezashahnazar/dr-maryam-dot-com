/** Flat shapes to a print file: a small PDF with exact millimetres, CMYK ink, a named foil plate, and the trim and bleed a printer looks for. No fonts, no pictures. */
import { deflateSync } from "node:zlib";
import type { Shape } from "./cardface";

const PT = 72 / 25.4, f = (n: number) => String(Math.round(n * 1000) / 1000);
/** Ink for each color of the cards, mixed by hand so the burgundy does not print as red. */
const INK: Record<string, string> = {
  "#651d32": "0.34 0.93 0.55 0.48", "#f3e3d8": "0.03 0.10 0.13 0", "#3c0f1d": "0.45 0.92 0.60 0.70", "#dfbe9b": "0.11 0.25 0.41 0.01",
  "#f3efea": "0.03 0.04 0.07 0", "#1c1618": "0.65 0.65 0.60 0.80", "#d8b48e": "0.14 0.29 0.47 0.01", "#ecd9c6": "0.06 0.13 0.21 0", "#000000": "0 0 0 1",
  // The colours of a receipt.
  "#21161a": "0.60 0.70 0.60 0.82", "#695e61": "0.30 0.34 0.28 0.48", "#b3261e": "0.18 0.96 0.98 0.10", "#ffffff": "0 0 0 0", "#fffdfb": "0 0 0 0",
};
const ink = (fill: string) => INK[fill] ?? "0 0 0 1";
/**
 * Foil shapes are a color of their own, named Foil. A foil printer makes the plate from it and the ground runs on
 * underneath, so nothing white shows if the plate sits a hair off. Any other printer sees the plain ink given here.
 */
const plate = (shapes: readonly Shape[]) => { const c = shapes.find((s) => s.foil); return c ? `/ColorSpace<</Foil[/Separation/Foil/DeviceCMYK<</FunctionType 2/Domain[0 1]/C0[0 0 0 0]/C1[${ink(c.fill)}]/N 1>>]>>/ExtGState<</Over<</Type/ExtGState/OP true/op true/OPM 1>>>>` : ""; };
/** SVG path commands (absolute M L H V C Q Z) as PDF ones. */
export function path(d: string) {
  const t = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  let i = 0, cmd = "", x = 0, y = 0, out = "";
  const n = () => Number(t[i++]);
  while (i < t.length) {
    if (/[A-Za-z]/.test(t[i]!)) cmd = t[i++]!;
    if (cmd === "M") { x = n(); y = n(); out += `${f(x)} ${f(y)} m `; cmd = "L"; }
    else if (cmd === "L") { x = n(); y = n(); out += `${f(x)} ${f(y)} l `; }
    else if (cmd === "H") { x = n(); out += `${f(x)} ${f(y)} l `; }
    else if (cmd === "V") { y = n(); out += `${f(x)} ${f(y)} l `; }
    else if (cmd === "C") { const p = [n(), n(), n(), n(), n(), n()]; out += `${p.map(f).join(" ")} c `; x = p[4]!; y = p[5]!; }
    else if (cmd === "Q") { const a = n(), b = n(), c = n(), e = n(); out += `${f(x + (2 / 3) * (a - x))} ${f(y + (2 / 3) * (b - y))} ${f(c + (2 / 3) * (a - c))} ${f(e + (2 / 3) * (b - e))} ${f(c)} ${f(e)} c `; x = c; y = e; }
    else if (cmd === "Z" || cmd === "z") out += "h ";
    else throw new Error(`path command ${cmd}`);
  }
  return out;
}
export function printFile(pages: readonly (readonly Shape[])[], size: { w: number; h: number; bleed: number }, title: string) {
  const parts: Buffer[] = [Buffer.from("%PDF-1.6\n%\u00e2\u00e3\u00cf\u00d3\n", "latin1")], at: number[] = [];
  let length = parts[0]!.length;
  const put = (n: number, ...body: (string | Buffer)[]) => { at[n] = length; for (const b of [`${n} 0 obj\n`, ...body, "\nendobj\n"]) { const x = typeof b === "string" ? Buffer.from(b, "latin1") : b; parts.push(x); length += x.length; } };
  const W = (size.w + 2 * size.bleed) * PT, H = (size.h + 2 * size.bleed) * PT, b = size.bleed * PT, box = `[${f(b)} ${f(b)} ${f(W - b)} ${f(H - b)}]`, first = 4;
  put(1, `<</Type/Catalog/Pages 2 0 R>>`);
  put(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${first + i * 2} 0 R`).join(" ")}]>>`);
  put(3, `<</Title(${title.replace(/[^\x20-\x7e]|[()\\]/g, "")})>>`);
  pages.forEach((shapes, i) => {
    // The page is turned once so millimetres run from the trimmed top left corner.
    const ops = `q ${f(PT)} 0 0 ${f(-PT)} ${f(b)} ${f(H - b)} cm\n${shapes.map((s) => `q ${s.m.map(f6).join(" ")} cm ${s.foil ? "/Over gs /Foil cs 1 scn" : `${ink(s.fill)} k`} ${path(s.d)}${s.even ? "f*" : "f"} Q`).join("\n")}\nQ`, z = deflateSync(Buffer.from(ops, "latin1"));
    put(first + i * 2, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${f(W)} ${f(H)}]/BleedBox[0 0 ${f(W)} ${f(H)}]/TrimBox${box}/Resources<<${plate(shapes)}>>/Contents ${first + i * 2 + 1} 0 R>>`);
    put(first + i * 2 + 1, `<</Length ${z.length}/Filter/FlateDecode>>\nstream\n`, z, "\nendstream");
  });
  const n = first + pages.length * 2, xref = length;
  parts.push(Buffer.from(`xref\n0 ${n}\n0000000000 65535 f \n${Array.from({ length: n - 1 }, (_, i) => `${String(at[i + 1]).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size ${n}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${xref}\n%%EOF`, "latin1"));
  return Buffer.concat(parts);
}
const f6 = (n: number) => String(Math.round(n * 1e6) / 1e6);
