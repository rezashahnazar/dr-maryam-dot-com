/**
 * What the code on a medicine box says: its number, lot, expiry and serial. Read on the phone, checked by a person.
 * Iranian boxes also carry a twenty-digit authenticity code as a plain barcode beside it.
 */
export type Box = { gtin?: string; lot?: string; /** YYYY-MM */ expires?: string; code?: string };
const FIXED: Record<string, number> = { "00": 18, "01": 14, "02": 14, "11": 6, "12": 6, "13": 6, "15": 6, "16": 6, "17": 6, "20": 2 };
const gtin14 = (s: string) => s.padStart(14, "0");
/** The last digit of a product number is worked out from the others, so a misread one is noticed. */
export function goodGtin(s: string) {
  if (!/^\d{8}$|^\d{12,14}$/.test(s)) return false;
  const d = [...gtin14(s)].map(Number), sum = d.slice(0, 13).reduce((n, x, i) => n + x * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === d[13];
}
export function readBox(raw: string): Box | null {
  const s = raw.replace(/^\](?:d2|C1|Q3|e0)/, "").replace(/[\u001d\u00e8~]/g, "\u001d").trim();
  if (/^\d{20}$/.test(s) && !s.startsWith("01")) return { code: s };
  if (goodGtin(s)) return { gtin: gtin14(s) };
  const out: Box = {}, bare = s.replace(/^\u001d/, "");
  // Some printers write the brackets into the code itself.
  let rest = /^\(\d{2,4}\)/.test(bare) ? bare.replace(/\((\d{2,4})\)/g, (_, ai: string, at: number) => `${at ? "\u001d" : ""}${ai}`) : bare;
  while (rest) {
    if (rest[0] === "\u001d") { rest = rest.slice(1); continue; }
    const ai = rest.slice(0, 2), fixed = FIXED[ai];
    if (fixed) {
      const v = rest.slice(2, 2 + fixed);
      if (v.length < fixed || !/^\d+$/.test(v)) return null;
      if (ai === "01") { if (!goodGtin(v)) return null; out.gtin = v; }
      if (ai === "17") { const m = Number(v.slice(2, 4)); if (m < 1 || m > 12) return null; out.expires = `20${v.slice(0, 2)}-${v.slice(2, 4)}`; }
      rest = rest.slice(2 + fixed);
    } else if (ai === "10" || ai === "21") {
      const end = rest.indexOf("\u001d"), v = rest.slice(2, end < 0 ? undefined : end);
      if (!v || v.length > 20) return null;
      if (ai === "10") out.lot = v; else out.code = v;
      rest = end < 0 ? "" : rest.slice(end);
    } else return Object.keys(out).length ? out : null;
  }
  return Object.keys(out).length ? out : null;
}
