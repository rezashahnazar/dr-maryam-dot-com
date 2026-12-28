/** The club's books: what comes back, what may be spent, what ends, and that nothing is given or spent twice. */
import { beforeEach, describe, expect, it } from "vitest";
import { START, type ClubRules } from "@/content/club";
import { codeIn, cardBy, cardsIn, check, clubNumbers, giveCredit, handCard, isNumber, join, leave, loseCard, lots, makeCards, memberOf, morning, moves, readBorn, readRules, saveRules, sellGift, spendable, useGift, whatIf } from "@/lib/club";
import { addDays, today } from "@/lib/days";
import { one, many, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { applyMigrations } from "@/lib/migrate";
import { addCharge, addPayment, owedBy, takings, voidLine } from "@/lib/money";
import { addPatient } from "@/lib/patients";
import { exportAll, importAll } from "@/lib/backup";
import type { Staff } from "@/lib/staff";
import { createRequest, move } from "@/lib/visits";

const RULES: ClubRules = { ...START, on: true, rates: { injections: 4, gels: 3, meso: 5, laser: 3, surgery: 0, other: 10 }, opens: 0, share: 20, cap: 0, back: 150_000, birthday: 200_000, friend: { giver: 300_000, guest: 100_000 } };
let db: Db, doctor: Staff, desk: Staff, n = 0;
const person = (name = "بیمار آزمایشی") => addPatient(db, doctor, "karaj", { name, mobile: `0912${String(1000000 + ++n)}`, birth_year: null, email: `p${n}@example.com` });
const paid = async (p: string, toman: number, visit: string | null = null) => { await addCharge(db, doctor, { patient: p, visit, office: "karaj" }, "ویزیت", toman); return addPayment(db, doctor, { patient: p, visit, office: "karaj" }, "pos", toman); };
const done = async (p: string, day = today()) => {
  const who = (await one<{ name: string; mobile: string }>(db, "select name, mobile from clinic.patients where id = $1", [p]))!;
  const v = await one<{ id: string }>(db, "insert into clinic.visits (code, office, day, clock, name, mobile, patient_id, status, source) values ($1, 'karaj', $2, '15:00', $3, $4, $5, 'arrived', 'phone') returning id", [Math.random().toString(36).slice(2, 8).toUpperCase(), day, who.name, who.mobile, p]);
  await move(db, doctor, v!.id, "done"); return v!.id;
};
const ready = async (p: string) => (await memberOf(db, p))?.ready;

describe("the club", () => {
  beforeEach(async () => {
    process.env.CLINICAL_RECORDS = "on";
    db = await embeddedDb(); await applyMigrations(db);
    const add = async (name: string, mobile: string, role: Staff["role"], where: Staff["offices"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ($1, $2, $3, $4, 'x') returning id", [name, mobile, role, where]))!.id, name, role, offices: where });
    doctor = await add("دکتر آزمایشی", "09120000001", "doctor", ["karaj", "tehran"]); desk = await add("دستیار کرج", "09120000002", "assistant", ["karaj"]);
    await saveRules(db, doctor, RULES);
  }, 60_000);

  it("does nothing until it is switched on, and nothing for people who have not joined", async () => {
    const p = await person();
    expect((await paid(p, 1_000_000)).earned).toBe(0);
    await saveRules(db, doctor, { ...RULES, on: false });
    await expect(join(db, desk, p, { news: true })).rejects.toThrow("باز نشده");
    await expect(saveRules(db, desk, RULES)).rejects.toThrow("پزشک");
  });

  it("gives back a share of what was paid, rounded down, and credit is never in the till", async () => {
    const p = await person(); await join(db, desk, p, { news: true });
    expect((await paid(p, 1_234_567)).earned).toBe(123_000);
    expect(await ready(p)).toBe(123_000);
    await addCharge(db, doctor, { patient: p, visit: null, office: "karaj" }, "ویزیت", 500_000);
    expect(await spendable(db, p, await owedBy(db, p))).toBe(100_000);
    await expect(addPayment(db, desk, { patient: p, visit: null, office: "karaj" }, "credit", 110_000)).rejects.toThrow("حداکثر");
    expect((await addPayment(db, desk, { patient: p, visit: null, office: "karaj" }, "credit", 100_000)).earned).toBe(0);
    expect(await ready(p)).toBe(23_000); expect(await owedBy(db, p)).toBe(400_000);
    expect(await takings(db, "karaj", today())).toEqual({ pos: 1_234_567, card: 0, cash: 0 });
  });

  it("crossing out a payment takes back what it earned, and returns what it spent", async () => {
    const p = await person(); await join(db, desk, p, { news: true }); await paid(p, 2_000_000);
    const first = (await one<{ id: string }>(db, "select id from clinic.payments where patient_id = $1", [p]))!.id;
    await addCharge(db, doctor, { patient: p, visit: null, office: "karaj" }, "ویزیت", 1_000_000);
    await addPayment(db, doctor, { patient: p, visit: null, office: "karaj" }, "credit", 200_000);
    const credit = (await one<{ id: string }>(db, "select id from clinic.payments where patient_id = $1 and method = 'credit'", [p]))!.id;
    expect(await ready(p)).toBe(0);
    await voidLine(db, doctor, "payments", credit, "اشتباه"); expect(await ready(p)).toBe(200_000);
    await voidLine(db, doctor, "payments", first, "اشتباه"); expect(await ready(p)).toBe(0);
    // A refund takes back its share too.
    await paid(p, 1_000_000); await addPayment(db, doctor, { patient: p, visit: null, office: "karaj" }, "pos", -1_000_000); expect(await ready(p)).toBe(0);
  });

  it("spends what ends first, forgets what has ended, and holds back what has not opened", async () => {
    const p = await person(); await join(db, desk, p, { news: true });
    const lot = (toman: number, opens: number, ends: number) => db.query("insert into clinic.credits (patient_id, kind, toman, opens, ends) values ($1, 'gift', $2, $3, $4)", [p, toman, addDays(today(), opens), addDays(today(), ends)]);
    await lot(50_000, -40, -1); await lot(70_000, -5, 200); await lot(30_000, -5, 10); await lot(90_000, 3, 300);
    const m = (await memberOf(db, p))!; expect([m.ready, m.coming, m.ending]).toEqual([100_000, 90_000, { toman: 30_000, day: addDays(today(), 10) }]);
    await addCharge(db, doctor, { patient: p, visit: null, office: "karaj" }, "ویزیت", 1_000_000); await addPayment(db, desk, { patient: p, visit: null, office: "karaj" }, "credit", 40_000);
    expect((await lots(db, p)).map((x) => x.rest)).toEqual([60_000, 90_000]);
  });

  it("never spends the same credit twice, even at the same moment", async () => {
    const p = await person(); await join(db, desk, p, { news: true }); await giveCredit(db, doctor, p, 100_000, "تشکر");
    await addCharge(db, doctor, { patient: p, visit: null, office: "karaj" }, "ویزیت", 10_000_000);
    const go = () => addPayment(db, desk, { patient: p, visit: null, office: "karaj" }, "credit", 100_000);
    const all = await Promise.allSettled([go(), go(), go()]);
    expect(all.filter((x) => x.status === "fulfilled")).toHaveLength(1); expect(await ready(p)).toBe(0);
  });

  it("weighs the rates by the bill, adds the level, and keeps to the ceiling of one visit", async () => {
    const p = await person(); await join(db, desk, p, { news: true });
    const v = await done(p);
    await db.query("insert into clinic.treatments (id, patient_id, visit_id, office, day, item, staff_id) values ('00000000-0000-4000-8000-000000000001', $1, $2, 'karaj', $3, 'botox-face', $4)", [p, v, today(), doctor.id]);
    await db.query("insert into clinic.charges (patient_id, visit_id, treatment_id, office, day, label, toman) values ($1, $2, '00000000-0000-4000-8000-000000000001', 'karaj', $3, 'بوتاکس', 3000000)", [p, v, today()]);
    await addCharge(db, doctor, { patient: p, visit: v, office: "karaj" }, "ویزیت", 1_000_000);
    // (3m at 4%, 1m at 10%) = 5.5%
    expect((await addPayment(db, desk, { patient: p, visit: v, office: "karaj" }, "pos", 4_000_000)).earned).toBe(220_000);
    await saveRules(db, doctor, { ...RULES, cap: 250_000 });
    expect((await addPayment(db, desk, { patient: p, visit: v, office: "karaj" }, "pos", 4_000_000)).earned).toBe(30_000);
    for (let i = 1; i < 4; i++) await done(p, addDays(today(), -30 * i));
    expect((await memberOf(db, p))!.level).toMatchObject({ name: "همراه نقره‌ای", plus: 1, next: { visits: 8 } });
  });

  it("thanks people once: on time, on a birthday, and for a friend who really came", async () => {
    const p = await person(), b = await person("دوست تازه");
    await join(db, desk, p, { news: true, born: "۷/۲۳" });
    await db.query("insert into clinic.returns (patient_id, office, kind, due, created_at) values ($1, 'karaj', 'review', $2, now() - interval '20 days')", [p, addDays(today(), 3)]);
    await done(p); await done(p); expect(await ready(p)).toBe(150_000);
    const m = (await memberOf(db, p))!;
    await join(db, desk, b, { news: false, friend: m.invite }); expect(await ready(b)).toBe(100_000);
    await done(b); await done(b); expect(await ready(p)).toBe(450_000);
    // A letter is written only where letters can go. Before, one was kept for a mail service that was not there.
    Object.assign(process.env, { RESEND_API_KEY: "k", MAIL_FROM: "clinic@example.com" });
    const day = "2026-10-15"; expect(await morning(db, day)).toMatchObject({ birthdays: 1 }); expect(await morning(db, day)).toMatchObject({ birthdays: 0 });
    expect((await many<{ subject: string }>(db, "select subject from clinic.outbox where kind = 'club'")).map((x) => x.subject)).toEqual(["تولدتان مبارک"]);
    delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM;
  });

  it("a friend's invitation travels with the booking", async () => {
    const p = await person(); await join(db, desk, p, { news: true }); const { invite } = (await memberOf(db, p))!;
    const r = await createRequest(db, { office: "karaj", day: addDays(today(), 3), name: "نفر تازه", mobile: "09129999999", email: null }, "web", new Date(), { friend: invite });
    expect(r.ok && (await one<{ friend: string }>(db, "select friend from clinic.visits where id = $1", [r.id]))!.friend).toBe(p);
  });

  it("knows its cards by QR, chip or number, and a lost one opens nothing", async () => {
    const p = await person(), q = await person("نفر دوم"); await join(db, desk, p, { news: true }); await join(db, desk, q, { news: true });
    await expect(makeCards(db, desk, { kind: "member", design: "wine", n: 5, note: "" })).rejects.toThrow("پزشک");
    const [a, b] = await cardsIn(db, await makeCards(db, doctor, { kind: "member", design: "wine", n: 5, note: "" }));
    expect(isNumber(a!.number)).toBe(true); expect(isNumber(a!.number.slice(0, 7) + ((Number(a!.number[7]) + 1) % 10))).toBe(false); expect(check("1234567")).toMatch(/^\d$/);
    expect([`https://www.dr-maryam.com/c/${a!.code}`, a!.code, ` HTTPS://WWW.DR-MARYAM.COM/C/${a!.code.toUpperCase()}?x=1`, "https://example.com/x"].map(codeIn)).toEqual([a!.code, a!.code, a!.code, null]);
    await handCard(db, desk, a!.number, p); await expect(handCard(db, desk, a!.code, q)).rejects.toThrow("قبلاً");
    await handCard(db, desk, b!.code, p); expect((await cardBy(db, a!.number))!.state).toBe("ended"); expect((await memberOf(db, p))!.cards.map((c) => c.kind)).toEqual(["member", "digital"]);
    await loseCard(db, desk, (await cardBy(db, b!.code))!.id); expect((await cardBy(db, b!.code))!.state).toBe("lost");
    await leave(db, desk, p); expect(await memberOf(db, p)).toBeNull();
  });

  it("sells a gift card into the books, and gives it once", async () => {
    const buyer = await person(), p = await person("هدیه‌گیرنده"); await join(db, desk, p, { news: true });
    const [c] = await cardsIn(db, await makeCards(db, doctor, { kind: "gift", design: "paper", n: 1, note: "" }));
    await expect(useGift(db, desk, c!.code, p)).rejects.toThrow("پیدا نشد");
    await sellGift(db, desk, { raw: c!.number, buyer, toman: 2_000_000, method: "card", office: "karaj" });
    expect(await owedBy(db, buyer)).toBe(0); expect((await takings(db, "karaj", today())).card).toBe(2_000_000);
    expect(await useGift(db, desk, c!.code, p)).toBe(2_000_000); await expect(useGift(db, desk, c!.code, p)).rejects.toThrow(); expect(await ready(p)).toBe(2_000_000);
  });

  it("shows what it costs, before and after", async () => {
    const p = await person(); await join(db, desk, p, { news: true }); const v = await done(p); await paid(p, 3_000_000, v);
    const x = await whatIf(db, RULES); expect(x).toMatchObject({ paid: 3_000_000, back: 300_000, people: 1 }); expect(x.share).toBeCloseTo(10);
    expect(await clubNumbers(db)).toMatchObject({ members: 1, owed: 300_000, paid: 3_000_000, used: 0 });
    expect((await moves(db, p))[0]).toMatchObject({ toman: 300_000, label: "از پرداخت" });
  });

  it("refuses rules and dates that make no sense, and survives a backup", async () => {
    expect(() => readRules({ ...RULES, rates: { injections: 60 } })).toThrow(); expect(() => readRules({ ...RULES, levels: [{ name: "x", visits: 3, plus: 0 }] })).toThrow();
    expect([readBorn("۷/۲۳"), readBorn("23/7"), readBorn("")]).toEqual([[7, 23], [7, 23], null]); expect(() => readBorn("۱۳/۴۰")).toThrow();
    const p = await person(); await join(db, desk, p, { news: true }); await paid(p, 1_000_000);
    const copy = await exportAll(db), two = await embeddedDb(); await applyMigrations(two); await importAll(two, copy); expect((await memberOf(two, p))!.ready).toBe(100_000);
  });
});
