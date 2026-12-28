import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { accountOf } from "@/lib/accounts";
import { bankRoles, importBank, planBank, readBank, withIds } from "@/lib/bank";
import { shortDay } from "@/lib/days";
import { many, pool } from "@/lib/db";
import { importRows, plan, readRows, roles, type Kind } from "@/lib/imports";
import { Refused } from "@/lib/refused";
import { FILE_MAX, readSheet } from "@/lib/sheets";
import { allow } from "@/lib/staff";
import { readMapping, type Mapping, type Role } from "@/lib/tables";
import { me } from "../../session";

export const maxDuration = 120;
export type Seen = { roles: { id: string; name: string; need: boolean }[]; map: Mapping; sure: boolean; head: string[]; sample: string[][]; found: number; fresh: number; sum: number; out: number; from: string | null; to: string | null; bad: { row: number; why: string }[] };
/**
 * A file from outside, in two steps: first it is read and shown, and nothing is written; then, with a yes, it is written
 * whole or not at all. The browser sends the same file both times, so nothing of it is kept in between.
 */
export async function POST(req: Request) {
  const no = (why: string, status = 422) => Response.json({ why }, { status });
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return no("", 403);
  const s = await me(), db = pool();
  if (!s) return no("دوباره وارد شوید.", 401);
  if (s.role === "assistant") return no("وارد کردن فایل با پزشک است.", 403);
  const f = await req.formData().catch(() => null), file = f?.get("file"), text = (k: string) => { const v = f?.get(k); return typeof v === "string" ? v.slice(0, 4000) : ""; }, kind = text("kind") as Kind | "bank";
  if (!(file instanceof File) || !["bank", "expenses", "owed"].includes(kind)) return no("فایل را انتخاب کنید.");
  if (file.size > FILE_MAX) return no("فایل بزرگ‌تر از ۴ مگابایت است. آن را به چند ماه تقسیم کنید.");
  try {
    if (!(await allow(db, `import:${s.id}`, 120, 60))) return no("کمی بعد دوباره امتحان کنید.", 429);
    const bytes = Buffer.from(await file.arrayBuffer()), grid = readSheet(bytes), hash = createHash("sha256").update(bytes).digest("hex"), name = file.name.slice(0, 120), given = (list: readonly Role[]) => { try { return text("map") ? readMapping(JSON.parse(text("map")), grid, list) : null; } catch { return null; } };
    const show = (list: readonly Role[], map: Mapping) => ({ roles: list.map((r) => ({ id: r.id, name: r.name, need: Boolean(r.need) })), map, head: map.from ? grid[map.from - 1]! : [], sample: grid.slice(map.from, map.from + 4) });
    if (kind === "bank") {
      const a = await accountOf(db, text("account"));
      if (!a || a.kind === "cash" || a.kind === "box" || (a.office && !s.offices.includes(a.office))) return no("حساب را انتخاب کنید.");
      const first = planBank(grid, a), map = given(bankRoles) ?? first.map;
      if (text("go")) { const r = await importBank(db, s, { account: a.id, grid, map, name, hash }); revalidatePath("/clinic", "layout"); return Response.json({ done: r }); }
      const { lines, bad } = readBank(grid, map), ids = withIds(a.id, lines), have = new Set((await many<{ id: string }>(db, "select id from clinic.bank_lines where id = any($1::uuid[]) and state <> 'undone'", [ids.map((l) => l.id)])).map((r) => r.id)), days = lines.map((l) => l.day).sort();
      return Response.json({ ...show(bankRoles, map), sure: first.sure && !text("map"), found: lines.length, fresh: ids.filter((l) => !have.has(l.id)).length, sum: lines.reduce((n, l) => n + Math.max(0, l.toman), 0), out: lines.reduce((n, l) => n + Math.max(0, -l.toman), 0), from: days[0] ? shortDay(days[0]) : null, to: days.length ? shortDay(days.at(-1)!) : null, bad: bad.slice(0, 60) } satisfies Seen);
    }
    const map = given(roles[kind]) ?? plan(kind, grid);
    if (text("go")) { const r = await importRows(db, s, kind, { grid, map, name, hash, skip: Boolean(text("skip")) }); revalidatePath("/clinic", "layout"); return Response.json({ done: { ...r, left: 0 } }); }
    const { rows, bad } = readRows(kind, grid, map, s.offices), days = rows.flatMap((r) => (r.day ? [r.day] : [])).sort();
    return Response.json({ ...show(roles[kind], map), sure: false, found: rows.length, fresh: rows.length, sum: rows.reduce((n, r) => n + r.toman, 0), out: 0, from: days[0] ? shortDay(days[0]) : null, to: days.length ? shortDay(days.at(-1)!) : null, bad: bad.slice(0, 60) } satisfies Seen);
  } catch (e) {
    if (e instanceof Refused) return no(e.message);
    console.error("A file was not read", e instanceof Error ? e.message : e);
    return no("این فایل خوانده نشد. دوباره امتحان کنید.", 500);
  }
}
