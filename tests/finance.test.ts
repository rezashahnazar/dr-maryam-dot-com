/** The money of the clinic: bills, receipts, instalments, drawers, the bank, what comes in and what goes out of the app. */
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { START } from "@/content/club";
import { NEUTRAL } from "@/content/money";
import { accounts, boxOf, dayTills, differences, inHand, saveAccount, tillOf, transfer, closeTills, voidTransfer } from "@/lib/accounts";
import { explain, importBank, left, matchByHand, notInBank, planBank, readBank, reasonText, restAside, settleLine } from "@/lib/bank";
import { events, finance, mustBeOpen, owedBy, part, saveFinance } from "@/lib/books";
import { recordTreatment, voidTreatment } from "@/lib/care";
import { join, memberOf } from "@/lib/club";
import { addDays, addPersianMonths, fromPersian, latinDigits, persianMonth, persianParts, shortDay, today } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { ahead, budgets, earnings, hands, home, months, owing, readFilter, rowsOf } from "@/lib/finance";
import { importRows, plan, readRows, template, undoImport } from "@/lib/imports";
import { agree, agreementOf, endAgreement, evenParts, remindOf, reminder } from "@/lib/instalments";
import { applyMigrations } from "@/lib/migrate";
import { addExpense, addLine, addPayment, answerMoney, billOf, changeWay, closeOf, discount, expensesIn, ledger, moneyAsks, refund, take, Twice, undoTake, voidLine } from "@/lib/money";
import { accountantPack, journal, looseIn, moneyMorning, moneyNeeds, monthWaiting, sendPack, sheetsFor, shutMonth } from "@/lib/monthpack";
import { factsOf, monthWords, readWords } from "@/lib/monthwords";
import { addPaper, draftPaper, readDraft, readPaper } from "@/lib/papers";
import { savePrices } from "@/lib/pricebook";
import { fileName, mailReceipt, openReceipt, receiptOf, receiptsFor, share, sharedBy } from "@/lib/receipts";
import { receiptFile } from "@/lib/receiptpage";
import { Refused } from "@/lib/refused";
import { csv, readSheet, readSum, risky, xlsx } from "@/lib/sheets";
import type { Staff } from "@/lib/staff";
import { receive, addProduct, priceBatch } from "@/lib/stock";
import { carryOut, prepare } from "@/lib/prepare";
import { readClock, readDay, toToman } from "@/lib/tables";
import { toolsHere } from "@/lib/tools";
import { widthOf, words } from "@/lib/typeset";
import { Veil } from "@/lib/veil";
import { canShow, draw, shapes } from "@/lib/views";

const M = 1_000_000, XLSX = readFileSync("tests/files/bank.xlsx");
let db: Db & { close(): Promise<void> }, doctor: Staff, desk: Staff, other: Staff, admin: Staff, n = 0;
const person = async (name = `بیمار ${"ابپتثجچحخد"[n % 10]}لف`) => { n++; return (await one<{ id: string }>(db, "insert into clinic.patients (name, mobile, office, email) values ($1, $2, 'karaj', $3) returning id", [name, `0912${String(1000000 + n)}`, `p${n}@example.com`]))!.id; };
const visit = async (p: string, o: { status?: string; day?: string; office?: string } = {}) => (await one<{ id: string }>(db, "insert into clinic.visits (code, office, day, clock, name, mobile, patient_id, status, source) select left(gen_random_uuid()::text, 13), $4, $2, '15:00', name, mobile, id, $3, 'phone' from clinic.patients where id = $1 returning id", [p, o.day ?? today(), o.status ?? "arrived", o.office ?? "karaj"]))!.id;
const at = (patient: string, visit: string | null = null, office = "karaj") => ({ patient, visit, office });
const bill = (p: string, toman: number, v: string | null = null) => addLine(db, doctor, at(p, v), { label: "کار", toman });
const pay = (p: string, method: "pos" | "card" | "cash" | "credit", toman: number, o: { v?: string | null; s?: Staff; day?: string; ref?: string } = {}) => take(db, o.s ?? desk, at(p, o.v ?? null), [{ method, toman, ref: o.ref }], { day: o.day });
const lineOf = async (id: string) => (await one<{ toman: number; method: string; void_at: Date | null; receipt_id: string | null; at: Date }>(db, "select toman, method, void_at, receipt_id, at from clinic.payments where id = $1", [id]))!;
/** The clock of the database is moved back, for what has a time limit. */
const older = async (table: string, id: string, mins: number) => { await db.query(`alter table clinic.${table} disable trigger user`); await db.query(`update clinic.${table} set at = at - make_interval(mins => $2) where id = $1`, [id, mins]); await db.query(`alter table clinic.${table} enable trigger user`); };
const lastMonth = () => addPersianMonths(persianMonth(today())[0], -1);

describe("the books of the clinic", () => {
  beforeAll(() => { process.env.CLINICAL_RECORDS = "on"; });
  beforeEach(async () => {
    for (const k of ["RESEND_API_KEY", "MAIL_FROM", "OPENROUTER_API_KEY", "CLINIC_HUB"]) delete process.env[k];
    db = await embeddedDb(); await applyMigrations(db);
    const add = async (name: string, mobile: string, role: Staff["role"], offices: Staff["offices"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ($1, $2, $3, $4, 'x') returning id", [name, mobile, role, offices]))!.id, name, role, offices });
    doctor = await add("دکتر آزمایشی", "09120000001", "doctor", ["karaj", "tehran"]); desk = await add("نگار نمونه", "09120000002", "assistant", ["karaj"]); other = await add("مهسا نمونه", "09120000003", "assistant", ["tehran"]); admin = await add("مدیر آزمایشی", "09120000004", "admin", ["karaj", "tehran"]);
  }, 60_000);
  afterEach(async () => { vi.unstubAllGlobals(); await db.close(); });

  describe("a bill", () => {
    it("takes its lines from the price list, with a quantity, and an assistant cannot go under the list", async () => {
      await savePrices(db, doctor, { "botox-area": [2000, 2500] }); const p = await person(), v = await visit(p);
      await addLine(db, desk, at(p, v), { item: "botox-area", qty: 2, toman: null }); await addLine(db, desk, at(p, v), { label: "ویزیت", toman: 500_000 });
      expect(await billOf(db, p, v)).toMatchObject({ gross: 4_500_000, off: 0, net: 4_500_000, lines: [{ label: "بوتاکس یک ناحیه", qty: 2, toman: 4 * M }, { label: "ویزیت" }] });
      await expect(addLine(db, desk, at(p, v), { item: "botox-area", toman: 1 * M })).rejects.toThrow("تخفیف"); await addLine(db, doctor, at(p, v), { item: "botox-area", toman: 1 * M });
      for (const bad of [{ label: "کار", toman: 0 }, { label: "کار", toman: 1.5 }, { label: "", toman: 5 }, { label: "کار", toman: 5, qty: 0 }, { label: "کار", toman: 5e12 }]) await expect(addLine(db, doctor, at(p, v), bad), JSON.stringify(bad)).rejects.toBeInstanceOf(Refused);
      await expect(addLine(db, other, at(p, null, "karaj"), { label: "کار", toman: 5000 })).rejects.toBeInstanceOf(Refused);
    });
    it("goes down by a discount with a reason, up to the share the doctor allows, however it is cut up", async () => {
      const p = await person(), v = await visit(p); await bill(p, 10 * M, v); const off = (s: Staff, x: { toman?: number; percent?: number }, why = "مشتری قدیمی") => discount(db, s, at(p, v), { ...x, why });
      await expect(off(desk, { percent: 5 }, "")).rejects.toThrow("دلیل"); expect(await off(desk, { percent: 6 })).toMatchObject({ asked: false, toman: 600_000 }); expect(await owedBy(db, p)).toBe(9_400_000);
      // Four percent more is the limit; one more toman waits for her.
      expect(await off(desk, { toman: 400_001 })).toMatchObject({ asked: true }); expect(await owedBy(db, p)).toBe(9_400_000); await expect(off(desk, { toman: 400_001 }), "the same request once").rejects.toThrow("منتظر"); expect(await off(desk, { toman: 400_000 })).toMatchObject({ asked: false });
      await expect(off(doctor, { toman: 9_000_001 })).rejects.toThrow("حداکثر"); expect(await off(doctor, { toman: 2 * M })).toMatchObject({ asked: false }); expect((await billOf(db, p, v)).net).toBe(7 * M);
      await saveFinance(db, doctor, { discount: { assistant: 0, admin: 0 } }); expect(await off(desk, { toman: 1000 })).toMatchObject({ asked: true }); await expect(saveFinance(db, admin, { petty: 1 })).rejects.toBeInstanceOf(Refused);
    });
    it("waits for the doctor's yes once: a second yes, or a yes from someone else, changes nothing", async () => {
      const p = await person(), v = await visit(p); await bill(p, 10 * M, v); await discount(db, desk, at(p, v), { percent: 40, why: "همکار" }); const [ask] = await moneyAsks(db, doctor); expect(ask).toMatchObject({ kind: "discount", toman: 4 * M, by: desk.name }); expect((await moneyNeeds(db, doctor)).map((x) => x.key)).toContain("money-asks"); expect((await moneyNeeds(db, desk)).map((x) => x.key)).not.toContain("money-asks");
      for (const s of [desk, admin]) await expect(answerMoney(db, s, ask!.id, true)).rejects.toThrow("پزشک"); const both = await Promise.allSettled([answerMoney(db, doctor, ask!.id, true), answerMoney(db, doctor, ask!.id, true)]);
      expect(both.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]); expect(await owedBy(db, p)).toBe(6 * M); expect(await one(db, "select staff_id, approved_by from clinic.charges where kind = 'discount'")).toEqual({ staff_id: desk.id, approved_by: doctor.id });
      await discount(db, desk, at(p, v), { percent: 50, why: "دوباره" }); const [two] = await moneyAsks(db, doctor); await answerMoney(db, doctor, two!.id, false); expect(await owedBy(db, p)).toBe(6 * M); expect(await moneyAsks(db, doctor)).toEqual([]);
    });
  });

  describe("a receipt", () => {
    it("is one for one payment in several ways, and its number runs without a gap for each office and year", async () => {
      const p = await person(), v = await visit(p), year = latinDigits(shortDay(today())).slice(0, 4); await bill(p, 9 * M, v);
      const a = await take(db, desk, at(p, v), [{ method: "pos", toman: 5 * M, ref: "483920" }, { method: "cash", toman: 3 * M }]); expect([latinDigits(a.no!), a.owed, a.payments.length]).toEqual([`${year}/1`, 1 * M, 2]);
      await expect(take(db, desk, at(p, v), [{ method: "credit", toman: 500_000 }]), "it takes no number when it fails").rejects.toBeInstanceOf(Refused);
      const b = await pay(p, "pos", 500_000), t = await take(db, other, at(await person(), null, "tehran"), [{ method: "pos", toman: 1 * M }]).catch((e) => e as Error); expect(latinDigits(b.no!)).toBe(`${year}/2`); expect(t).toBeInstanceOf(Refused);
      const q = await take(db, doctor, at(p, null, "tehran"), [{ method: "pos", toman: 1 * M }]); expect(latinDigits(q.no!), "each office counts for itself").toBe(`${year}/1`);
      await voidLine(db, doctor, "payments", b.payments[0]!, "اشتباه"); expect((await receiptOf(db, b.receipt!))!.state).toBe("void"); expect(latinDigits((await pay(p, "pos", 100_000)).no!), "a number that was given is not given again").toBe(`${year}/3`);
      await expect(db.query("delete from clinic.receipts")).rejects.toThrow("never"); await expect(db.query("update clinic.receipts set toman = 1")).rejects.toThrow("never");
    });
    it("counts apart on an office computer, so two copies that were separated never give one number twice", async () => {
      const p = await person(); await pay(p, "pos", 1 * M); process.env.CLINIC_HUB = "1"; await db.query("insert into clinic.settings (key, value) values ('hub', '{\"office\":\"karaj\"}')");
      const year = latinDigits(shortDay(today())).slice(0, 4), a = await pay(p, "pos", 2 * M), b = await pay(p, "pos", 3 * M); expect([a, b].map((x) => latinDigits(x.no!))).toEqual([`${year}/ک1`, `${year}/ک2`]); delete process.env.CLINIC_HUB; expect(latinDigits((await pay(p, "pos", 4 * M)).no!)).toBe(`${year}/2`);
    });
    it("names no treatment unless the patient asks, and says what became of it", async () => {
      const p = await person("سارا رستگار"), v = await visit(p); await recordTreatment(db, doctor, { patient: p, visit: v, office: "karaj", item: "botox-face", batch: null, amount: null, unit: null, areas: [], photo: null, points: [], note: "", toman: 8 * M, review: null, repeat: null }); await addLine(db, desk, at(p, v), { label: "ویزیت", toman: 500_000 }); await discount(db, doctor, at(p, v), { toman: 500_000, why: "دوست" });
      const a = await take(db, desk, at(p, v), [{ method: "pos", toman: 5 * M }, { method: "card", toman: 2 * M }]), r = (await receiptOf(db, a.receipt!))!; expect(r.lines).toEqual([{ label: "ویزیت", qty: 1, toman: 500_000 }, { label: NEUTRAL, qty: 1, toman: 8 * M }, { label: "تخفیف", qty: 1, toman: -500_000 }]); expect([r.total, r.owed, r.state]).toEqual([7 * M, 1 * M, "good"]);
      expect(JSON.stringify(r)).not.toMatch(/بوتاکس/); expect(JSON.stringify(await receiptOf(db, a.receipt!, true))).toMatch(/بوتاکس/); expect(fileName(r)).toMatch(/^receipt-\d{4}-1$/); const file = receiptFile(r); expect(file.subarray(0, 5).toString()).toBe("%PDF-"); expect(file.toString("latin1")).not.toMatch(/botox|سارا/);
      await voidLine(db, doctor, "payments", a.payments[1]!, "اشتباه"); expect((await receiptOf(db, a.receipt!))!).toMatchObject({ state: "changed", total: 5 * M });
      expect(await receiptsFor(db, p, ["karaj"])).toMatchObject([{ toman: 5 * M, void: false }]); await expect(openReceipt(db, other, a.receipt!)).rejects.toThrow("پیدا نشد");
    });
    it("goes by email with a private link that ends, and says nothing in its title about why", async () => {
      const p = await person(), a = await pay(p, "pos", 1 * M); await expect(mailReceipt(db, desk, a.receipt!)).rejects.toThrow("ایمیل"); Object.assign(process.env, { RESEND_API_KEY: "k", MAIL_FROM: "a@example.com" }); await mailReceipt(db, desk, a.receipt!);
      const l = (await one<{ subject: string; body: string; visit_id: string | null }>(db, "select subject, body, visit_id from clinic.outbox"))!; expect(l.subject).not.toMatch(/درمان|بوتاکس/); expect(l.visit_id).toBeNull(); const token = /paper\/([\w-]{43})/.exec(l.body)![1]!;
      expect(await sharedBy(db, token)).toMatchObject({ kind: "receipt", ref: a.receipt }); expect(await sharedBy(db, "x".repeat(43))).toBeUndefined(); await db.query("update clinic.shares set until = now() - interval '1 second'"); expect(await sharedBy(db, token)).toBeUndefined();
    });
  });

  describe("taking money", () => {
    it("asks before the same money is taken twice within minutes, and believes the person who says so", async () => {
      const p = await person(); await take(db, desk, at(p), [{ method: "pos", toman: 2 * M }], { again: false }); await expect(take(db, doctor, at(p), [{ method: "cash", toman: 2 * M }], { again: false })).rejects.toBeInstanceOf(Twice); expect(await owedBy(db, p)).toBe(-2 * M);
      await take(db, desk, at(p), [{ method: "pos", toman: 3 * M }], { again: false }); await take(db, desk, at(p), [{ method: "pos", toman: 2 * M }], { again: true }); expect(await owedBy(db, p)).toBe(-7 * M);
    });
    it("can be taken back at once by whoever wrote it, for three minutes, with everything it caused", async () => {
      await db.query("insert into clinic.settings (key, value) values ('club', $1)", [JSON.stringify({ ...START, on: true, opens: 0, rates: { ...START.rates, other: 3 } })]); const p = await person(); await join(db, doctor, p, { news: false }); await bill(p, 10 * M); const a = await take(db, desk, at(p), [{ method: "pos", toman: 6 * M }, { method: "cash", toman: 4 * M }]); expect(a.earned).toBeGreaterThan(0); expect((await memberOf(db, p))!.ready).toBe(a.earned);
      await expect(undoTake(db, doctor, a.receipt!)).rejects.toThrow("فرصت"); await undoTake(db, desk, a.receipt!); expect([await owedBy(db, p), (await memberOf(db, p))!.ready]).toEqual([10 * M, 0]); await expect(undoTake(db, desk, a.receipt!)).rejects.toThrow("قبلاً");
      const b = await pay(p, "pos", 1 * M); await older("payments", b.payments[0]!, 4); await expect(undoTake(db, desk, b.receipt!)).rejects.toThrow("فرصت"); await expect(voidLine(db, desk, "payments", b.payments[0]!, "اشتباه")).rejects.toThrow("پزشک");
      expect((await hands(db, ["karaj"], today(), today())).find((h) => h.id === desk.id)).toMatchObject({ took: 1, undone: 2, voids: 0 });
    });
    it("may come before the visit, and waits there as money that is owed back", async () => {
      const p = await person(), v = await visit(p, { status: "confirmed", day: addDays(today(), 3) }); await pay(p, "card", 1 * M, { v, ref: "۱۲۳۴۵۶" }); expect(await owedBy(db, p)).toBe(-1 * M); expect((await receiptOf(db, (await receiptsFor(db, p, ["karaj"]))[0]!.id))!.lines).toEqual([]);
      await db.query("update clinic.visits set status = 'cancelled' where id = $1", [v]); await moneyMorning(db); await moneyMorning(db); expect((await events(db, ["karaj"])).filter((e) => e.kind === "deposit")).toMatchObject([{ toman: 1 * M, link: `/clinic/patients/${p}` }]);
    });
    it("goes back only for the payment it was, never more than that, and is not owed again", async () => {
      const p = await person(), v = await visit(p); await bill(p, 5 * M, v); const { payments: [id] } = await pay(p, "pos", 5 * M, { v });
      await expect(refund(db, doctor, { payment: id!, toman: 5 * M + 1, why: "انجام نشد" })).rejects.toThrow("حداکثر"); await expect(refund(db, doctor, { payment: id!, toman: 1 * M, why: "" })).rejects.toThrow("دلیل"); await refund(db, doctor, { payment: id!, toman: 2 * M, why: "راضی نبود" });
      expect([await owedBy(db, p), (await billOf(db, p, v)).net]).toEqual([0, 3 * M]); expect((await ledger(db, p, ["karaj"])).find((l) => l.id === id)!.back).toBe(3 * M); await refund(db, doctor, { payment: id!, toman: 3 * M, method: "cash", why: "بقیه هم", bill: false }); expect(await owedBy(db, p), "this time it is still to be paid").toBe(3 * M);
      await expect(refund(db, doctor, { payment: id!, toman: 1, why: "باز هم" })).rejects.toThrow("نمانده"); await expect(voidLine(db, doctor, "payments", id!, "اشتباه")).rejects.toThrow("برگشت"); expect((await events(db, ["karaj"])).filter((e) => e.kind === "refund")).toHaveLength(2);
    });
    it("goes back through an assistant only after the doctor's yes", async () => {
      const p = await person(); await bill(p, 5 * M); const { payments: [id] } = await pay(p, "pos", 5 * M); expect(await refund(db, desk, { payment: id!, toman: 1 * M, why: "اضافه گرفته شد" })).toEqual({ asked: true }); expect(await owedBy(db, p)).toBe(0); await answerMoney(db, doctor, (await moneyAsks(db, doctor))[0]!.id, true);
      expect(await one(db, "select toman, method, staff_id from clinic.payments where refund_of = $1", [id])).toEqual({ toman: -1 * M, method: "pos", staff_id: desk.id }); expect(await owedBy(db, p)).toBe(0);
    });
    it("is put right when the way was wrong: same receipt, same hour, same credit", async () => {
      await db.query("insert into clinic.settings (key, value) values ('club', $1)", [JSON.stringify({ ...START, on: true, opens: 0, share: 100, rates: { ...START.rates, other: 3 } })]); const p = await person(); await join(db, doctor, p, { news: false }); await bill(p, 10 * M); const a = await pay(p, "cash", 10 * M), was = await lineOf(a.payments[0]!), had = (await memberOf(db, p))!.ready;
      await bill(p, 1 * M); await pay(p, "credit", 100_000); const next = await changeWay(db, desk, a.payments[0]!, tillOf("karaj", "pos")!), now = await lineOf(next); expect((await lineOf(a.payments[0]!)).void_at).toBeTruthy(); expect([now.method, now.toman, now.receipt_id, now.at]).toEqual(["pos", 10 * M, was.receipt_id, was.at]);
      expect((await memberOf(db, p))!.ready, "what was spent of the credit stays spent").toBe(had - 100_000); expect((await receiptOf(db, a.receipt!))!.total).toBe(10 * M); await expect(changeWay(db, desk, next, tillOf("tehran", "pos")!)).rejects.toThrow("این حساب"); await expect(changeWay(db, desk, next, boxOf("karaj"))).rejects.toBeInstanceOf(Refused);
    });
  });

  describe("instalments", () => {
    const on = (n: number) => addDays(today(), n);
    it("cut a debt into parts, the first of which takes what does not divide", () => {
      const parts = evenParts(10_000_000, 3, today()); expect(parts.map((p) => p.toman)).toEqual([3_334_000, 3_333_000, 3_333_000]); expect(parts.map((p) => p.due)).toEqual([0, 1, 2].map((k) => addPersianMonths(today(), k)));
    });
    it("are paid oldest first, by the money pressed for them or by any other, and know what is late", async () => {
      const p = await person(), v = await visit(p); await bill(p, 9 * M, v); await pay(p, "pos", 3 * M, { v }); await expect(agree(db, desk, { patient: p, visit: v, office: "karaj", parts: [{ due: on(5), toman: 7 * M }] })).rejects.toThrow("بیشتر");
      await agree(db, desk, { patient: p, visit: v, office: "karaj", parts: [{ due: on(10), toman: 3 * M }, { due: on(40), toman: 3 * M }] }); await expect(agree(db, desk, { patient: p, visit: v, office: "karaj", parts: [{ due: on(5), toman: 1 * M }] })).rejects.toThrow("باز");
      const a = (await agreementOf(db, p))!; expect(a.parts.map((x) => [x.left, x.late])).toEqual([[3 * M, false], [3 * M, false]]); expect((await agreementOf(db, p, on(11)))!.parts.map((x) => x.late)).toEqual([true, false]);
      // A new bill of today is paid first by ordinary money; the agreement gets only what is over.
      await bill(p, 1 * M); await pay(p, "cash", 2 * M); expect((await agreementOf(db, p))!.parts.map((x) => x.left)).toEqual([2 * M, 3 * M]); await take(db, desk, at(p, v), [{ method: "pos", toman: 2 * M }], { agreement: a.id }); expect((await agreementOf(db, p))!.parts.map((x) => x.left)).toEqual([0, 3 * M]);
      const [o] = await owing(db, doctor); expect(o).toMatchObject({ toman: 3 * M, due: 0 }); expect((await owing(db, doctor, on(41)))[0]!.due).toBe(3 * M); expect((await moneyNeeds(db, desk, on(41))).map((x) => x.key)).toContain("money-late");
    });
    it("open again when a payment is crossed out or goes back, and end with a reason", async () => {
      const p = await person(); await bill(p, 6 * M); await agree(db, desk, { patient: p, visit: null, office: "karaj", parts: [{ due: on(1), toman: 3 * M }, { due: on(31), toman: 3 * M }] }); const { payments: [id] } = await pay(p, "pos", 4 * M); expect((await agreementOf(db, p))!.left).toBe(2 * M);
      await refund(db, doctor, { payment: id!, toman: 1 * M, why: "اضافه بود", bill: false }); expect((await agreementOf(db, p))!.left).toBe(3 * M); const { payments: [two] } = await pay(p, "pos", 1 * M); await voidLine(db, doctor, "payments", two!, "اشتباه"); const a = (await agreementOf(db, p))!; expect(a.left).toBe(3 * M);
      await endAgreement(db, desk, a.id, "یک‌جا می‌دهد"); expect(await agreementOf(db, p)).toBeNull(); expect(await owedBy(db, p)).toBe(3 * M);
    });
    it("are asked for politely, without a word about treatment, and by email no more than once in three days", async () => {
      const p = await person("سارا رستگار"), text = reminder({ name: "سارا رستگار", office: "karaj", toman: 3 * M, due: today() }); expect(text).toContain((3 * M).toLocaleString("fa-IR")); expect(text).not.toMatch(/درمان|تزریق|بدهکار/);
      Object.assign(process.env, { RESEND_API_KEY: "k", MAIL_FROM: "a@example.com" }); await remindOf(db, desk, p, "mail", text); await expect(remindOf(db, desk, p, "mail", text)).rejects.toThrow("سه روز"); expect(await many(db, "select subject from clinic.outbox")).toEqual([{ subject: "یادآوری از مطب" }]);
    });
  });

  describe("the drawer", () => {
    const cash = async (day = today()) => (await dayTills(db, "karaj", day)).find((t) => t.kind === "cash")!, shut = (day: string, count: (t: { kind: string; expected: number }) => number, why = "", s = desk) => closeTills(db, s, "karaj", day, (ts) => ts.filter((t) => t.kind !== "box").map((t) => ({ account: t.id, counted: count(t), why })), "");
    it("begins with what was counted last, less what left it, and the day it was counted is not counted twice", async () => {
      const [d3, d2, d1] = [-3, -2, -1].map((k) => addDays(today(), k)) as [string, string, string], p = await person(); await saveAccount(db, doctor, { id: tillOf("karaj", "cash"), office: "karaj", kind: "cash", name: "صندوق کرج", opening: 500_000, opened: d3, active: true });
      await pay(p, "cash", 3 * M, { day: d3, s: doctor }); await pay(p, "pos", 9 * M, { day: d3, s: doctor }); expect(await cash(d3)).toMatchObject({ opening: 500_000, taken: 3 * M, expected: 3_500_000 });
      await expect(shut(d3, (t) => (t.kind === "cash" ? 3_400_000 : t.expected))).rejects.toThrow("دلیل"); await shut(d3, (t) => (t.kind === "cash" ? 3_400_000 : t.expected), "پول خرد"); expect(await closeOf(db, "karaj", d3)).toMatchObject({ expected: { pos: 9 * M, card: 0, cash: 3 * M }, counted: { pos: 9 * M, card: 0, cash: 2_900_000 } });
      await pay(p, "cash", 2 * M, { day: d2, s: doctor }); await transfer(db, desk, { from: tillOf("karaj", "cash"), to: tillOf("karaj", "card"), toman: 4 * M, day: d1, ref: "99" }); await addExpense(db, desk, { office: "karaj", day: d1, kind: "supplies", label: "چای", toman: 100_000 });
      expect(await cash(d1)).toMatchObject({ opening: 5_400_000, taken: 0, spent: 100_000, moved: -4 * M, expected: 1_300_000 }); await shut(d1, (t) => t.expected); expect(await cash()).toMatchObject({ opening: 1_300_000, expected: 1_300_000 });
      expect(await differences(db, ["karaj"], d3, today())).toMatchObject([{ day: d3, kind: "cash", expected: 3_500_000, counted: 3_400_000, why: "پول خرد", settled: false }]); expect((await events(db, ["karaj"])).map((e) => e.kind)).toContain("difference"); expect(await many(db, "select 1 from clinic.counts")).toHaveLength(2);
    });
    it("gives no more than is in it, and only the doctor moves money out of the bank", async () => {
      const p = await person(); await pay(p, "cash", 1 * M); await expect(transfer(db, desk, { from: tillOf("karaj", "cash"), to: null, toman: 2 * M })).rejects.toThrow("هست"); await expect(transfer(db, desk, { from: tillOf("karaj", "card"), to: null, toman: 1 })).rejects.toThrow("پزشک"); await expect(transfer(db, desk, { from: tillOf("tehran", "cash"), to: null, toman: 1 })).rejects.toBeInstanceOf(Refused);
      await transfer(db, desk, { from: tillOf("karaj", "cash"), to: null, toman: 1 * M, note: "دکتر برد" }); expect((await cash()).expected).toBe(0); const { id } = (await one<{ id: string }>(db, "select id from clinic.transfers"))!; await expect(voidTransfer(db, desk, id, "اشتباه")).rejects.toThrow("پزشک"); await voidTransfer(db, doctor, id, "اشتباه"); expect((await cash()).expected).toBe(1 * M);
    });
    it("has a small-cash box beside it, and spending above the limit waits for the doctor", async () => {
      await transfer(db, doctor, { from: null, to: boxOf("karaj"), toman: 2 * M }); const buy = (toman: number) => addExpense(db, desk, { office: "karaj", day: today(), kind: "supplies", label: "پنبه", toman }); expect(await buy(800_000)).toMatchObject({ asked: false }); expect(await buy(1_500_000)).toEqual({ asked: true });
      const [box] = (await inHand(db, ["karaj"])).filter((t) => t.kind === "box"); expect(box!.expected).toBe(1_200_000); await answerMoney(db, doctor, (await moneyAsks(db, doctor))[0]!.id, true); expect((await expensesIn(db, ["karaj"], today(), today(), false)).map((e) => [e.toman, e.account])).toEqual(expect.arrayContaining([[1_500_000, "صندوق کرج"], [800_000, "تنخواه کرج"]]));
      await expect(addExpense(db, desk, { office: "karaj", day: today(), kind: "supplies", label: "x", toman: 1000, account: tillOf("karaj", "card") })).rejects.toBeInstanceOf(Refused);
    });
    it("points at the entry that explains a difference", async () => {
      const p = await person("سارا رستگار"), q = await person("مینا صدر"), v = await visit(q); await pay(p, "cash", 2_500_000); await pay(p, "pos", 1 * M); await bill(q, 700_000, v);
      await shut(today(), (t) => (t.kind === "cash" ? 0 : t.kind === "pos" ? 3_500_000 : 700_000), "نمی‌دانم"); const why = await explain(db, "karaj", today()); expect(why.map((r) => [r.kind, r.name, r.toman])).toEqual([["way", "سارا رستگار", 2_500_000], ["unwritten", "مینا صدر", 700_000]]); expect(reasonText(why[0]!)).toMatch(/۲٬۵۰۰٬۰۰۰.*صندوق کرج.*کارت‌خوان کرج/);
      if (why[0]!.kind === "way") await changeWay(db, doctor, why[0]!.payment, why[0]!.account); expect((await explain(db, "karaj", today())).map((r) => r.kind), "that one is settled").toEqual(["unwritten"]); expect((await differences(db, ["karaj"], today(), today())).filter((d) => d.settled).map((d) => d.kind).sort()).toEqual(["cash", "pos"]);
    });
    it("asks no full card number and keeps one account of each kind open", async () => {
      await expect(saveAccount(db, doctor, { office: null, kind: "card", name: "6037 9911 2233 4455", opening: null, opened: null, active: true })).rejects.toThrow("چهار رقم"); await expect(saveAccount(db, doctor, { id: tillOf("karaj", "pos"), office: "karaj", kind: "pos", name: "کارت‌خوان", opening: null, opened: null, active: false })).rejects.toThrow("دست‌کم"); await expect(saveAccount(db, desk, { office: "karaj", kind: "pos", name: "دوم", opening: null, opened: null, active: true })).rejects.toThrow("پزشک");
      await saveAccount(db, doctor, { office: "karaj", kind: "pos", name: "کارت‌خوان دوم", opening: null, opened: null, active: true }); const two = (await accounts(db, ["karaj"])).find((a) => a.name === "کارت‌خوان دوم")!, p = await person(); await take(db, desk, at(p), [{ method: "pos", toman: 1 * M, account: two.id }]); await expect(take(db, desk, at(p), [{ method: "cash", toman: 1 * M, account: two.id }])).rejects.toThrow("این حساب"); expect((await dayTills(db, "karaj", today())).filter((t) => t.kind === "pos").map((t) => t.expected)).toEqual([0, 1 * M]);
    });
  });

  describe("a closed month", () => {
    const first = () => lastMonth(), inside = () => addDays(lastMonth(), 9);
    it("takes nothing more, not even past the app, and is put right by an entry of today that points back", async () => {
      const p = await person(), v = await visit(p, { day: inside() }); const { payments: [id] } = await pay(p, "pos", 4 * M, { day: inside(), s: doctor }); await db.query("insert into clinic.charges (patient_id, visit_id, office, day, label, toman, staff_id) values ($1, $2, 'karaj', $3, 'کار', 4000000, $4)", [p, v, inside(), doctor.id]); await addExpense(db, doctor, { office: "karaj", day: inside(), kind: "rent", label: "اجاره", toman: 1 * M });
      expect((await looseIn(db, first())).map((l) => l.text).join()).toMatch(/بسته نشده/); expect(await monthWaiting(db)).toBe(first()); await expect(shutMonth(db, admin, first())).rejects.toBeInstanceOf(Refused); await expect(shutMonth(db, doctor, persianMonth(today())[0])).rejects.toThrow("تمام نشده"); await shutMonth(db, doctor, first()); await expect(shutMonth(db, doctor, first())).rejects.toThrow("قبلاً"); expect(await monthWaiting(db)).toBeNull();
      await expect(pay(p, "pos", 1 * M, { day: inside(), s: doctor })).rejects.toThrow("بسته"); await expect(addExpense(db, doctor, { office: "karaj", day: inside(), kind: "rent", label: "x", toman: 5000 })).rejects.toThrow("بسته"); await expect(mustBeOpen(db, inside())).rejects.toThrow("بسته");
      await expect(db.query("insert into clinic.payments (patient_id, office, day, method, toman) values ($1, 'karaj', $2, 'pos', 5)", [p, inside()])).rejects.toThrow("closed"); await expect(db.query("update clinic.payments set void_at = now() where id = $1", [id])).rejects.toThrow("closed");
      await voidLine(db, doctor, "payments", id!, "اشتباه بود"); expect(await one(db, "select toman, day, corrects from clinic.payments where toman < 0")).toEqual({ toman: -4 * M, day: today(), corrects: id }); expect((await lineOf(id!)).void_at).toBeNull(); await expect(voidLine(db, doctor, "payments", id!, "باز هم")).rejects.toThrow("قبلاً اصلاح");
      const rent = (await expensesIn(db, ["karaj"], inside(), inside(), true))[0]!; await voidLine(db, doctor, "expenses", rent.id, "اشتباه"); expect((await expensesIn(db, ["karaj"], today(), today(), true))[0]).toMatchObject({ toman: -1 * M, label: "اصلاح: اجاره" }); expect(await owedBy(db, p)).toBe(4 * M);
    });
    it("lets a treatment in it still be crossed out, with its bill taken back today", async () => {
      const p = await person(), t = await recordTreatment(db, doctor, { patient: p, visit: null, office: "karaj", item: "botox-face", batch: null, amount: null, unit: null, areas: [], photo: null, points: [], note: "", toman: 3 * M, review: null, repeat: null }, inside()); await shutMonth(db, doctor, first()); await voidTreatment(db, doctor, t, "بیمار اشتباه"); expect(await owedBy(db, p)).toBe(0); expect(await one(db, "select day, toman, kind from clinic.charges where corrects is not null")).toEqual({ day: today(), toman: -3 * M, kind: "fix" });
    });
    it("moves a payment of it to another account with two entries of today", async () => {
      const p = await person(), { payments: [id] } = await pay(p, "cash", 2 * M, { day: inside(), s: doctor }); await shutMonth(db, doctor, first()); await changeWay(db, doctor, id!, tillOf("karaj", "pos")!); expect(await many(db, "select method, toman, day from clinic.payments where corrects = $1 order by toman", [id])).toEqual([{ method: "cash", toman: -2 * M, day: today() }, { method: "pos", toman: 2 * M, day: today() }]); expect(await owedBy(db, p)).toBe(-2 * M);
    });
    it("goes to the accountant by a link that ends, without a name or a treatment in it", async () => {
      const p = await person("سارا رستگار"); await recordTreatment(db, doctor, { patient: p, visit: null, office: "karaj", item: "botox-face", batch: null, amount: null, unit: null, areas: [], photo: null, points: [], note: "", toman: 3 * M, review: null, repeat: null }, inside()); await pay(p, "pos", 3 * M, { day: inside(), s: doctor }); await expect(sendPack(db, doctor, first())).rejects.toThrow("ببندید"); await shutMonth(db, doctor, first());
      const all = JSON.stringify(await accountantPack(db, first())); expect(all).toContain("3000000"); expect(all).not.toMatch(/سارا|رستگار|بوتاکس|0912/); await saveFinance(db, doctor, { accountant: "Books@Example.com" }); expect((await finance(db)).accountant).toBe("books@example.com");
      await expect(sendPack(db, admin, first())).rejects.toBeInstanceOf(Refused); expect(await sendPack(db, doctor, first())).toMatchObject({ sent: null }); Object.assign(process.env, { RESEND_API_KEY: "k", MAIL_FROM: "a@example.com" }); const { url, sent } = await sendPack(db, doctor, first()); expect(sent).toBe("books@example.com"); expect(await sharedBy(db, url.split("/").at(-1)!)).toMatchObject({ kind: "month", ref: first() });
      // Something from the other copy arrives after it was closed: the doctor hears of it.
      await db.query("begin"); await db.query("select set_config('clinic.sync', 'on', true)"); await db.query("insert into clinic.payments (patient_id, office, day, method, toman) values ($1, 'karaj', $2, 'pos', 700000)", [p, inside()]); await db.query("commit"); await moneyMorning(db); expect((await events(db, ["karaj"])).find((e) => e.kind === "month")).toMatchObject({ toman: 700_000 });
    });
  });

  describe("the bank", () => {
    const pos = async () => (await accounts(db, ["karaj"])).find((a) => a.kind === "pos")!, D = (k: number) => addDays(today(), k), fa = (d: string) => shortDay(d);
    const load = async (rows: string[], o: { head?: string; name?: string } = {}) => { const grid = readSheet(Buffer.from([o.head ?? "تاریخ,ساعت,مبلغ (ریال),شماره پیگیری,شرح", ...rows].join("\n"))), a = await pos(), { map } = planBank(grid, a); return importBank(db, doctor, { account: a.id, grid, map, name: o.name ?? "a.csv", hash: rows.join() }); };
    it("reads what other programs write: numbers for days, a title above, a sum below, a failed line between", async () => {
      const grid = readSheet(XLSX), p = planBank(grid, await pos()), { lines, bad } = readBank(grid, p.map); expect([p.sure, p.map.unit, bad]).toEqual([false, "rial", []]);
      expect(lines).toEqual([{ day: "2026-12-22", clock: "17:40", toman: 2_500_000, odd: 0, ref: "000123456", about: null, fee: 120 }, { day: "2026-12-23", clock: "09:30", toman: 1_200_000, odd: 0, ref: "987654", about: null, fee: 120 }]);
    });
    it("reads the files that banks really give: old letters, semicolons, a web page with a spreadsheet's name, two columns for in and out", async () => {
      const old = Buffer.concat([Buffer.from([0xca, 0xc7, 0xd1, 0xed, 0xce, 0x3b, 0xe3, 0xc8, 0xe1, 0xdb]), Buffer.from("\r\n1405/09/02;1,250,000\r\n1405/09/03;\"2,000,000\"\r\n", "latin1")]); expect(readSheet(old)).toEqual([["تاریخ", "مبلغ"], ["1405/09/02", "1,250,000"], ["1405/09/03", "2,000,000"]]);
      const page = readSheet(Buffer.from("<html><table border=1><tr><th colspan=2>صورت حساب</th></tr><tr><td>تاريخ</td><td>بستانکار</td><td>بدهكار</td><td>شرح</td></tr><tr><td>۱۴۰۵/۰۹/۰۲</td><td>۵۰۰٬۰۰۰</td><td>۰</td><td>انتقال&nbsp;از کارت</td></tr><tr><td>۱۴۰۵/۰۹/۰۴</td><td></td><td>7,205</td><td>کارمزد</td></tr></table>")), m = planBank(page, await pos()).map;
      expect(readBank(page, m).lines).toEqual([{ day: fromPersian("1405/9/2"), clock: null, toman: 50_000, odd: 0, ref: null, about: "انتقال از کارت", fee: 0 }, { day: fromPersian("1405/9/4"), clock: null, toman: -720, odd: -5, ref: null, about: "کارمزد", fee: 0 }]);
      expect(readSheet(Buffer.from("\ufeffa\tb\n1\t2", "utf16le"))).toEqual([["a", "b"], ["1", "2"]]); for (const x of [Buffer.alloc(0), Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2]), Buffer.from("PK\u0003\u0004nothing"), Buffer.alloc(5_000_000, 65)]) expect(() => readSheet(x)).toThrow(Refused);
    });
    it("understands a day and an amount in every way they are written, and invents neither", () => {
      const d = "2026-12-28"; for (const x of ["1405/10/07", "۱۴۰۵/۱۰/۷", "1405-10-07 17:40:22", "17:40 1405/10/07", "14051007", "05/10/07", "07/10/1405", "2026-12-28", "2026/12/28 10:00", "28/12/2026", "20261228174022", "46384"]) expect(readDay(x, "dmy"), x).toBe(d);
      expect(readDay("12/28/2026", "mdy")).toBe(d); expect(readDay("05/06/2026", "dmy")).toBe("2026-06-05"); for (const x of ["", "1405/13/01", "1405/12/30", "2026-02-30", "99/99/99", "علی", "12500000", "3"]) expect(readDay(x, "dmy"), x).toBeNull();
      expect([["2,500,000", 2_500_000], ["۲٬۵۰۰٬۰۰۰ ریال", 2_500_000], ["(1,200)", -1200], ["1200-", -1200], ["2.5E6", 2_500_000], ["12,500.00", 12_500], ["1.234.567", 1_234_567], ["-۵۰۰", -500]].every(([a, b]) => readSum(a as string) === b)).toBe(true); for (const x of ["", "12.5", "abc", "1,2,x", "99999999999999999999", "--5"]) expect(readSum(x), x).toBeNull();
      expect([toToman(7205, "rial"), toToman(-7205, "rial"), toToman(7205, "toman")]).toEqual([{ toman: 720, odd: 5 }, { toman: -720, odd: -5 }, { toman: 7205, odd: 0 }]); expect([readClock("17:40:22"), readClock("5:30 PM"), readClock("1740"), readClock("25:00")]).toEqual(["17:40", "17:30", "17:40", null]);
      expect([part(100, 1, 3), part(-5, 1, 2), part(9_007_199_254_740_991, 1, 1), part(5, 1, 0)]).toEqual([33, -3, 9_007_199_254_740_991, 0]);
    });
    it("finds what belongs together from the surest sign to the weakest, and stops at a doubt", async () => {
      const [a, b, c, d, e] = [await person("الف نمونه"), await person("ب نمونه"), await person("پ نمونه"), await person("ت نمونه"), await person("ث نمونه")] as [string, string, string, string, string]; await pay(a, "pos", 1 * M, { ref: "000123456", day: D(-9), s: doctor }); await pay(b, "pos", 1 * M, { day: D(-9), s: doctor }); await pay(c, "pos", 2 * M, { day: D(-8), s: doctor }); await pay(d, "pos", 3 * M, { day: D(-7), s: doctor }); await pay(d, "pos", 4 * M, { day: D(-6), s: doctor }); await pay(e, "pos", 5 * M, { day: D(-6), s: doctor });
      await pay(a, "pos", 6 * M, { day: D(-5), s: doctor }); await pay(b, "pos", 6 * M, { day: D(-5), s: doctor }); await transfer(db, doctor, { from: null, to: (await pos()).id, toman: 8 * M, day: D(-4) }).catch(() => {});
      const r = await load([`${fa(D(-9))},10:00,"10,000,000",123456,خرید`, `${fa(D(-9))},11:00,"10,000,000",555,خرید`, `${fa(D(-8))},,20000000,,`, `${fa(D(-6))},,30000000,,`, `${fa(D(-6))},,90000000,,تسویه روز`, `${fa(D(-5))},,60000000,,`, `${fa(D(-3))},,"-7,200",,کارمزد ماهانه`]);
      expect(r).toEqual({ made: 7, same: 0, matched: 6, left: 1, fees: 720 }); const [l] = await left(db, await pos()); expect([l!.toman, l!.hints.map((h) => h.name).sort()], "one line and two equal payments: a person says which").toEqual([6 * M, ["الف نمونه", "ب نمونه"]]);
      expect(await one(db, "select kind, toman, day from clinic.expenses")).toEqual({ kind: "bank", toman: 720, day: D(-3) }); await matchByHand(db, doctor, l!.id, l!.hints.find((h) => h.name === "ب نمونه")!.payment); expect((await notInBank(db, await pos())).map((x) => x.name)).toEqual(["الف نمونه"]); await expect(importBank(db, desk, { account: (await pos()).id, grid: [], map: { from: 0, cols: { day: 0, toman: 1 }, names: {}, unit: "rial" }, name: "", hash: "" })).rejects.toThrow("پزشک");
    });
    it("can be given the same file, or one that overlaps, as often as one likes", async () => {
      const row = (k: number, r = "") => `${fa(D(k))},,10000000,${r},`, one_ = [row(-6), row(-6), row(-5, "77")]; expect((await load(one_)).made).toBe(3); expect(await load(one_)).toMatchObject({ made: 0, same: 3 }); expect(await load([...one_, row(-4, "78")])).toMatchObject({ made: 1, same: 3 });
      const last = (await one<{ id: string }>(db, "select id from clinic.imports order by at limit 1"))!.id; await undoImport(db, doctor, last); expect(await many(db, "select 1 from clinic.bank_lines where state = 'open'")).toHaveLength(1); await expect(undoImport(db, doctor, last)).rejects.toThrow("قبلاً"); expect(await load(one_)).toMatchObject({ made: 3 }); expect(await many(db, "select 1 from clinic.bank_lines")).toHaveLength(4);
      expect((await pos()).map, "the columns are remembered").toMatchObject({ unit: "rial", cols: { day: 0, toman: 2 } }); const turned = readSheet(Buffer.from("شماره پیگیری;مبلغ (ریال);شرح;ساعت;تاریخ\n9;500000;;;1405/09/09")); expect(planBank(turned, await pos())).toMatchObject({ sure: true, map: { cols: { day: 4, toman: 1, ref: 0 } } });
    });
    it("shows a payment that was written down another way, and puts it right with one yes", async () => {
      const p = await person("سارا رستگار"), a = await pay(p, "cash", 2_500_000, { day: D(-1), s: doctor }); await load([`${fa(D(-1))},17:40,25000000,4433,`, `${fa(D(-1))},,99000000,,واریز شخصی`, `${fa(D(-1))},,-5000000,,خرید فروشگاه`]); const l = await left(db, await pos()), hit = l.find((x) => x.toman === 2_500_000)!; expect(hit.hints).toMatchObject([{ name: "سارا رستگار", other: "نقد" }]);
      await expect(matchByHand(db, doctor, l.find((x) => x.toman > 5 * M)!.id, a.payments[0]!)).rejects.toThrow("یکی نیست"); await matchByHand(db, doctor, hit.id, hit.hints[0]!.payment); expect(await one(db, "select method, ref from clinic.payments where void_at is null")).toEqual({ method: "pos", ref: "4433" }); await expect(matchByHand(db, doctor, hit.id, hit.hints[0]!.payment)).rejects.toThrow("قبلاً");
      await settleLine(db, doctor, l.find((x) => x.toman < 0)!.id, { expense: { kind: "supplies", label: "دستمال", office: "karaj" } }); expect(await one(db, "select toman, label from clinic.expenses")).toEqual({ toman: 500_000, label: "دستمال" }); expect(await restAside(db, doctor, (await pos()).id)).toBe(1); expect(await left(db, await pos())).toEqual([]);
      const now = (await one<{ id: string }>(db, "select id from clinic.payments where void_at is null"))!.id; await voidLine(db, doctor, "payments", now, "اشتباه"); expect((await left(db, await pos())).map((x) => x.toman), "its line waits again").toEqual([2_500_000]);
    });
  });

  describe("what comes in from elsewhere", () => {
    const sheet = (rows: string[]) => readSheet(Buffer.from(rows.join("\n"))), go = (kind: "expenses" | "owed", grid: string[][], skip = false, s = doctor) => importRows(db, s, kind, { grid, map: plan(kind, grid), name: "x.csv", hash: JSON.stringify(grid), skip });
    it("names every row that cannot be read, writes nothing by half, and goes back whole", async () => {
      const grid = sheet(["تاریخ;مبلغ، تومان;شرح;نوع;مطب", "1405/08/03;30,000,000;اجاره آبان;اجاره;کرج", "1405/08/44;5000000;برق;قبض;کرج", "1405/08/05;دو میلیون;آب;قبض;کرج", "1405/08/06;2500000;خرید فیلر;;تهران", "1405/08/07;2500000;چیزی;دیگر;شیراز", "1499/01/01;2500000;چیزی;;", ";;;;", "جمع;40000000;;;"]);
      const r = readRows("expenses", grid, plan("expenses", grid), doctor.offices); expect(r.bad.map((b) => b.row)).toEqual([3, 4, 6, 7]); expect(r.rows.map((x) => [x.kind, x.toman, x.office])).toEqual([["rent", 30 * M, "karaj"], ["stock", 2_500_000, "tehran"]]);
      await expect(go("expenses", grid)).rejects.toThrow("اشکال"); expect(await many(db, "select 1 from clinic.expenses")).toEqual([]); await expect(go("expenses", grid, true, desk)).rejects.toThrow("پزشک"); const { id } = await go("expenses", grid, true); expect(await many(db, "select 1 from clinic.expenses where void_at is null")).toHaveLength(2);
      await expect(go("expenses", grid, true)).rejects.toThrow("همین فایل"); await undoImport(db, doctor, id); expect(await many(db, "select 1 from clinic.expenses where void_at is null")).toEqual([]); await go("expenses", grid, true);
    });
    it("brings what patients owed before, once for each, and finds the ones who are here already", async () => {
      const p = await person("سارا رستگار"), { mobile } = (await one<{ mobile: string }>(db, "select mobile from clinic.patients where id = $1", [p]))!, grid = sheet(["نام,موبایل,مانده", `سارا رستگار,${mobile.slice(1)},"1,500,000"`, "مینا صدر,09121112233,-200000", "مینا صدر,09121112233,5000", "علی,12,5000", "کاوه نمونه,09121112244,0"]);
      expect(readRows("owed", grid, plan("owed", grid), doctor.offices).bad.map((b) => b.row)).toEqual([4, 5]); const { id, made, opened } = await go("owed", grid, true); expect([made, opened, await owedBy(db, p)]).toEqual([2, 1, 1_500_000]); expect((await owing(db, doctor)).map((o) => o.name)).toEqual(["سارا رستگار"]); await pay(p, "pos", 1_500_000); expect((await months(db, doctor.offices, 1))[0]!.billed, "an old debt is no new bill").toBe(0); await undoImport(db, doctor, id); expect(await owedBy(db, p)).toBe(-1_500_000);
    });
    it("has a sheet to fill in that it can read itself", () => { for (const kind of ["expenses", "owed"] as const) { const g = readSheet(xlsx([template(kind)])); const r = readRows(kind, g, plan(kind, g), ["karaj", "tehran"]); expect(r).toEqual({ rows: [], bad: [] }); } });
  });

  describe("what goes out", () => {
    const EVIL = ["=1+1", "+cmd|' /C calc'!A0", "-2+3", "@SUM(A1)", "\t=1", " =HYPERLINK(\"http://x\")", "\u200f=1", "＝1"];
    it("can never become a formula, in either kind of file", () => {
      const s = { name: "x", head: ["الف", "ب"], rows: EVIL.map((e) => [e, 5]) }, book = xlsx([s]), back = readSheet(book); expect(EVIL.every(risky)).toBe(true); expect(back.slice(1).map((r) => r[0])).toEqual(EVIL.map((e) => e.replace("\u200f", "").trim()));
      const raw = csv(s).toString("utf8"); for (const line of raw.split("\r\n").slice(1).filter(Boolean)) expect(line, line).toMatch(/^"?'/); expect(() => csv({ name: "x", head: ["a"], rows: [[1.5]] })).toThrow("whole"); expect(() => xlsx([{ name: "x", head: ["a"], rows: [[0.1]] }])).toThrow("whole");
    });
    it("balances to the last toman, and tells a name only to the doctor", async () => {
      const p = await person("سارا رستگار"), v = await visit(p); await bill(p, 9 * M, v); await discount(db, doctor, at(p, v), { toman: 1 * M, why: "=دوست" }); const a = await take(db, desk, at(p, v), [{ method: "pos", toman: 5 * M }, { method: "cash", toman: 3 * M }]); await refund(db, doctor, { payment: a.payments[0]!, toman: 1 * M, why: "اضافه بود" }); await addExpense(db, doctor, { office: null, day: today(), kind: "rent", label: "اجاره", toman: 2 * M }); await transfer(db, doctor, { from: tillOf("karaj", "cash"), to: null, toman: 1 * M }); await closeTills(db, doctor, "karaj", today(), (ts) => ts.map((t) => ({ account: t.id, counted: t.kind === "cash" ? t.expected - 1000 : t.expected })), "کم بود");
      const j = await journal(db, { from: today(), to: today(), offices: doctor.offices, names: false }), of = (k: string) => j.reduce((n, s) => n + (s.debit === k ? s.toman : 0) - (s.credit === k ? s.toman : 0), 0); expect(j.every((s) => Number.isSafeInteger(s.toman) && s.toman > 0 && s.debit !== s.credit)).toBe(true); expect([of("بیماران"), of("کارت‌خوان کرج"), of("صندوق کرج"), of("درآمد خدمات"), of("تخفیف‌ها"), of("کسری و اضافه‌ی صندوق"), of("هزینه: اجاره")]).toEqual([0, 4 * M, 2 * M - 1000, -9 * M, 2 * M, 1000, 2 * M]);
      const text = async (s: Staff, names: boolean) => JSON.stringify(await Promise.all((["payments", "bills", "expenses", "journal"] as const).map((w) => sheetsFor(db, s, w, today(), today(), names)))); expect(await text(doctor, true)).toContain("سارا"); expect(await text(doctor, false)).not.toContain("سارا"); expect(await text(admin, true)).not.toContain("سارا"); await expect(sheetsFor(db, desk, "payments", today(), today(), false)).rejects.toThrow("پزشک");
      const sheets = await sheetsFor(db, doctor, "pack", persianMonth(today())[0], persianMonth(today())[1], false); expect(sheets.map((x) => x.name)).toEqual(["خلاصه", "دریافت‌ها", "صورت‌حساب‌ها", "هزینه‌ها", "دفتر روزنامه", "بستن روزها"]); expect(readSheet(xlsx(sheets))[0]![0]).toMatch(/تومان/);
    });
    it("is for one person for a time", async () => { const { token } = await share(db, doctor, "month", lastMonth(), null); expect(await one(db, "select token_hash from clinic.shares")).not.toMatchObject({ token_hash: token }); });
  });

  describe("how it is going", () => {
    it("sets this month beside the same days before it, and opens every number down to its rows", async () => {
      const p = await person(), [first] = persianMonth(today()), day = persianParts(today())[2]; await pay(p, "pos", 3 * M); await pay(p, "cash", 2 * M, { day: addPersianMonths(first, -1), s: doctor }); if (day < 28) await pay(p, "cash", 50 * M, { day: persianMonth(addPersianMonths(first, -1))[1], s: doctor }); await pay(p, "card", 1 * M, { day: addPersianMonths(first, -12), s: doctor }); await addExpense(db, doctor, { office: "karaj", day: today(), kind: "ads", label: "تبلیغ", toman: 1 * M });
      const h = await home(db, doctor); expect([h.today.all, h.month.all, h.before.all, h.year.all, h.spent]).toEqual([3 * M, 3 * M, day < 28 ? 2 * M : h.before.all, 1 * M, 1 * M]); const f = readFilter({ what: "in", from: first, to: today(), way: "pos" }, doctor), r = await rowsOf(db, doctor, f); expect([r.sum, r.n, r.rows[0]!.href]).toEqual([3 * M, 1, `/clinic/patients/${p}`]); expect((await rowsOf(db, doctor, readFilter({ what: "out" }, doctor))).sum).toBe(1 * M);
      for (const what of ["in", "bill", "off", "back", "out", "void", "credit", "move"]) expect(await rowsOf(db, doctor, readFilter({ what, item: "visit", staff: desk.id }, doctor)), what).toHaveProperty("rows"); expect(readFilter({ what: "'; drop", office: "tehran", from: "x" }, desk)).toMatchObject({ what: "in", office: null }); expect((await rowsOf(db, other, readFilter({ what: "in" }, other))).n).toBe(0);
      const m = await months(db, doctor.offices, 13); expect([m.at(-1)!.income, m.at(-1)!.left, m[0]!.income]).toEqual([3 * M, 2 * M, 1 * M]);
    });
    it("knows what a treatment leaves after its material and its share of the discount", async () => {
      const product = await addProduct(db, doctor, "توکسین نمونه", "واحد", 0, ["botox-face"]), batch = await receive(db, doctor, { product, office: "karaj", lot: "A1", expires: addDays(today(), 300), code: "", qty: 100, paid: 10 * M, spend: true }); expect((await expensesIn(db, ["karaj"], today(), today(), true))[0]).toMatchObject({ kind: "stock", toman: 10 * M });
      const p = await person(), v = await visit(p); await recordTreatment(db, doctor, { patient: p, visit: v, office: "karaj", item: "botox-face", batch, amount: 33, unit: null, areas: [], photo: null, points: [], note: "", toman: 8 * M, review: null, repeat: null }); await addLine(db, doctor, at(p, v), { label: "ویزیت", toman: 2 * M }); await discount(db, doctor, at(p, v), { toman: 1 * M, why: "دوست" });
      const e = await earnings(db, doctor.offices, today(), today()); expect(e.items.map((x) => [x.key, x.toman, x.material, x.left, x.minutes])).toEqual([["botox-face", 7_200_000, 3_300_000, 3_900_000, 10], ["visit", 1_800_000, 0, 1_800_000, 10]]); expect(e.products).toMatchObject([{ name: "توکسین نمونه", toman: 3_300_000 }]); await priceBatch(db, doctor, batch, null); expect((await earnings(db, doctor.offices, today(), today())).items[0]).toMatchObject({ material: 0, unknown: 1 }); await expect(priceBatch(db, desk, batch, 5)).rejects.toThrow("پزشک");
    });
    it("promises nothing about the weeks ahead while there is too little behind", async () => { const p = await person(); await visit(p, { status: "confirmed", day: addDays(today(), 3) }); const a = await ahead(db, doctor); expect(a).toMatchObject({ thin: true, low: 0, high: 0, visits: 1 }); });
    it("gives a range from ordinary weak and strong weeks", async () => {
      for (let w = 2; w < 12; w++) for (let k = 0; k < 3; k++) { const p = await person(), day = addDays(today(), -7 * w), v = await visit(p, { status: "done", day }); await db.query("insert into clinic.payments (patient_id, visit_id, office, day, method, toman) values ($1, $2, 'karaj', $3, 'pos', $4)", [p, v, day, w * 100_000]); }
      for (let k = 0; k < 10; k++) await visit(await person(), { status: "confirmed", day: addDays(today(), 3) }); const a = await ahead(db, doctor); expect(a.thin).toBe(false); expect(a.low).toBe(4 * M); expect(a.high).toBe(10 * M);
    });
    it("says quietly when a budget is nearly used", async () => { await saveFinance(db, doctor, { budgets: { ads: 10 * M, rent: 5 * M } }); await addExpense(db, doctor, { office: "karaj", day: today(), kind: "ads", label: "x", toman: 9 * M + 1 }); expect((await budgets(db, doctor.offices)).map((b) => [b.kind, b.percent])).toEqual([["ads", 90], ["rent", 0]]); await moneyMorning(db); await moneyMorning(db); expect((await events(db, doctor.offices)).filter((e) => e.kind === "budget")).toHaveLength(1); });
  });

  describe("what a model may prepare", () => {
    it("is a sentence about the month whose numbers and direction are those of its own fact", async () => {
      const facts = [{ ref: "f1", text: "دریافتی دی 1405: 12,500,000 تومان", way: 0 as const }, { ref: "f2", text: "دریافتی از همین روزها در آذر (10,000,000 تومان) 25 درصد بیشتر است", way: 1 as const }], read = (lines: unknown) => readWords(JSON.stringify({ lines }), facts);
      expect(read([{ text: "این ماه تا امروز ۱۲٬۵۰۰٬۰۰۰ تومان دریافت شده است.", from: "f1" }, { text: "۲۵ درصد بیشتر از آذر است.", from: "f2" }])).toHaveLength(2); for (const bad of [{ text: "این ماه ۱۳ میلیون تومان دریافت شد.", from: "f1" }, { text: "۲۵ درصد کمتر از آذر است.", from: "f2" }, { text: "دریافتی ۱۲٬۵۰۰٬۰۰۰ تومان و رشد خوبی است.", from: "f1" }, { text: "همه چیز عالی است.", from: "f1" }, { text: "۲۵ درصد بیشتر", from: "f9" }, { text: "<b>۲۵</b> درصد بیشتر است", from: "f2" }]) expect(read([bad]), bad.text).toEqual([]); expect(readWords("nonsense", facts)).toEqual([]);
      const p = await person("سارا رستگار"); await pay(p, "pos", 3 * M); expect((await factsOf(db, doctor, persianMonth(today())[0])).map((f) => f.text).join()).not.toContain("سارا"); await expect(monthWords(db, doctor, persianMonth(today())[0]), "works without a model").rejects.toThrow("آماده نشد"); await expect(monthWords(db, desk, persianMonth(today())[0])).rejects.toThrow("پزشک");
    });
    it("is a draft from the photo of a bill, with every value read again by rule", async () => {
      const read = (o: object) => readDraft(JSON.stringify(o), today()); expect(read({ payee: "فروشگاه نمونه 09121234567", date: shortDay(today()), total: "18,500,000", unit: "rial", lines: ["12,000,000", "6,500,000"], label: "گاز", kind: "supplies" })).toEqual({ payee: "فروشگاه نمونه", day: today(), toman: 1_850_000, label: "گاز", kind: "supplies", unsure: [] });
      expect(read({ total: 18_500_005, unit: "unknown", date: "1405/13/40", kind: "x", lines: [90_000_000, 5] })).toMatchObject({ toman: null, day: null, kind: "other", unsure: ["ریال یا تومان", "مبلغ", "تاریخ"] }); expect(read({ total: null })).toBeNull(); expect(readDraft("not json")).toBeNull();
      const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2000, 7)]), id = await addPaper(db, desk, { width: 10, height: 10, bytes: jpeg }); expect(Buffer.from((await one<{ bytes: Uint8Array }>(db, "select bytes from clinic.papers"))!.bytes).includes(jpeg.subarray(3, 200)), "kept sealed").toBe(false); expect((await readPaper(db, desk, id)).equals(jpeg)).toBe(true); expect((await readPaper(db, doctor, id)).equals(jpeg)).toBe(true); await expect(readPaper(db, other, id)).rejects.toThrow("پیدا نشد"); await expect(addPaper(db, desk, { width: 1, height: 1, bytes: Buffer.from("<svg/>") })).rejects.toThrow("خوانده نشد");
      await expect(draftPaper(db, desk, id)).rejects.toThrow("خوانده نشد"); await addExpense(db, desk, { office: "karaj", day: today(), kind: "supplies", label: "گاز", toman: 5000, paper: id }); await expect(addExpense(db, desk, { office: "karaj", day: today(), kind: "supplies", label: "گاز", toman: 5000, paper: id })).rejects.toThrow("قبلاً");
    });
  });

  describe("asked through the assistant", () => {
    const run = (s: Staff, name: string, x: object = {}) => toolsHere(s).find((t) => t.name === name)!.run({ db, s }, x as never) as Promise<Record<string, unknown>>;
    it("answers with the same numbers the screens show, and sends no name to a model", async () => {
      const p = await person("سارا رستگار"); await bill(p, 5 * M); await pay(p, "pos", 2 * M); await pay(p, "cash", 1 * M);
      expect(await run(desk, "who_owes")).toMatchObject({ patients_in_all: 1, owed_in_all_toman: (await owing(db, desk))[0]!.toman, patients: [{ patient_id: p, owes_toman: 2 * M, due_now_toman: 2 * M }] }); expect(JSON.stringify(await run(desk, "who_owes"))).not.toContain("reminder\""); expect(JSON.stringify(await run(desk, "who_owes", { reminders: true }))).toContain("سلام سارا رستگار");
      expect(await run(doctor, "income_between", { by: "method" })).toMatchObject({ income_toman: (await home(db, doctor)).month.all, groups: [{ name: "کارت‌خوان", toman: 2 * M }, { name: "نقد", toman: 1 * M }] });
      const veil = new Veil(db, doctor);
      for (const [name, x] of [["money_overview", {}], ["money_rows", { what: "in" }], ["money_rows", { what: "bill" }], ["months_report", {}], ["earnings_report", {}], ["worth_a_look", {}], ["who_owes", {}], ["income_between", {}]] as const) {
        const found = await run(doctor, name, x), hidden = JSON.stringify(await veil.hide(found)); expect(hidden, name).not.toMatch(/سارا|رستگار|0912/); expect(canShow({ name }), `${name} has a picture`).toBe(true); expect(shapes.some((as) => draw(name, found, as)), `${name} can be drawn`).toBe(name !== "worth_a_look");
      }
      for (const name of ["money_overview", "money_rows", "earnings_report", "worth_a_look", "bank_left", "close_month"]) expect(toolsHere(desk).some((t) => t.name === name), name).toBe(false);
    });
    it("prepares a card in plain words, and the press is held to the same limits as a hand", async () => {
      const p = await person("سارا رستگار"); await bill(p, 10 * M); const f = { patient_id: p, office: "karaj" }, go = async (s: Staff, name: string, x: object) => { const c = await prepare(db, s, name, x as never); return { lines: c.lines, done: await carryOut(db, s, c, "test") }; };
      const paid = await go(desk, "take_payment", { ...f, ways: [{ method: "pos", toman: 2 * M, ref: "123456" }, { method: "cash", toman: 1 * M }] }); expect(paid.lines).toEqual([["بیمار", "سارا رستگار"], ["مطب", "کرج"], ["کارت‌خوان", "۲٬۰۰۰٬۰۰۰ تومان، پیگیری 123456"], ["نقد", "۱٬۰۰۰٬۰۰۰ تومان"], ["جمع", "۳٬۰۰۰٬۰۰۰ تومان"]]); expect(paid.done.said).toBe("پرداخت ثبت شد."); expect(await owedBy(db, p)).toBe(7 * M);
      expect((await go(desk, "give_discount", { ...f, toman: 1 * M, why: "بیمار قدیمی" })).done.said).toBe("تخفیف ثبت شد."); expect((await go(desk, "give_discount", { ...f, toman: 3 * M, why: "همکار" })).done.said, "above her share").toContain("تأیید پزشک"); expect(await owedBy(db, p)).toBe(6 * M); expect(await moneyAsks(db, doctor)).toHaveLength(1);
      expect((await go(desk, "make_instalments", { ...f, parts: 2, first_day: today() })).lines).toHaveLength(3); await expect(prepare(db, desk, "close_month", {})).rejects.toBeInstanceOf(Refused); await expect(go(other, "take_payment", { ...f, ways: [{ method: "pos", toman: 5 }] })).rejects.toBeInstanceOf(Refused);
      const c = await prepare(db, desk, "take_payment", { ...f, ways: [{ method: "pos", toman: 2 * M }] }), again = await carryOut(db, desk, c, "test").catch((e: Error) => e); expect(again, "the same amount as a moment ago is not written twice in silence").toBeInstanceOf(Refused); expect(await owedBy(db, p)).toBe(6 * M);
    });
  });

  it("sets Persian on paper: letters join, a number reads its own way, a long name fits", () => {
    const fill = "#21161a", at = (t: string) => words(t, { x: 100, y: 10, size: 4, fill }); expect(at("لا")).toHaveLength(1); expect(at("سلام")).toHaveLength(3); expect(at("می‌روم")).toHaveLength(5); const digits = at("۱۲۳"); expect(digits[0]!.m[4], "the last digit stands furthest right").toBeGreaterThan(digits[2]!.m[4]!);
    expect(widthOf("سلام سلام", 4)).toBeGreaterThan(widthOf("سلام", 4)); const long = words("نام بسیار بسیار طولانی یک نفر که در کادر جا نمی‌شود", { x: 60, y: 10, size: 5, fill, max: 40 }); expect(60 - Math.min(...long.map((s) => s.m[4]!))).toBeLessThanOrEqual(40.1); expect(at("سلام 😀 x\u0007")).toHaveLength(4);
  });
});
