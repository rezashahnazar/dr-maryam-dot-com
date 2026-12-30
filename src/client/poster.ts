/**
 * Pictures for a story and a post, drawn on the device in her own typeface and colours: her sign on burgundy, the words
 * on sand. Nothing is sent anywhere to make them. Whoever calls gives only words that are public, or that the person
 * themselves chose to pass on.
 */
import mark from "@/assets/brand/mark.svg";

export type Size = "story" | "post";
export type Poster = { over?: string; title: string; text?: string; /** All of it on burgundy, for something that is given. */ gift?: boolean };
export const SIZES = { story: { w: 1080, h: 1920 }, post: { w: 1080, h: 1350 } } as const;
const WINE = "#651d32", SAND = "#f3efea", INK = "#21161a", SOFT = "#695e61", CREAM = "#fcf8f1", GOLD = "#dfbe9b", NAME = "دکتر مریم حاجی‌بابایی", WHO = "متخصص پوست و مو، کرج و تهران", SITE = "dr-maryam.com";

const signs = new Map<string, Promise<HTMLImageElement>>();
/** Her sign in another colour. Drawn from the same file as everywhere else. */
const sign = (color: string) => {
  const had = signs.get(color);
  if (had) return had;
  const made = fetch(mark.src).then((r) => r.text()).then(async (svg) => { const im = new Image(), url = URL.createObjectURL(new Blob([svg.replaceAll(WINE, color)], { type: "image/svg+xml" })); im.src = url; await im.decode(); return im; });
  signs.set(color, made); made.catch(() => signs.delete(color));
  return made;
};
/** Lines no wider than the room, cut between words. A single word that is too long stays whole. */
function lines(c: CanvasRenderingContext2D, text: string, room: number): string[] {
  const out: string[] = [];
  for (const part of text.split("\n")) {
    let line = "";
    for (const w of part.split(/\s+/).filter(Boolean)) { const next = line ? `${line} ${w}` : w; if (line && c.measureText(next).width > room) { out.push(line); line = w; } else line = next; }
    if (line) out.push(line);
  }
  // One short word alone on the last line looks like a mistake, so the line above lends it one.
  const last = out.at(-1), before = out.at(-2);
  if (last && before && !last.includes(" ") && before.split(" ").length > 2) { const i = before.lastIndexOf(" "); out.splice(-2, 2, before.slice(0, i), `${before.slice(i + 1)} ${last}`); }
  return out;
}
export async function draw(p: Poster, size: Size): Promise<HTMLCanvasElement> {
  const { w, h } = SIZES[size], canvas = Object.assign(document.createElement("canvas"), { width: w, height: h }), c = canvas.getContext("2d")!, family = getComputedStyle(document.body).fontFamily, story = size === "story", side = 84, right = w - side, room = w - side * 2;
  await Promise.all([600, 400, 500].map((n) => document.fonts.load(`${n} 60px ${family}`, "نمونه").catch(() => [])));
  const font = (weight: number, px: number) => { c.font = `${weight} ${px}px ${family}`; };
  c.direction = "rtl"; c.textAlign = "right"; c.textBaseline = "alphabetic";
  const field = p.gift ? WINE : SAND, on = p.gift ? CREAM : INK, soft = p.gift ? GOLD : SOFT;
  c.fillStyle = field; c.fillRect(0, 0, w, h);
  const im = await sign(CREAM).catch(() => null);
  // A story keeps its first 250 and last 300 points free: the app puts its own things there.
  const band = story ? 590 : 380, seal = story ? 300 : 240;
  c.fillStyle = WINE; c.fillRect(0, 0, w, band);
  if (im) { const k = seal / im.height; c.drawImage(im, (w - im.width * k) / 2, story ? 236 : (band - seal) / 2, im.width * k, seal); }
  let y = band + (p.gift ? (story ? 120 : 60) : story ? 130 : 104);
  const foot = story ? h - 330 : h - 78, floor = foot - (story ? 150 : 140);
  if (p.over) { font(500, 38); c.fillStyle = p.gift ? GOLD : WINE; c.fillText(p.over, right, y); y += story ? 34 : 22; }
  // The title takes the size at which it fits in four lines, and the text what is left.
  let px = story ? 92 : 76, title: string[] = [];
  for (; px >= 48; px -= 4) { font(600, px); title = lines(c, p.title, room); if (title.length <= 4 && y + title.length * px * 1.5 < floor) break; }
  c.fillStyle = on;
  for (const l of title.slice(0, 6)) { y += px * 1.5; c.fillText(l, right, y); }
  if (p.text) {
    const small = story ? 46 : 40, step = small * 1.72; font(400, small); c.fillStyle = p.gift ? CREAM : INK; y += story ? 44 : 30;
    const all = lines(c, p.text, room), fit = Math.max(0, Math.floor((floor - y) / step));
    let shown = all.slice(0, fit);
    if (all.length > fit && shown.length) {
      // It ends where a sentence ends, if one does. Only otherwise is it cut between two words.
      const text = shown.join(" "), end = Math.max(text.lastIndexOf(". "), text.lastIndexOf("؟ "), text.lastIndexOf(".") === text.length - 1 ? text.length - 1 : -1);
      if (end > text.length * 0.35) shown = lines(c, text.slice(0, end + 1), room); else shown[shown.length - 1] = `${shown.at(-1)!.replace(/\s+\S+$/, "").replace(/[\s،؛:.…]+$/, "")}…`;
    }
    for (const l of shown) { y += step; c.fillText(l, right, y); }
  }
  font(600, 34); c.fillStyle = p.gift ? CREAM : WINE; c.fillText(NAME, right, foot - 48);
  font(400, 30); c.fillStyle = soft; c.fillText(WHO, right, foot);
  c.textAlign = "left"; c.direction = "ltr"; font(500, 34); c.fillStyle = p.gift ? GOLD : WINE; c.fillText(SITE, side, foot);
  return canvas;
}
/** A JPEG, light enough to send from a phone on a slow line. */
export async function jpeg(p: Poster, size: Size): Promise<Blob> {
  const canvas = await draw(p, size), at = (q: number) => new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("no picture"))), "image/jpeg", q));
  const first = await at(0.9);
  return first.size > 450_000 ? at(0.78) : first;
}
export const dataUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error("no picture")); r.readAsDataURL(b); });
