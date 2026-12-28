/** The invented practice's books: a year behind it, a bank statement, instalments, a drawer that did not add up. Written through the same functions as the real ones wherever that can be. */
import type { OfficeId } from "@/content/practice";
import { officeOn } from "@/content/practice";
import { closeTills, tillOf, transfer, boxOf, accounts } from "./accounts";
import { importBank, planBank } from "./bank";
import { saveFinance } from "./books";
import { addDays, addPersianMonths, latinDigits, persianMonth, shortDay, today, weekdayOf } from "./days";
import { many, one, type Db } from "./db";
import { agree } from "./instalments";
import { addExpense, addLine, discount, take } from "./money";
import { shutMonth } from "./monthpack";
import type { Grid } from "./sheets";
import type { Staff } from "./staff";

type Team = { doctor: Staff; assistant: Staff; tehran: Staff };
const M = 1_000_000, patient = (n: number) => `00000003-0000-4000-8000-${String(n).padStart(12, "0")}`;
export async function financeDemo(db: Db, { doctor, assistant, tehran }: Team, now = today()) {
  const q = db.query, [first] = persianMonth(now), start = addPersianMonths(first, -12), back: { day: string; office: OfficeId; n: number; toman: number; method: string; k: number }[] = [];
  // A year of ordinary days, a little better in each season, so there is something to compare with.
  const known = (await one<{ d: string }>(db, "select min(day) as d from clinic.payments where day > $1::date - 60", [now]))!.d;
  let k = 0;
  for (let d = start; d < known; d = addDays(d, 1)) {
    const office = officeOn(weekdayOf(d));
    if (!office) continue;
    const age = Math.round((Date.parse(now) - Date.parse(d)) / 864e5);
    for (let i = 0; i < 2 + ((k * 7 + i) % 2); i++, k++) back.push({ day: d, office, n: (k * 5) % 18, k, toman: (2 + ((k * 11) % 7) + (age < 200 ? 1 : 0)) * M + ((k * 3) % 2) * 500_000, method: ["pos", "pos", "card", "cash"][k % 4]! });
  }
  await q(`insert into clinic.visits (id, code, office, day, clock, name, mobile, patient_id, status, source, created_at) select ('00000014-0000-4000-8000-' || lpad(r.k::text, 12, '0'))::uuid, 'Y' || (2000 + r.k), r.office, r.day, '17:00', p.name, p.mobile, p.id, 'done', 'phone', r.day from jsonb_to_recordset($1::jsonb) as r(k int, office text, day date, patient uuid) join clinic.patients p on p.id = r.patient`, [JSON.stringify(back.map((b) => ({ ...b, patient: patient(b.n) })))]);
  for (const [t, cols, vals] of [["charges", "label", "'ویزیت و خدمات'"], ["payments", "method", "r.method"]] as const) await q(`insert into clinic.${t} (patient_id, visit_id, office, day, toman, staff_id, ${cols}) select r.patient, ('00000014-0000-4000-8000-' || lpad(r.k::text, 12, '0'))::uuid, r.office, r.day, r.toman, case r.office when 'karaj' then $2::uuid else $3::uuid end, ${vals} from jsonb_to_recordset($1::jsonb) as r(k int, office text, day date, patient uuid, toman bigint, method text)`, [JSON.stringify(back.map((b) => ({ ...b, patient: patient(b.n) }))), assistant.id, tehran.id]);
  for (let m = start, i = 0; m < first; m = addPersianMonths(m, 1), i++) for (const [office, kind, label, toman, on] of [["karaj", "rent", "اجاره‌ی مطب کرج", 9 * M, 2], ["tehran", "rent", "اجاره‌ی مطب تهران", 12 * M, 3], [null, "salary", "حقوق دستیارها", 14 * M, 20], [null, "bills", "برق، گاز و اینترنت", (2 + (i % 3)) * M, 12], ["karaj", "stock", "خرید مواد", (8 + ((i * 5) % 9)) * M, 8], [null, "ads", "ساخت ریل", (i % 2 ? 3 : 0) * M, 15]] as const) if (toman && !(m >= addPersianMonths(first, -1) && kind === "rent")) await q("insert into clinic.expenses (office, day, kind, label, toman, staff_id) values ($1, $2, $3, $4, $5, $6)", [office, addDays(m, on), kind, label, toman, doctor.id]);
  // Every payment has its hour and its receipt.
  await q("alter table clinic.payments disable trigger user");
  await q("update clinic.payments m set at = ((m.day + coalesce(v.clock, '17:00')::time + interval '25 minutes') at time zone 'Asia/Tehran') from clinic.visits v where v.id = m.visit_id and m.day < $1", [now]);
  await q(`insert into clinic.receipts (id, office, year, n, patient_id, visit_id, toman, staff_id, at) select gen_random_uuid(), office, year, row_number() over (partition by office, year order by day, at, id), patient_id, visit_id, toman, staff_id, at from (select m.*, y.year from clinic.payments m join (select * from jsonb_to_recordset($1::jsonb) as r(day date, year int)) y on y.day = m.day where m.toman > 0 and m.method <> 'credit') x`, [JSON.stringify((await many<{ day: string }>(db, "select distinct day from clinic.payments")).map((d) => ({ day: d.day, year: Number(latinDigits(shortDay(d.day)).slice(0, 4)) })))]);
  await q("update clinic.payments m set receipt_id = r.id from clinic.receipts r where r.patient_id = m.patient_id and r.at = m.at and r.toman = m.toman and r.office = m.office and m.receipt_id is null");
  await q("alter table clinic.payments enable trigger user");
  // What the boxes on the shelf were bought for
  await q("update clinic.batches b set paid = (select sum(m.qty) from clinic.stock_moves m where m.batch_id = b.id and m.kind = 'in') * case when b.lot like 'TX%' then 45000 when b.lot like 'FL%' then 1600000 else 900000 end where b.lot not like 'HY%'");
  await saveFinance(db, doctor, { targets: { karaj: 110 * M, tehran: 60 * M }, budgets: { stock: 45 * M, supplies: 4 * M, ads: 6 * M }, accountant: "hesabdar@example.com" });
  await transfer(db, doctor, { from: null, to: boxOf("karaj"), toman: 3 * M, day: addDays(now, -9) }); await transfer(db, doctor, { from: null, to: boxOf("tehran"), toman: 2 * M, day: addDays(now, -9) });
  await addExpense(db, assistant, { office: "karaj", day: addDays(now, -3), kind: "supplies", label: "چای، دستمال و پنبه", payee: "فروشگاه نمونه", toman: 640_000 });
  // The last days closed again by what is really in the books. On one of them the drawer did not add up, and the reason is there to be found.
  await q("delete from clinic.closes");
  const days = async (o: OfficeId) => (await many<{ day: string }>(db, "select distinct day from clinic.payments where office = $1 and day < $2 and method <> 'credit' order by day desc limit 9", [o, now])).map((x) => x.day).reverse(), karaj = await days("karaj"), wrong = await one<{ day: string; toman: number }>(db, "select day, toman from clinic.payments where office = 'karaj' and method = 'cash' and day = any($1) order by day desc limit 1", [karaj.slice(0, -1)]);
  for (const day of karaj.slice(0, -1)) {
    await closeTills(db, assistant, "karaj", day, (ts) => ts.filter((t) => t.kind !== "box").map((t) => ({ account: t.id, counted: day === wrong?.day && t.kind === "cash" ? t.expected - wrong.toman : day === wrong?.day && t.kind === "pos" ? t.expected + wrong.toman : t.kind === "cash" && day === karaj[2] ? t.expected - 50_000 : t.expected, why: day === wrong?.day ? "نمی‌دانم" : day === karaj[2] ? "پول خرد" : undefined })), "", false);
    if (day === karaj[4]) { const cash = (await one<{ n: number }>(db, "select (parts -> $2 ->> 'counted')::bigint as n from clinic.closes where office = 'karaj' and day = $1", [day, tillOf("karaj", "cash")]))?.n ?? 0; if (cash > M) await transfer(db, assistant, { from: tillOf("karaj", "cash"), to: tillOf("karaj", "card"), toman: cash - (cash % M), day: addDays(day, 1) < now ? addDays(day, 1) : day, ref: "77120934" }).catch(() => {}); }
  }
  for (const day of await days("tehran")) await closeTills(db, tehran, "tehran", day, (ts) => ts.filter((t) => t.kind !== "box").map((t) => ({ account: t.id, counted: t.expected })), "", false);
  // A statement of the card reader, as the bank writes it: in rials, with a fee, and one line nobody here knows
  const pos = (await accounts(db, ["karaj"])).find((a) => a.id === tillOf("karaj", "pos"))!, paid = await many<{ day: string; clock: string; toman: number }>(db, "select m.day, to_char(m.at at time zone 'Asia/Tehran', 'HH24:MI') as clock, m.toman from clinic.payments m where m.office = 'karaj' and m.day between $1 and $2 and (m.method = 'pos' or (m.method = 'cash' and m.day = $3 and m.toman = $4)) and m.void_at is null order by m.at", [karaj[0], karaj.at(-1), wrong?.day ?? null, wrong?.toman ?? 0]);
  const line = (d: string, c: string, rial: number, ref: string, about: string) => [latinDigits(shortDay(d)), c, String(rial), ref, about], grid: Grid = [["تاریخ", "ساعت", "مبلغ (ریال)", "شماره پیگیری", "شرح"], ...paid.map((p, i) => line(p.day, p.clock, p.toman * 10, String(483_900 + i * 17), "خرید با کارت")), line(karaj[5] ?? karaj[0]!, "23:10", -98_000, "", "کارمزد پذیرنده"), line(karaj[6] ?? karaj[0]!, "11:02", 41_000_000, "990017", "واریز")];
  await importBank(db, doctor, { account: pos.id, grid, map: planBank(grid, pos).map, name: "gardesh-karaj.xlsx", hash: "demo" });
  // Two people who pay in parts, one a little late
  for (const [n, office, total, first_, s] of [[8, "tehran", 18 * M, -6, tehran], [13, "karaj", 9 * M, 12, assistant]] as const) {
    const at = { patient: patient(n), visit: null, office }; await addLine(db, doctor, at, { label: "ویزیت و خدمات", toman: total }); const owed = await one<{ n: number }>(db, "select (coalesce((select sum(toman) from clinic.charges where patient_id = $1 and void_at is null), 0) - coalesce((select sum(toman) from clinic.payments where patient_id = $1 and void_at is null), 0))::bigint as n", [patient(n)]), third = Math.floor(owed!.n / 3 / 1000) * 1000;
    if (third > 0) { const id = await agree(db, s, { patient: patient(n), visit: null, office, parts: [0, 1, 2].map((i) => ({ due: addPersianMonths(now, i), toman: i ? third : owed!.n - 2 * third })) }); await q("alter table clinic.agreements disable trigger user"); await q("update clinic.agreements set at = at - interval '20 days', parts = $2 where id = $1", [id, JSON.stringify([0, 1, 2].map((i) => ({ due: addPersianMonths(addDays(now, first_), i), toman: i ? third : owed!.n - 2 * third })))]); await q("alter table clinic.agreements enable trigger user"); }
  }
  // Today: a bill for whoever is in the office, and two things that wait for the doctor
  const here = await one<{ id: string; patient_id: string; office: OfficeId }>(db, "select id, patient_id, office from clinic.visits where day = $1 and status = 'arrived' limit 1", [now]);
  if (here) { const at = { patient: here.patient_id, visit: here.id, office: here.office }; await addLine(db, doctor, at, { label: "ویزیت", toman: 800_000 }); await addLine(db, doctor, at, { item: "botox-area", toman: null }); }
  await addLine(db, doctor, { patient: patient(3), visit: null, office: "karaj" }, { item: "meso-lightening", toman: null }); await discount(db, assistant, { patient: patient(3), visit: null, office: "karaj" }, { percent: 25, why: "بیمار قدیمی، چهارمین جلسه" });
  await addExpense(db, tehran, { office: "tehran", day: now, kind: "device", label: "تعمیر چراغ معاینه", payee: "تعمیرگاه نمونه", toman: 2_800_000 });
  await take(db, assistant, { patient: patient(1), visit: null, office: "karaj" }, [{ method: "card", toman: 1_500_000, ref: "99120456" }], { day: karaj.at(-1) });
  await shutMonth(db, doctor, addPersianMonths(first, -2));
}
