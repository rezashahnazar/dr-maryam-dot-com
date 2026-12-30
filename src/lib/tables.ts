/** A table from someone else's file: which row holds the names, which column is which, and what a day written in any of a dozen ways means. */
import { fromPersian, latinDigits, persianParts, today } from "./days";
import type { Grid } from "./sheets";
import { serialDay } from "./sheets";

export type Role = { id: string; name: string; need?: boolean; /** Words that head such a column. */ heads: RegExp };
export type Unit = "rial" | "toman";
export type Mapping = { /** The row the data starts at. */ from: number; cols: Record<string, number>; names: Record<string, string>; unit: Unit };

const plain = (s: string) => latinDigits(s).replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[\u200c\u200f_]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
/** The row that names the columns: the first one in which at least two cells are names that are known here. */
export function headOf(grid: Grid, roles: readonly Role[]): number {
  let best = -1, most = 1;
  for (let i = 0; i < Math.min(30, grid.length); i++) {
    const n = new Set(grid[i]!.flatMap((c) => { const t = plain(c); return t && t.length < 40 && !/^\d/.test(t) ? roles.filter((r) => r.heads.test(t)).slice(0, 1).map((r) => r.id) : []; })).size;
    if (n > most) { most = n; best = i; }
  }
  return best;
}
const share = (cells: string[], ok: (c: string) => boolean) => { const full = cells.filter(Boolean); return full.length ? full.filter(ok).length / full.length : 0; };
/** What the columns seem to be. A person looks at it the first time. */
export function guess(grid: Grid, roles: readonly Role[], isSum: (c: string) => boolean, unit: Unit): Mapping {
  const h = headOf(grid, roles), head = h < 0 ? [] : grid[h]!.map(plain), from = h + 1, cols: Record<string, number> = {}, taken = new Set<number>(), body = grid.slice(from, from + 60), width = Math.max(...grid.map((r) => r.length));
  for (const r of roles) { const i = head.findIndex((c, k) => c && !taken.has(k) && r.heads.test(c)); if (i >= 0) { cols[r.id] = i; taken.add(i); } }
  // Without names, the look of the cells says what they are.
  const at = (i: number) => body.map((r) => r[i] ?? ""), find = (ok: (c: string) => boolean) => { let b = -1, s = 0.6; for (let i = 0; i < width; i++) if (!taken.has(i)) { const x = share(at(i), ok); if (x > s) { s = x; b = i; } } return b; };
  if (cols.day === undefined && roles.some((r) => r.id === "day")) { const i = find((c) => Boolean(readDay(c, "dmy"))); if (i >= 0) { cols.day = i; taken.add(i); } }
  if (["toman", "in", "out"].every((k) => cols[k] === undefined)) { const i = find((c) => isSum(c) && !readDay(c, "dmy")); if (i >= 0) { cols.toman = i; taken.add(i); } }
  const said = plain(grid.slice(0, Math.max(1, from)).flat().join(" "));
  return { from, cols, names: named(grid, from, cols), unit: /تومان/.test(said) ? "toman" : /ریال|rial|irr/.test(said) ? "rial" : unit };
}
export const named = (grid: Grid, from: number, cols: Record<string, number>) => Object.fromEntries(Object.entries(cols).map(([k, i]) => [k, from > 0 ? plain(grid[from - 1]?.[i] ?? "") : ""]));
/** The columns as they were once shown, found again in a new file, also when they stand in another order. Null when they are not all there. */
export function again(grid: Grid, old: unknown, roles: readonly Role[]): Mapping | null {
  const m = old as Mapping | null;
  if (!m || typeof m !== "object" || !m.cols || !m.names) return null;
  if (!Object.values(m.names).every(Boolean)) return headOf(grid, roles) < 0 && grid[0] && Object.values(m.cols).every((i) => i < Math.max(...grid.map((r) => r.length))) ? m : null;
  for (let i = 0; i < Math.min(30, grid.length); i++) {
    const row = grid[i]!.map(plain), cols = Object.fromEntries(Object.entries(m.names).map(([k, n]) => [k, row.indexOf(n)]));
    if (Object.values(cols).every((x) => x >= 0)) return { ...m, from: i + 1, cols };
  }
  return null;
}
/** Only what a mapping may hold, whatever a browser sends. */
export function readMapping(raw: unknown, grid: Grid, roles: readonly Role[]): Mapping | null {
  const m = raw as Mapping | null, width = Math.max(...grid.map((r) => r.length));
  if (!m || typeof m !== "object" || !m.cols || typeof m.cols !== "object" || !Number.isInteger(m.from) || m.from < 0 || m.from > grid.length) return null;
  const cols = Object.fromEntries(roles.flatMap((r) => { const i = (m.cols as Record<string, unknown>)[r.id]; return Number.isInteger(i) && (i as number) >= 0 && (i as number) < width ? [[r.id, i as number]] : []; }));
  return { from: m.from, cols, names: named(grid, m.from, cols), unit: m.unit === "toman" ? "toman" : "rial" };
}

/* a day, however it is written */
export type Order = "dmy" | "mdy";
const two = (n: number) => String(n).padStart(2, "0"), real = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${two(m)}-${two(d)}` : null; };
/** The hour in a cell, if one is there. */
export function readClock(raw: string): string | null {
  const m = /(?:^|\D)([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?:\s*(am|pm|ق\.?ظ|ب\.?ظ|صبح|عصر))?/i.exec(latinDigits(raw)) ?? /^([01]\d|2[0-3])([0-5]\d)(?:[0-5]\d)?$/.exec(latinDigits(raw).trim());
  if (!m) return null;
  const late = /pm|ب|عصر/i.test(m[3] ?? "") && Number(m[1]) < 12 ? 12 : 0;
  return `${two(Number(m[1]) + late)}:${m[2]}`;
}
export function readDay(raw: string, order: Order): string | null {
  const t = latinDigits(raw).replace(/\d{1,2}:\d{2}(?::\d{2})?/g, " ").replace(/[^\d/\-. ]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  const m = /^(\d{1,4})\s?[/\-. ]\s?(\d{1,2})\s?[/\-. ]\s?(\d{1,4})\b/.exec(t);
  if (m) {
    const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (m[1]!.length >= 3) return a >= 1300 && a < 1500 ? fromPersian(`${a}/${b}/${c}`) : a > 1900 && a < 2100 ? real(a, b, c) : null;
    if (m[3]!.length === 4) return c >= 1300 && c < 1500 ? fromPersian(`${c}/${b}/${a}`) : c > 1900 && c < 2100 ? (order === "mdy" ? real(c, a, b) : real(c, b, a)) ?? (order === "mdy" ? real(c, b, a) : real(c, a, b)) : null;
    // Two digits for the year: a Persian one, near today.
    if (m[1]!.length === 2 && m[3]!.length <= 2) { const now = persianParts(today())[0], y = Math.floor(now / 100) * 100 + a; return Math.abs(y - now) <= 5 ? fromPersian(`${y}/${b}/${c}`) : null; }
    return null;
  }
  const n = /^(\d{8})(?:\d{4}|\d{6})?$/.exec(t.replace(/ /g, ""))?.[1];
  if (n) { const y = Number(n.slice(0, 4)); return y >= 1300 && y < 1500 ? fromPersian(`${y}/${n.slice(4, 6)}/${n.slice(6)}`) : y > 1900 && y < 2100 ? real(y, Number(n.slice(4, 6)), Number(n.slice(6))) : null; }
  const s = /^\d{5}(?:\.\d+)?$/.test(t) ? serialDay(t) : null;
  return s && s > "2015" && s < "2060" ? s.slice(0, 10) : null;
}
/** Whether 05/06/2026 is the fifth of June or the sixth of May: the whole column is asked, because one cell cannot know. */
export function orderOf(cells: readonly string[]): Order {
  for (const c of cells) { const m = /^\s*(\d{1,2})[/\-.](\d{1,2})[/\-.](?:19|20)\d\d/.exec(latinDigits(c)); if (m) { if (Number(m[1]) > 12) return "dmy"; if (Number(m[2]) > 12) return "mdy"; } }
  return "dmy";
}
/** Rials into whole tomans, and the rials that are left over. */
export const toToman = (n: number, unit: Unit) => (unit === "toman" ? { toman: n, odd: 0 } : { toman: (n - (n % 10)) / 10 || 0, odd: n % 10 || 0 });
