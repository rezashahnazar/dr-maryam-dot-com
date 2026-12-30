/**
 * Spreadsheets, in and out: XLSX and CSV. Written by hand because the part of the format used here is small, and a file from
 * a bank is a stranger's file: it is unpacked with a limit, its formulas are never run, and nothing in it is trusted.
 * What goes out can never become a formula: a text is written as a text, and one that starts like a formula is marked so.
 */
import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";
import { latinDigits } from "./days";
import { Refused } from "./refused";

/* ---- out ---- */
export type Cell = string | number | null;
/** `sums` are the columns, counted from zero, that get a total under them. */
export type Sheet = { name: string; head: string[]; rows: Cell[][]; sums?: number[]; note?: string };
const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const col = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : col(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));
/** What a spreadsheet would read as the start of a formula, also behind a space or a mark that is not seen. */
export const risky = (s: string) => /^[\s\u00a0\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]*[=+\-@|\t\r\n＝＋－＠]/.test(s);
const whole = (n: number) => { if (!Number.isSafeInteger(n)) throw new Error("An amount in a sheet must be a whole number"); return String(n); };

function zip(files: [name: string, body: string][]) {
  const parts: Buffer[] = [], central: Buffer[] = []; let at = 0;
  for (const [name, body] of files) {
    const raw = Buffer.from(body, "utf8"), z = deflateRawSync(raw), n = Buffer.from(name), sum = crc32(raw) >>> 0, head = Buffer.alloc(30), dir = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8); head.writeUInt16LE(0x21, 12); head.writeUInt32LE(sum, 14); head.writeUInt32LE(z.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(20, 4); dir.writeUInt16LE(20, 6); dir.writeUInt16LE(0x0800, 8); dir.writeUInt16LE(8, 10); dir.writeUInt16LE(0x21, 14); dir.writeUInt32LE(sum, 16); dir.writeUInt32LE(z.length, 20); dir.writeUInt32LE(raw.length, 24); dir.writeUInt16LE(n.length, 28); dir.writeUInt32LE(at, 42);
    parts.push(head, n, z); central.push(dir, n); at += 30 + n.length + z.length;
  }
  const dirs = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dirs.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dirs, end]);
}
/** One file with a page for each sheet, read from the right, its first row held in place. */
export function xlsx(sheets: readonly Sheet[]): Buffer {
  const names = new Set<string>(), title = (s: string) => { let n = s.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31) || "برگه"; for (let i = 2; names.has(n); i++) n = `${n.slice(0, 27)} ${i}`; names.add(n); return n; };
  const text = (s: string, ref: string, style: number) => `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xml(s.slice(0, 32_000))}</t></is></c>`;
  // Styles: 0 plain, 1 heading, 2 amount, 3 total, 4 a text that must stay a text whatever it starts with.
  const cell = (v: Cell, c: number, r: number) => (v === null || v === "" ? "" : typeof v === "number" ? `<c r="${col(c)}${r}" s="2"><v>${whole(v)}</v></c>` : text(v, `${col(c)}${r}`, risky(v) ? 4 : 0));
  const pages = sheets.map((s) => {
    const top = s.note ? 2 : 1, last = top + s.rows.length, widths = s.head.map((h, i) => Math.min(48, Math.max(10, h.length + 3, ...s.rows.slice(0, 200).map((r) => (typeof r[i] === "number" ? String(r[i]).length + 5 : String(r[i] ?? "").length + 2)))));
    const total = s.sums?.length && s.rows.length ? `<row r="${last + 1}">${text("جمع", `A${last + 1}`, 1)}${s.sums.filter((i) => i > 0).map((i) => `<c r="${col(i)}${last + 1}" s="3"><v>${whole(s.rows.reduce((n, r) => n + (typeof r[i] === "number" ? (r[i] as number) : 0), 0))}</v></c>`).join("")}</row>` : "";
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="${top}" topLeftCell="A${top + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${s.note ? `<row r="1">${text(s.note, "A1", 0)}</row>` : ""}<row r="${top}">${s.head.map((h, i) => text(h, `${col(i)}${top}`, 1)).join("")}</row>${s.rows.map((r, i) => `<row r="${top + 1 + i}">${r.map((v, c) => cell(v, c, top + 1 + i)).join("")}</row>`).join("")}${total}</sheetData></worksheet>`;
  });
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", head = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`;
  return zip([
    ["[Content_Types].xml", `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${pages.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${sheets.map((s, i) => `<sheet name="${xml(title(s.name))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${pages.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${pages.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `${head}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><name val="Tahoma"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" quotePrefix="1"/></cellXfs></styleSheet>`],
    ...pages.map((p, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, p]),
  ]);
}
/** One sheet as CSV. The mark at the start tells Excel that the letters are UTF-8. */
export function csv(s: Sheet): Buffer {
  const cell = (v: Cell) => { if (v === null) return ""; if (typeof v === "number") return whole(v); const t = risky(v) ? `'${v}` : v; return /[",\r\n;\t']/.test(t) ? `"${t.replace(/"/g, '""').replace(/\r\n?|\n/g, " ")}"` : t; };
  return Buffer.from(`\ufeff${[s.head, ...s.rows].map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`, "utf8");
}

/* ---- in ---- */
export type Grid = string[][];
export const FILE_MAX = 4_000_000, ROWS_MAX = 8_000;
const COLS_MAX = 60, OPEN_MAX = 60_000_000;
const bad = () => new Refused("این فایل خوانده نشد. آن را در اکسل باز کنید و با قالب XLSX یا CSV ذخیره کنید.");

/** Any of the files a bank gives out, as rows of text. */
export function readSheet(file: Buffer): Grid {
  if (!file.length) throw new Refused("فایل خالی است.");
  if (file.length > FILE_MAX) throw new Refused("فایل بزرگ‌تر از ۴ مگابایت است. آن را به چند ماه تقسیم کنید.");
  if (file.readUInt32BE(0) === 0xd0cf11e0) throw new Refused("این فایل با قالب قدیمی اکسل است. آن را باز کنید و یک بار با قالب XLSX ذخیره کنید.");
  const rows = file.length > 4 && file.readUInt32LE(0) === 0x04034b50 ? readXlsx(file) : readText(decode(file));
  // Rows that hold nothing, and columns that hold nothing anywhere, are only paper.
  const full = rows.map((r) => r.slice(0, COLS_MAX).map((c) => c.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\s+/g, " ").trim())).filter((r) => r.some(Boolean));
  if (!full.length) throw new Refused("در این فایل چیزی نوشته نشده است.");
  if (full.length > ROWS_MAX) throw new Refused(`این فایل بیشتر از ${ROWS_MAX.toLocaleString("fa-IR")} ردیف دارد. آن را به چند ماه تقسیم کنید.`);
  const width = Math.max(...full.map((r) => r.length)), used = Array.from({ length: width }, (_, i) => full.some((r) => r[i]));
  return full.map((r) => used.flatMap((u, i) => (u ? [r[i] ?? ""] : [])));
}
function decode(b: Buffer) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  // Without a mark, every other byte empty means two bytes for each letter.
  if (b.length > 8 && b[1] === 0 && b[3] === 0) return new TextDecoder("utf-16le").decode(b);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1256").decode(b); }
}
const entity = (s: string) => s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos|nbsp));/gi, (_, h: string, d: string, n: string) => { if (n) return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }[n.toLowerCase()]!; const c = h ? parseInt(h, 16) : Number(d); return c > 0 && c < 0x110000 && !(c >= 0xd800 && c < 0xe000) ? String.fromCodePoint(c) : ""; });
function readText(t: string): Grid {
  const text = t.replace(/^\ufeff/, "");
  if (text.includes("\u0000")) throw bad();
  // Many banks give a web page the name of a spreadsheet.
  if (/^\s*<(?:!doctype|html|table|meta|style|div|\?xml)/i.test(text)) {
    const rows = [...text.matchAll(/<tr\b[^>]*>([\s\S]*?)(?=<tr\b|<\/tr>|<\/table>|$)/gi)].slice(0, ROWS_MAX + 50).map((r) => [...r[1]!.matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)(?=<t[dh]\b|<\/t[dh]>|$)/gi)].flatMap((c) => { const span = Math.min(20, Number(/colspan\s*=\s*["']?(\d+)/i.exec(c[1]!)?.[1] ?? 1)); return [entity(c[2]!.replace(/<[^>]*>/g, " ")), ...Array.from({ length: span - 1 }, () => "")]; }));
    if (!rows.length) throw bad();
    return rows;
  }
  // The mark between cells is the one that cuts the lines into the most alike parts.
  const lines = text.split(/\r\n?|\n/).filter((l) => l.trim()).slice(0, 40), score = (d: string) => { const n = lines.map((l) => l.replace(/"[^"]*"/g, "").split(d).length); const top = Math.max(...n); return top < 2 ? 0 : n.filter((x) => x === top).length * Math.min(top, 12); };
  const by = [";", "\t", ",", "|"].map((d) => [d, score(d)] as const).sort((a, b) => b[1] - a[1])[0]!, d = by[1] ? by[0] : ",", out: Grid = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ""; }
    else if (c === d) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; out.push(row); row = []; if (out.length > ROWS_MAX + 200) break; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out;
}

/** The files inside a ZIP that are asked for. None may open into more than it should. */
function unzip(b: Buffer) {
  let end = b.length - 22;
  while (end >= 0 && b.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw bad();
  const n = b.readUInt16LE(end + 10), files = new Map<string, { at: number; size: number; way: number }>();
  let at = b.readUInt32LE(end + 16), left = OPEN_MAX;
  for (let i = 0; i < n && at + 46 <= b.length; i++) {
    if (b.readUInt32LE(at) !== 0x02014b50) break;
    const name = b.toString("utf8", at + 46, at + 46 + b.readUInt16LE(at + 28));
    if (b.readUInt16LE(at + 8) & 1) throw new Refused("این فایل رمز دارد. رمزش را بردارید و دوباره بفرستید.");
    files.set(name.replace(/^\//, ""), { at: b.readUInt32LE(at + 42), size: b.readUInt32LE(at + 20), way: b.readUInt16LE(at + 10) });
    at += 46 + b.readUInt16LE(at + 28) + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  return {
    names: [...files.keys()],
    read(name: string): string | null {
      const f = files.get(name);
      if (!f) return null;
      const from = f.at + 30 + b.readUInt16LE(f.at + 26) + b.readUInt16LE(f.at + 28), raw = b.subarray(from, from + f.size);
      const out = f.way === 0 ? raw : f.way === 8 ? inflateRawSync(raw, { maxOutputLength: Math.max(1, left) }) : null;
      if (!out || out.length > left) throw bad();
      left -= out.length;
      return out.toString("utf8");
    },
  };
}
const attr = (tag: string, name: string) => { const m = new RegExp(`(?:^|\\s)(?:\\w+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag); return m ? entity(m[1] ?? m[2] ?? "") : null; };
const inner = (s: string) => [...s.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => entity(m[1]!)).join("");
/** A day and an hour as a spreadsheet counts them, from the last days of 1899. */
export function serialDay(v: string): string | null {
  const m = /^(\d{4,6})(?:\.(\d+))?$/.exec(v), hour = /^0?(\.\d+)(?:e-(\d))?$/i.exec(v);
  if (hour) { const mins = Math.round(Number(`0${hour[1]}`) * 1440 * 10 ** -Number(hour[2] ?? 0)); return mins < 1440 ? `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}` : null; }
  if (!m) return null;
  const day = new Date(Date.UTC(1899, 11, 30) + Number(m[1]) * 864e5).toISOString().slice(0, 10), mins = m[2] ? Math.round(Number(`0.${m[2]}`) * 1440) : 0;
  return mins && mins < 1440 ? `${day} ${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}` : day;
}
function readXlsx(file: Buffer): Grid {
  let z: ReturnType<typeof unzip>;
  try { z = unzip(file); } catch (e) { throw e instanceof Refused ? e : bad(); }
  try {
    const book = z.read("xl/workbook.xml"), rels = z.read("xl/_rels/workbook.xml.rels") ?? "";
    if (!book) throw bad();
    // The first page that is shown.
    const first = [...book.matchAll(/<(?:\w+:)?sheet\s([^>]*?)\/?>/g)].map((m) => m[1]!).find((t) => !/state\s*=\s*"(?:veryH|h)idden"/.test(t)), rid = first && attr(first, "id"), to = [...rels.matchAll(/<(?:\w+:)?Relationship\s([^>]*?)\/?>/g)].map((m) => m[1]!).find((t) => attr(t, "Id") === rid);
    const target = to && attr(to, "Target"), path = target ? (target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`) : z.names.find((x) => /^xl\/worksheets\/sheet\d+\.xml$/.test(x)), sheet = path ? z.read(path) : null;
    if (!sheet) throw bad();
    const shared = [...(z.read("xl/sharedStrings.xml") ?? "").matchAll(/<(?:\w+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => inner(m[1]!.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, "")));
    // Which of the cell styles show a number as a date.
    const styles = z.read("xl/styles.xml") ?? "", own = new Map([...styles.matchAll(/<(?:\w+:)?numFmt\s([^>]*?)\/?>/g)].map((m) => [attr(m[1]!, "numFmtId"), attr(m[1]!, "formatCode") ?? ""] as const));
    const dates = [...(/<(?:\w+:)?cellXfs[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/.exec(styles)?.[1] ?? "").matchAll(/<(?:\w+:)?xf\s([^>]*?)\/?>/g)].map((m) => { const id = attr(m[1]!, "numFmtId") ?? "0", n = Number(id); return (n >= 14 && n <= 22) || (n >= 27 && n <= 36) || (n >= 45 && n <= 47) || (n >= 50 && n <= 58) || /[ymdh]/i.test((own.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "")); });
    const out: Grid = [];
    for (const r of sheet.matchAll(/<(?:\w+:)?row(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
      const row: string[] = []; let next = 0;
      for (const c of r[1]!.matchAll(/<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const tag = c[1] ?? "", ref = /^([A-Z]{1,3})\d+$/.exec(attr(tag, "r") ?? "")?.[1], i = ref ? [...ref].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1 : next, body = c[2] ?? "", type = attr(tag, "t");
        next = i + 1;
        if (i >= COLS_MAX) continue;
        const v = entity(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body)?.[1] ?? "");
        const text = type === "s" ? shared[Number(v)] ?? "" : type === "inlineStr" ? inner(body) : type === "b" ? "" : type === "e" ? "" : type === "str" || type === "d" ? v : dates[Number(attr(tag, "s") ?? 0)] ? serialDay(v) ?? v : v;
        while (row.length < i) row.push("");
        row[i] = text;
      }
      out.push(row);
      if (out.length > ROWS_MAX + 200) break;
    }
    return out;
  } catch (e) { throw e instanceof Refused ? e : bad(); }
}

/* ---- reading a cell ---- */
/**
 * An amount as it stands in a file, in the smallest unit it is written in, as an exact whole number: "۲٬۵۰۰٬۰۰۰", "(1,200)",
 * "1200-", "2.5E6", "12,500.00". Null when it is not a whole amount.
 */
export function readSum(raw: string): number | null {
  let t = latinDigits(raw).replace(/ریال|تومان|ريال|rials?|irr|tomans?/gi, "").replace(/[\s٬،'\u00a0\u066c]/g, "").replace(/[−–—]/g, "-").replace(/٫/g, ".");
  if (!t) return null;
  let minus = false;
  if (/^\(.*\)$/.test(t)) { minus = true; t = t.slice(1, -1); }
  if (/^[-+]/.test(t)) { minus ||= t[0] === "-"; t = t.slice(1); } else if (/[-+]$/.test(t)) { minus ||= t.endsWith("-"); t = t.slice(0, -1); }
  if (/^\d{1,3}(?:\.\d{3}){2,}$/.test(t)) t = t.replace(/\./g, "");
  t = t.replace(/,/g, "");
  const m = /^(\d{1,15})(?:\.(\d*))?(?:e\+?(\d{1,2}))?$/i.exec(t);
  if (!m) return null;
  const frac = (m[2] ?? "").padEnd(Number(m[3] ?? 0), "0"), up = Number(m[3] ?? 0);
  if (/[1-9]/.test(frac.slice(up))) return null;
  const n = Number(BigInt(`${m[1]}${frac.slice(0, up)}`));
  return Number.isSafeInteger(n) ? (minus ? -n : n) : null;
}
