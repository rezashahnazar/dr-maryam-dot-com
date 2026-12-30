/**
 * Two people at the same moment, on a real Postgres with real connections side by side:
 *   RACE_DATABASE_URL=postgres://postgres@127.0.0.1:55432/dm_money pnpm vitest run tests/races-money.test.ts
 * The database inside this process has one connection and cannot show a race, so without an address these are left out.
 */
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { START } from "@/content/club";
import { accounts, closeTills, tillOf } from "@/lib/accounts";
import { importBank, planBank } from "@/lib/bank";
import { events, owedBy } from "@/lib/books";
import { cardsIn, giveCredit, join, makeCards, memberOf, sellGift, useGift } from "@/lib/club";
import { addDays, addPersianMonths, latinDigits, persianMonth, shortDay, today } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { agree } from "@/lib/instalments";
import { applyMigrations } from "@/lib/migrate";
import { addExpense, addLine, answerMoney, closeOf, discount, moneyAsks, refund, take, takings, voidLine } from "@/lib/money";
import { shutMonth } from "@/lib/monthpack";
import { readSheet } from "@/lib/sheets";
import type { Staff } from "@/lib/staff";

const url = process.env.RACE_DATABASE_URL, M = 1_000_000;
describe.skipIf(!url)("two people at the same moment", () => {
  let pool: pg.Pool, db: Db, doctor: Staff, a: Staff, b: Staff, n = 0;
  const person = async () => (await one<{ id: string }>(db, "insert into clinic.patients (name, mobile, office) values ($1, $2, 'karaj') returning id", ["بیمار نمونه", `0912${String(1000000 + ++n)}`]))!.id;
  const at = (patient: string) => ({ patient, visit: null, office: "karaj" }), all = (list: Promise<unknown>[]) => Promise.allSettled(list), good = (r: PromiseSettledResult<unknown>[]) => r.filter((x) => x.status === "fulfilled").length;
  /** Nothing may end in a circle of people waiting for each other, or in anything but a polite refusal. */
  const polite = (r: PromiseSettledResult<unknown>[]) => { for (const x of r) if (x.status === "rejected") expect((x.reason as Error).constructor.name, (x.reason as Error).message).toMatch(/Refused|Twice/); };
  beforeAll(async () => {
    process.env.CLINICAL_RECORDS = "on"; pool = new pg.Pool({ connectionString: url, max: 16 }); db = pool as unknown as Db;
    await db.query("drop schema if exists clinic cascade"); const c = await db.connect(); try { await applyMigrations(c); } finally { c.release(); }
    const add = async (name: string, mobile: string, role: Staff["role"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ($1, $2, $3, '{karaj,tehran}', 'x') returning id", [name, mobile, role]))!.id, name, role, offices: ["karaj", "tehran"] });
    doctor = await add("دکتر آزمایشی", "09120000001", "doctor"); a = await add("نگار نمونه", "09120000002", "assistant"); b = await add("مهسا نمونه", "09120000003", "assistant");
    await db.query("insert into clinic.settings (key, value) values ('club', $1)", [JSON.stringify({ ...START, on: true, opens: 0, share: 100 })]);
  }, 60_000);
  afterAll(() => pool?.end());

  it("take the same money: it is written once, whoever was first", async () => {
    for (let i = 0; i < 25; i++) { const p = await person(); await addLine(db, doctor, at(p), { label: "کار", toman: 2 * M }); const r = await all([a, b, doctor].map((s, k) => take(db, s, at(p), [{ method: (["pos", "cash", "pos"] as const)[k]!, toman: 2 * M }], { again: false }))); polite(r); expect(good(r)).toBe(1); expect(await owedBy(db, p)).toBe(0); }
  });
  it("take different money at once: every receipt has its own number, and those that failed leave no gap", async () => {
    const people = await Promise.all(Array.from({ length: 40 }, person)), before = (await one<{ n: number }>(db, "select count(*)::int as n from clinic.receipts"))!.n;
    const r = await all(people.map((p, i) => take(db, i % 2 ? a : b, at(p), i % 5 === 4 ? [{ method: "pos", toman: M }, { method: "credit", toman: M }] : [{ method: "pos", toman: M }]))); polite(r); expect(good(r)).toBe(32);
    const nos = (await many<{ n: number }>(db, "select n from clinic.receipts where office = 'karaj' order by n")).map((x) => x.n); expect(nos).toEqual(Array.from({ length: before + 32 }, (_, i) => i + 1));
  });
  it("sell or use one gift card: one of them has it", async () => {
    const cards = await cardsIn(db, await makeCards(db, doctor, { kind: "gift", design: "wine", n: 8, note: "" }));
    for (const c of cards) { const buyer = await person(), sold = await all([a, b].map((s) => sellGift(db, s, { raw: c.code, buyer, toman: 2 * M, method: "pos", office: "karaj" }))); polite(sold); expect(good(sold)).toBe(1); const two = await Promise.all([person(), person()]); for (const p of two) await join(db, doctor, p, { news: false }); const used = await all(two.map((p) => useGift(db, a, c.code, p))); polite(used); expect(good(used)).toBe(1); expect((await Promise.all(two.map(async (p) => (await memberOf(db, p))!.ready))).sort((x, y) => x - y)).toEqual([0, 2 * M]); }
  });
  it("pay from the same credit: it is spent once", async () => {
    for (let i = 0; i < 10; i++) { const p = await person(); await join(db, doctor, p, { news: false }); await giveCredit(db, doctor, p, M, "هدیه"); await addLine(db, doctor, at(p), { label: "کار", toman: 5 * M }); const r = await all([a, b, a].map((s) => take(db, s, at(p), [{ method: "credit", toman: M }]))); polite(r); expect(good(r)).toBe(1); expect((await memberOf(db, p))!.ready).toBe(0); }
  });
  it("give the same payment back: never more than was paid", async () => {
    for (let i = 0; i < 10; i++) { const p = await person(), { payments: [id] } = await take(db, a, at(p), [{ method: "pos", toman: 5 * M }]), r = await all([3, 3, 2, 2].map((k) => refund(db, doctor, { payment: id!, toman: k * M, why: "برگشت" }))); polite(r); const back = -(await one<{ n: number }>(db, "select sum(toman)::bigint as n from clinic.payments where refund_of = $1", [id]))!.n; expect(back).toBeGreaterThan(0); expect(back).toBeLessThanOrEqual(5 * M); }
  });
  it("cross out and give back the same payment: one of the two happens", async () => {
    for (let i = 0; i < 10; i++) { const p = await person(), { payments: [id] } = await take(db, a, at(p), [{ method: "pos", toman: M }]), r = await all([voidLine(db, doctor, "payments", id!, "اشتباه"), refund(db, doctor, { payment: id!, toman: M, why: "برگشت" })]); polite(r); expect(good(r)).toBe(1); expect(await owedBy(db, p)).toBe(0); }
  });
  it("say yes twice, or agree on instalments twice: it is done once", async () => {
    for (let i = 0; i < 8; i++) {
      const p = await person(); await addLine(db, doctor, at(p), { label: "کار", toman: 10 * M }); await discount(db, a, at(p), { percent: 50, why: "همکار" }); const ask = (await moneyAsks(db, doctor)).at(-1)!, r = await all([1, 2, 3].map(() => answerMoney(db, doctor, ask.id, true))); polite(r); expect(good(r)).toBe(1); expect(await owedBy(db, p)).toBe(5 * M);
      const deals = await all([a, b].map((s) => agree(db, s, { patient: p, visit: null, office: "karaj", parts: [{ due: addDays(today(), 10), toman: 5 * M }] }))); polite(deals); expect(good(deals)).toBe(1);
    }
  });
  it("close a day while money is being taken: every payment is either in the count or refused, and what the doctor adds after it is told", async () => {
    for (let i = 1; i <= 12; i++) {
      const day = addDays(today(), -i), people = await Promise.all(Array.from({ length: 10 }, person)), before = (await takings(db, "karaj", day)).pos; expect(before).toBe(0);
      const pays = people.map((p, k) => take(db, k === 9 ? doctor : k % 2 ? a : b, at(p), [{ method: "pos", toman: M + k }], { day })), shut = closeTills(db, a, "karaj", day, (ts) => ts.map((t) => ({ account: t.id, counted: t.expected })), ""), r = await all([...pays.slice(0, 5), shut, ...pays.slice(5)]); polite(r);
      const close = (await closeOf(db, "karaj", day))!, now = (await takings(db, "karaj", day)).pos, late = (await events(db, ["karaj"])).filter((e) => e.kind === "late" && e.day === day).reduce((n, e) => n + e.toman!, 0); expect(close.expected.pos + late, `day ${i}`).toBe(now); expect(late === 0 || late === M + 9).toBe(true);
    }
  });
  it("close a month while someone writes in it: what was written down is what was closed", async () => {
    let first = addPersianMonths(persianMonth(today())[0], -2);
    for (let i = 0; i < 4; i++, first = addPersianMonths(first, -1)) {
      const inside = addDays(first, 5), people = await Promise.all(Array.from({ length: 12 }, person)), writes = people.flatMap((p, k) => [take(db, doctor, at(p), [{ method: "pos", toman: M + k }], { day: inside }), addExpense(db, doctor, { office: "karaj", day: inside, kind: "other", label: "x", toman: 1000 + k })]), r = await all([...writes.slice(0, 12), shutMonth(db, doctor, first), ...writes.slice(12)]); polite(r);
      const m = (await one<{ numbers: { income: number; spent: number } }>(db, "select numbers from clinic.month_closes where first = $1", [first]))!.numbers, paid = (await one<{ n: number }>(db, "select coalesce(sum(toman), 0)::bigint as n from clinic.payments where day = $1", [inside]))!.n, spent = (await one<{ n: number }>(db, "select coalesce(sum(toman), 0)::bigint as n from clinic.expenses where day = $1", [inside]))!.n; expect([m.income, m.spent]).toEqual([paid, spent]);
    }
  });
  it("read the same bank file at once: every line stands once, and every payment has one line", async () => {
    const day = addDays(today(), -20), acc = (await accounts(db, ["karaj"])).find((x) => x.id === tillOf("karaj", "pos"))!, people = await Promise.all(Array.from({ length: 6 }, person)); for (const [k, p] of people.entries()) await take(db, doctor, at(p), [{ method: "pos", toman: 7 * M + k }], { day });
    const grid = readSheet(Buffer.from(["تاریخ,مبلغ (ریال),شماره پیگیری", ...people.map((_, k) => `${latinDigits(shortDay(day))},${(7 * M + k) * 10},${k + 100}`)].join("\n"))), { map } = planBank(grid, acc), r = await all([1, 2, 3].map(() => importBank(db, doctor, { account: acc.id, grid, map, name: "a", hash: "h" }))); polite(r); expect(good(r)).toBe(3);
    expect((await one<{ n: number }>(db, "select count(*)::int as n from clinic.bank_lines where day = $1", [day]))!.n).toBe(6); expect((await one<{ n: number }>(db, "select count(*)::int as n from clinic.matches where void_at is null and line_id in (select id from clinic.bank_lines where day = $1)", [day]))!.n).toBe(6); expect((await one<{ n: number }>(db, "select count(*)::int as n from clinic.imports where kind = 'bank'"))!.n).toBe(1);
  });
  it("do everything at once, and nobody waits in a circle", async () => {
    const people = await Promise.all(Array.from({ length: 6 }, person)); for (const p of people) await addLine(db, doctor, at(p), { label: "کار", toman: 50 * M });
    const work = Array.from({ length: 120 }, (_, i) => { const p = people[i % 6]!, s = i % 3 ? a : doctor; return i % 6 === 0 ? closeTills(db, doctor, "karaj", today(), (ts) => ts.map((t) => ({ account: t.id, counted: t.expected })), "") : i % 6 === 1 ? discount(db, s, at(p), { toman: 1000 + i, why: "دوست" }) : i % 6 === 2 ? addExpense(db, doctor, { office: "karaj", day: today(), kind: "other", label: "x", toman: 1000 + i }) : take(db, doctor, at(p), [{ method: "cash", toman: 10_000 + i }, { method: "pos", toman: 20_000 + i }]); }), r = await all(work); polite(r); expect(good(r)).toBeGreaterThan(90);
    const nos = (await many<{ n: number }>(db, "select n from clinic.receipts where office = 'karaj' and year = (select max(year) from clinic.receipts) order by n")).map((x) => x.n); expect(nos).toEqual(Array.from({ length: nos.length }, (_, i) => i + 1));
  }, 60_000);
});
