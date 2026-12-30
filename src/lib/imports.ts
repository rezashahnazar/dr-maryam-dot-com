/** Bringing in what was kept elsewhere: earlier spending, and what patients owed before this app. Shown first, written whole or not at all, and taken back whole. */
import { expenseKinds, OPENING, type ExpenseKind } from "@/content/money";
import { officeIds, offices, type OfficeId } from "@/content/practice";
import { isShut } from "./books";
import { addDays, shortDay, today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { normalMobile, tidyName, validName } from "./input";
import { openRecord } from "./patients";
import { Refused } from "./refused";
import { readSum, type Grid, type Sheet } from "./sheets";
import { log, type Staff } from "./staff";
import { again, guess, orderOf, readDay, toToman, type Mapping, type Role } from "./tables";

export type Kind = "expenses" | "owed";
export const importName: Record<Kind | "bank", string> = { bank: "صورت‌حساب بانک", expenses: "هزینه‌های قبلی", owed: "مانده‌ی بیماران از پیش" };
const office: Role = { id: "office", name: "مطب", heads: /مطب|شعبه|office/ };
export const roles: Record<Kind, readonly Role[]> = {
  expenses: [{ id: "day", name: "تاریخ", need: true, heads: /تاریخ|date/ }, { id: "toman", name: "مبلغ", need: true, heads: /مبلغ|amount|هزینه$/ }, { id: "label", name: "شرح", need: true, heads: /شرح|بابت|عنوان|توضیح|description/ }, { id: "kind", name: "نوع", heads: /نوع|دسته|گروه|category/ }, { id: "payee", name: "به چه کسی", heads: /گیرنده|فروشنده|به چه کسی|طرف|payee/ }, office],
  owed: [{ id: "name", name: "نام بیمار", need: true, heads: /نام|بیمار|name/ }, { id: "mobile", name: "موبایل", need: true, heads: /موبایل|همراه|تلفن|شماره|mobile|phone/ }, { id: "toman", name: "مانده", need: true, heads: /مانده|بدهی|مبلغ|amount/ }, office],
};
/** An empty sheet with the right names, to fill in. */
export const template = (kind: Kind): Sheet => ({ name: importName[kind], head: roles[kind].map((r) => (r.id === "toman" ? `${r.name}، تومان` : r.name)), rows: [kind === "expenses" ? [shortDay(today()), "۲۵۰۰۰۰۰", "نمونه: قبض برق", "قبض", "اداره‌ی برق", "کرج"] : ["نمونه‌ی نام", "۰۹۱۲۰۰۰۰۰۰۰", "۱۵۰۰۰۰۰", "کرج"]] });
const flat = (s: string) => s.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[\u200c\s]+/g, "");
const officeOf = (raw: string): OfficeId | null | undefined => { const t = flat(raw).toLowerCase(); return !t || /هردو|مشترک|both/.test(t) ? null : officeIds.find((o) => t.includes(flat(offices[o].name)) || t.includes(o) || (o === "tehran" && t.includes("غرب"))); };
const HINTS: [RegExp, ExpenseKind][] = [[/اجاره|رهن/, "rent"], [/حقوق|دستمزد|بیمه|پاداش/, "salary"], [/بوتاکس|فیلر|توکسین|ژل|مواد|دارو|ویال|لیدوکائین/, "stock"], [/ملزومات|پنبه|گاز|دستکش|سرنگ|لوازم/, "supplies"], [/دستگاه|تعمیر|سرویس|لیزر/, "device"], [/قبض|برق|آب|گاز|اینترنت|تلفن|شارژ/, "bills"], [/تبلیغ|اینستاگرام|چاپ/, "ads"], [/مالیات|عوارض/, "tax"], [/کارمزد|بانک/, "bank"]];
/** The kind a file names, or the one its words point to. */
export function kindOf(raw: string, label: string): ExpenseKind {
  const t = flat(raw), named = (Object.keys(expenseKinds) as ExpenseKind[]).find((k) => t && (t === k || flat(expenseKinds[k]) === t));
  return named ?? HINTS.find(([r]) => r.test(raw))?.[1] ?? HINTS.find(([r]) => r.test(label))?.[1] ?? "other";
}

export type Row = { row: number; day?: string; toman: number; label?: string; kind?: ExpenseKind; payee?: string | null; office: OfficeId | null; name?: string; mobile?: string };
export type Read = { rows: Row[]; bad: { row: number; why: string }[] };
export const plan = (kind: Kind, grid: Grid): Mapping => guess(grid, roles[kind], (c) => { const n = readSum(c); return n !== null && Math.abs(n) >= 1000; }, "toman");
export { again };
export function readRows(kind: Kind, grid: Grid, m: Mapping, among: readonly OfficeId[]): Read {
  const at = (r: string[], k: string) => (m.cols[k] === undefined ? "" : r[m.cols[k]!] ?? ""), body = grid.slice(m.from), order = orderOf(body.map((r) => at(r, "day"))), rows: Row[] = [], bad: Read["bad"] = [];
  body.forEach((r, i) => {
    const row = m.from + i + 1, no = (why: string) => void bad.push({ row, why }), sum = at(r, "toman"), n = readSum(sum), o = officeOf(at(r, "office"));
    if (/^نمونه/.test(at(r, "label") || at(r, "name")) || /^(?:جمع|total|sum)(?![\p{L}])/iu.test(r.find(Boolean) ?? "")) return;
    if (!sum || n === 0) return void (kind === "expenses" && no("مبلغ ندارد"));
    if (n === null) return no(`مبلغ «${sum.slice(0, 20)}» خوانده نشد`);
    const { toman, odd } = toToman(n, m.unit);
    if (odd) return no("مبلغ به ریال است و تومان کامل نمی‌شود");
    if (Math.abs(toman) < 100) return no("مبلغ خیلی کوچک است. ریال و تومان را نگاه کنید");
    if (o === undefined) return no(`مطب «${at(r, "office").slice(0, 20)}» شناخته نشد`);
    if (o && !among.includes(o)) return no("به این مطب دسترسی ندارید");
    if (kind === "expenses") {
      const day = readDay(at(r, "day"), order), label = at(r, "label").slice(0, 120) || at(r, "kind").slice(0, 120);
      if (!day) return no(at(r, "day") ? `تاریخ «${at(r, "day").slice(0, 20)}» خوانده نشد` : "تاریخ ندارد");
      if (day > today()) return no("تاریخش هنوز نرسیده است");
      if (day < addDays(today(), -3700)) return no("تاریخش خیلی قدیمی است");
      if (toman < 0) return no("مبلغ منفی است");
      if (!label) return no("شرح ندارد");
      return void rows.push({ row, day, toman, label, kind: kindOf(at(r, "kind"), label), payee: at(r, "payee").slice(0, 80) || null, office: o });
    }
    // Excel eats the first zero of a mobile.
    const name = tidyName(at(r, "name")), mobile = normalMobile(at(r, "mobile"));
    if (!validName(name)) return no(name ? `نام «${name.slice(0, 20)}» کامل نیست` : "نام ندارد");
    if (!mobile) return no(at(r, "mobile") ? `موبایل «${at(r, "mobile").slice(0, 20)}» درست نیست` : "موبایل ندارد");
    if (rows.some((x) => x.mobile === mobile && x.name === name)) return no("این بیمار دو بار در فایل آمده است");
    rows.push({ row, toman, name, mobile, office: o });
  });
  return { rows, bad };
}
const boss = (s: Staff) => { if (s.role === "assistant") throw new Refused("وارد کردن فایل با پزشک است."); };
export type Done = { id: string; made: number; toman: number; opened: number };
export async function importRows(db: Db, s: Staff, kind: Kind, x: { grid: Grid; map: Mapping; name: string; hash: string; /** Leaves out the rows with a mistake. */ skip: boolean }): Promise<Done> {
  boss(s);
  const { rows, bad } = readRows(kind, x.grid, x.map, s.offices);
  if (!rows.length) throw new Refused("هیچ ردیف درستی پیدا نشد. ستون‌ها را دوباره نگاه کنید.");
  if (bad.length && !x.skip) throw new Refused(`${bad.length.toLocaleString("fa-IR")} ردیف اشکال دارد. فایل را درست کنید، یا بگویید بدون آن‌ها وارد شود.`);
  return transaction(db, async (c) => {
    await c.query("select pg_advisory_xact_lock(hashtext('import'))");
    const before = await one<{ at: Date }>(c, "select at from clinic.imports where kind = $1 and hash = $2 and undone_at is null", [kind, x.hash]);
    if (before) throw new Refused(`همین فایل در ${shortDay(today(before.at))} وارد شده است.`);
    const { id } = (await one<{ id: string }>(c, "insert into clinic.imports (kind, name, hash, made, staff_id) values ($1, $2, $3, $4, $5) returning id", [kind, x.name.slice(0, 120), x.hash, rows.length, s.id]))!;
    let opened = 0;
    if (kind === "expenses") {
      for (const day of new Set(rows.map((r) => r.day!))) if (await isShut(c, day)) throw new Refused(`ردیفی به تاریخ ${shortDay(day)} در ماهی است که بسته شده.`);
      for (let i = 0; i < rows.length; i += 200) await c.query("insert into clinic.expenses (office, day, kind, label, toman, payee, staff_id, import_id) select r.office, r.day, r.kind, r.label, r.toman, r.payee, $1, $2 from jsonb_to_recordset($3::jsonb) as r(office text, day date, kind text, label text, toman bigint, payee text)", [s.id, id, JSON.stringify(rows.slice(i, i + 200))]);
    } else for (const r of rows) {
      const at = r.office ?? s.offices[0]!;
      let patient = (await one<{ id: string }>(c, "select id from clinic.patients where mobile = $1 and name = $2 limit 1", [r.mobile, r.name]))?.id;
      if (!patient) { patient = await openRecord(c, { name: r.name!, mobile: r.mobile!, office: at, by: s.id }); opened++; }
      if (await one(c, "select 1 from clinic.charges where patient_id = $1 and kind = 'opening' and void_at is null", [patient])) throw new Refused(`برای ${r.name} قبلاً مانده‌ی از پیش ثبت شده است (ردیف ${r.row.toLocaleString("fa-IR")}).`);
      await c.query("insert into clinic.charges (patient_id, office, day, label, toman, staff_id, kind, import_id) values ($1, $2, $3, $4, $5, $6, 'opening', $7)", [patient, at, today(), OPENING, r.toman, s.id, id]);
    }
    await log(c, s.id, "import.add", { detail: { kind, rows: rows.length } });
    return { id, made: rows.length, toman: rows.reduce((n, r) => n + r.toman, 0), opened };
  });
}
export type Past = { id: string; kind: Kind | "bank"; name: string; made: number; at: Date; by: string | null; account: string | null; undone_at: Date | null };
export const pastImports = (q: Q, limit = 20) => many<Past>(q, `select i.id, i.kind, i.name, i.made, i.at, s.name as by, a.name as account, i.undone_at from clinic.imports i left join clinic.staff s on s.id = i.staff_id left join clinic.accounts a on a.id = i.account_id order by i.at desc limit ${Math.trunc(limit)}`);
/** Takes a whole import back: every row it wrote is crossed out together, or none is. */
export async function undoImport(db: Db, s: Staff, id: string) {
  boss(s);
  return transaction(db, async (c) => {
    const i = isId(id) ? await one<{ kind: string }>(c, "update clinic.imports set undone_at = now(), undone_by = $2 where id = $1 and undone_at is null returning kind", [id, s.id]) : undefined;
    if (!i) throw new Refused("این مورد قبلاً برگشته است.");
    for (const t of ["expenses", "charges"]) if (await one(c, `select 1 from clinic.${t} x join clinic.month_closes m on x.day between m.first and m.last where x.import_id = $1 and x.void_at is null limit 1`, [id])) throw new Refused("بخشی از این فایل در ماهی است که بسته شده و دیگر برنمی‌گردد.");
    const why = "برگشت فایل واردشده";
    if (i.kind === "bank") {
      await c.query("update clinic.matches set void_at = now(), void_by = $2, void_why = $3 where void_at is null and line_id in (select id from clinic.bank_lines where import_id = $1)", [id, s.id, why]);
      await c.query("update clinic.bank_lines set state = 'undone' where import_id = $1", [id]);
    }
    await c.query("update clinic.expenses set void_at = now(), void_by = $2, void_why = $3 where import_id = $1 and void_at is null", [id, s.id, why]);
    const gone = await many(c, "update clinic.charges set void_at = now(), void_by = $2, void_why = $3 where import_id = $1 and void_at is null returning 1", [id, s.id, why]);
    await log(c, s.id, "import.undo", { detail: { kind: i.kind } });
    return gone.length;
  });
}
