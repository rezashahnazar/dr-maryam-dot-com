/**
 * The clinic against Postgres. It runs on an embedded one. To use a real, empty test database instead:
 *   TEST_DATABASE_URL=postgres://… pnpm test     (its `clinic` schema is dropped first)
 */
import { createServer, type Server } from "node:http";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { giveReason, mayOpen } from "@/lib/access";
import { anonymous, brief } from "@/lib/ai";
import { attention } from "@/lib/attention";
import { exportAll, importAll } from "@/lib/backup";
import { closeReturn, recordTreatment, returnsDue, treatmentsOf, voidTreatment, type NewTreatment } from "@/lib/care";
import { addDays, today } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { addLink, addMessage, closeMessage, links, openLink } from "@/lib/inbox";
import { applyMigrations } from "@/lib/migrate";
import { addExpense, addObligation, addPayment, closeDay, closeOf, month, obligations, openDays, owedBy, settle, takings, voidLine } from "@/lib/money";
import { snapshot, sync, type Op } from "@/lib/offline";
import { checkIn, holder, makePass, unseen } from "@/lib/passes";
import { addNote, addPatient, crossOut, findPatients, setConsent, warningsOf } from "@/lib/patients";
import { addPhoto, readPhoto, removePhoto } from "@/lib/photos";
import { priceOf, savedPrices, savePrices } from "@/lib/pricebook";
import { Refused } from "@/lib/refused";
import { allow, everyOfficeStaffed, firstAccount, invite, join, setActive, signIn, signOut, staffOf, type Staff } from "@/lib/staff";
import { addProduct, adjust, batchOf, receive, recipients, stockTrouble } from "@/lib/stock";
import { createRequest, dayVisits, joinPatient, move, OPEN_LIMIT, waiting } from "@/lib/visits";

const refused = (p: Promise<unknown>) => expect(p).rejects.toBeInstanceOf(Refused);
const now = today();
// Made-up values that exist only for these tests.
const KEY = "test-only-setup-key", PASS = "test-only-password";
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3000, 7)]);

async function fresh(): Promise<Db> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) { const db = await embeddedDb(); await applyMigrations(db); return db; }
  await import("@/lib/db");
  const p = new pg.Pool({ connectionString: url }) as unknown as Db;
  await p.query("drop schema if exists clinic cascade");
  await applyMigrations(p);
  return p;
}

describe("clinic", () => {
  let db: Db, doctor: Staff, karaj: Staff, tehran: Staff, admin: Staff;
  let patient: string, visit: string, product: string, batch: string;
  const treatment = (over: Partial<NewTreatment> = {}): NewTreatment => ({ patient, visit, office: "karaj", item: "botox-face", batch, amount: 30, unit: null, areas: [{ area: "پیشانی", amount: 30 }], photo: null, points: [], note: "", toman: 3_900_000, review: 14, repeat: 120, ...over });

  beforeAll(async () => {
    process.env.CLINIC_SETUP_KEY = KEY;
    process.env.CLINICAL_RECORDS = "on";
    db = await fresh();
  }, 60_000);
  beforeEach(() => { process.env.CLINICAL_RECORDS = "on"; });

  it("applies each migration once", async () => expect(await applyMigrations(db)).toEqual([]));

  it("opens the first account with the key only, and only once", async () => {
    const m = { name: "دکتر آزمایشی", mobile: "09120000001", role: "doctor" as const, offices: [] };
    await refused(firstAccount(db, "wrong-key-altogether", m, PASS));
    await refused(firstAccount(db, KEY, m, "short"));
    expect(await everyOfficeStaffed(db)).toBe(false);
    doctor = (await staffOf(db, await firstAccount(db, KEY, m, PASS)))!;
    expect(doctor).toMatchObject({ role: "doctor", offices: ["karaj", "tehran"] });
    expect(await everyOfficeStaffed(db)).toBe(true);
    await refused(firstAccount(db, KEY, { ...m, mobile: "09120000009" }, PASS));
  });

  it("lets people choose their own password through a link that works once", async () => {
    const enter = async (name: string, mobile: string, role: Staff["role"], offices: Staff["offices"]) => {
      const { token } = await invite(db, doctor, { name, mobile, role, offices });
      const session = await join(db, token, PASS);
      await refused(join(db, token, PASS));
      return (await staffOf(db, session))!;
    };
    karaj = await enter("دستیار کرج", "09120000002", "assistant", ["karaj"]);
    tehran = await enter("دستیار تهران", "09120000003", "assistant", ["tehran"]);
    admin = await enter("مدیر سیستم", "09120000004", "admin", []);
    await refused(invite(db, karaj, { name: "کسی دیگر", mobile: "09120000005", role: "assistant", offices: ["karaj"] }));
    await refused(invite(db, admin, { name: "پزشک دیگر", mobile: "09120000006", role: "doctor", offices: [] }));
  });

  it("signs in with the right password only, and ends sessions when an account is closed", async () => {
    expect(await signIn(db, "09120000002", "not-the-password")).toBeNull();
    expect(await signIn(db, "09129999999", PASS)).toBeNull();
    const t = (await signIn(db, "09120000002", PASS))!;
    expect((await staffOf(db, t))?.id).toBe(karaj.id);
    await signOut(db, t);
    expect(await staffOf(db, t)).toBeUndefined();
    const again = (await signIn(db, "09120000002", PASS))!;
    await setActive(db, doctor, karaj.id, false);
    expect(await staffOf(db, again)).toBeUndefined();
    expect(await signIn(db, "09120000002", PASS)).toBeNull();
    await refused(setActive(db, admin, doctor.id, false));
    await setActive(db, doctor, karaj.id, true);
  });

  it("slows down repeated tries", async () => {
    for (let i = 0; i < 3; i++) expect(await allow(db, "k", 3, 10)).toBe(true);
    expect(await allow(db, "k", 3, 10)).toBe(false);
  });

  it("saves a request once, limits open ones, and remembers the reel it came from", async () => {
    await addLink(db, karaj, { slug: "lip", title: "ریل لب", channel: "instagram", target: "/treatments/filler" });
    await refused(addLink(db, karaj, { slug: "bad", title: "بد", channel: "instagram", target: "//evil.example" }));
    expect(await openLink(db, "lip")).toBe("/treatments/filler");
    expect(await openLink(db, "nothing")).toBeNull();
    const r = { office: "karaj" as const, day: now, name: "بیمار یک", mobile: "09121111111" };
    const [a, b] = await Promise.all([createRequest(db, r, "web", new Date(), { link: "lip" }), createRequest(db, r, "web", new Date(), { link: "lip" })]);
    expect(a.ok && b.ok && a.code === b.code).toBe(true);
    visit = (a as { id: string }).id;
    for (let i = 1; i < OPEN_LIMIT; i++) expect((await createRequest(db, { ...r, day: addDays(now, i) })).ok).toBe(true);
    expect(await createRequest(db, { ...r, day: addDays(now, 9) })).toEqual({ ok: false, why: "too_many" });
    // A second child of the same family can still be booked by the desk.
    expect(await createRequest(db, { ...r, name: "بیمار دو" }, "phone")).toMatchObject({ ok: true, repeat: false });
  });

  it("keeps each assistant to their own office", async () => {
    expect((await waiting(db, tehran)).length).toBe(0);
    expect((await waiting(db, karaj)).length).toBeGreaterThan(0);
    await refused(move(db, tehran, visit, "confirmed", "16:00"));
  });

  it("moves a visit only along allowed steps, and opens a record on arrival", async () => {
    await refused(move(db, karaj, visit, "confirmed"));
    await refused(move(db, karaj, visit, "done"));
    await move(db, karaj, visit, "confirmed", "16:00");
    patient = (await move(db, karaj, visit, "arrived"))!;
    expect(patient).toBeTruthy();
    expect((await dayVisits(db, karaj, now)).find((v) => v.id === visit)).toMatchObject({ status: "arrived", patient_id: patient, link: "ریل لب" });
    expect((await many<{ status: string }>(db, "select status from clinic.visit_events where visit_id = $1 order by at", [visit])).map((x) => x.status)).toEqual(["new", "confirmed", "arrived"]);
    expect((await one<{ n: number }>(db, "select count(*)::int as n from clinic.patients"))!.n).toBe(1);
  });

  it("does not guess when a number is known under another name", async () => {
    const other = (await createRequest(db, { office: "karaj", day: now, name: "خواهر بیمار", mobile: "09121111111" }, "phone")) as { id: string };
    await move(db, karaj, other.id, "confirmed", "17:00");
    expect(await move(db, karaj, other.id, "arrived")).toBeNull();
    const stranger = await addPatient(db, karaj, "karaj", { name: "غریبه", mobile: "09125555555", birth_year: 1370 });
    await refused(joinPatient(db, karaj, other.id, stranger));
    expect(await joinPatient(db, karaj, other.id, "new")).not.toBe(patient);
  });

  it("hides a Karaj patient from the Tehran assistant, and asks the administrator for a reason", async () => {
    await mayOpen(db, karaj, patient);
    await mayOpen(db, doctor, patient);
    await refused(mayOpen(db, tehran, patient));
    expect((await findPatients(db, tehran, "بیمار")).length).toBe(0);
    expect((await findPatients(db, tehran, "۰۹۱۲۱۱۱۱۱۱۱")).length).toBeGreaterThan(0);
    await refused(mayOpen(db, admin, patient));
    await refused(giveReason(db, admin, patient, "x"));
    await giveReason(db, admin, patient, "بررسی خطای ثبت پرداخت");
    await mayOpen(db, admin, patient);
    await refused(addNote(db, admin, patient, "warning", "نباید ثبت شود"));
  });

  it("writes notes once, and crosses them out instead of deleting", async () => {
    await addNote(db, doctor, patient, "note", "یادداشت اول", visit);
    await addNote(db, karaj, patient, "warning", "حساسیت به لیدوکائین");
    await refused(addNote(db, karaj, patient, "note", "یادداشت دستیار"));
    expect((await warningsOf(db, patient)).map((w) => w.body)).toEqual(["حساسیت به لیدوکائین"]);
    const { id } = (await one<{ id: string }>(db, "select id from clinic.notes where kind = 'note'"))!;
    await expect(db.query("update clinic.notes set body = 'x' where id = $1", [id])).rejects.toThrow(/never edited/);
    await expect(db.query("delete from clinic.notes where id = $1", [id])).rejects.toThrow(/never deleted/);
    await crossOut(db, "notes", doctor, id, "اشتباه");
    await refused(crossOut(db, "notes", doctor, id, "دوباره"));
  });

  it("updates the record, stock, bill and return dates from one treatment", async () => {
    product = await addProduct(db, karaj, "توکسین", "واحد", 100, ["botox-face"]);
    batch = await receive(db, karaj, { product, office: "karaj", lot: "a-1", expires: addDays(now, 90), code: "123", qty: 150 });
    await refused(receive(db, tehran, { product, office: "karaj", lot: "a-2", expires: addDays(now, 90), code: "", qty: 10 }));
    await refused(receive(db, karaj, { product, office: "karaj", lot: "old", expires: addDays(now, -1), code: "", qty: 10 }));
    await refused(recordTreatment(db, karaj, treatment()));
    await refused(recordTreatment(db, doctor, treatment({ amount: 500 })));
    await refused(recordTreatment(db, doctor, treatment({ office: "tehran" })));
    const id = await recordTreatment(db, doctor, treatment());
    expect((await batchOf(db, batch))!.left).toBe(120);
    expect(await owedBy(db, patient)).toBe(3_900_000);
    expect((await returnsDue(db, ["karaj"], addDays(now, 200))).map((r) => [r.kind, r.due])).toEqual([["review", addDays(now, 14)], ["repeat", addDays(now, 120)]]);
    expect(await recipients(db, product, "A-1")).toMatchObject([{ patient_id: patient, amount: 30 }]);

    await voidTreatment(db, doctor, id, "بیمار اشتباه");
    expect((await batchOf(db, batch))!.left).toBe(150);
    expect(await owedBy(db, patient)).toBe(0);
    expect(await returnsDue(db, ["karaj"], addDays(now, 200))).toEqual([]);
    expect(await recipients(db, product, "A-1")).toEqual([]);
    expect((await treatmentsOf(db, patient))[0]!.void_at).toBeTruthy();
  });

  it("never uses more of a vial than is left, even at the same moment", async () => {
    const results = await Promise.allSettled([1, 2].map(() => recordTreatment(db, doctor, treatment({ amount: 100, toman: null, review: null, repeat: null }))));
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect((await batchOf(db, batch))!.left).toBe(50);
    expect((await stockTrouble(db, ["karaj"])).map((t) => t.kind)).toEqual(["low"]);
    await adjust(db, karaj, batch, "count", 48, "شمارش");
    await refused(adjust(db, karaj, batch, "waste", 60, ""));
    expect((await batchOf(db, batch))!.left).toBe(48);
  });

  it("replaces a waiting return when the treatment is repeated", async () => {
    await recordTreatment(db, doctor, treatment({ amount: 10, review: null, repeat: 100 }));
    await recordTreatment(db, doctor, treatment({ amount: 10, review: null, repeat: 90 }));
    const list = await returnsDue(db, ["karaj"], addDays(now, 200));
    expect(list.map((r) => r.due)).toEqual([addDays(now, 90)]);
    await refused(closeReturn(db, tehran, list[0]!.id, "done"));
    await closeReturn(db, karaj, list[0]!.id, { later: addDays(now, 95) });
    await closeReturn(db, karaj, list[0]!.id, "done");
    expect(await returnsDue(db, ["karaj"], addDays(now, 200))).toEqual([]);
  });

  it("keeps the money straight, and closes a day against what was counted", async () => {
    const f = { patient, visit, office: "karaj" };
    expect(await owedBy(db, patient)).toBe(7_800_000);
    await addPayment(db, karaj, f, "pos", 5_000_000);
    await addPayment(db, karaj, f, "cash", 2_000_000);
    await refused(addPayment(db, karaj, f, "pos", -1_000_000));
    await refused(addPayment(db, tehran, f, "pos", 1_000_000));
    expect(await owedBy(db, patient)).toBe(800_000);
    expect(await takings(db, "karaj", now)).toEqual({ pos: 5_000_000, card: 0, cash: 2_000_000 });
    const { id } = (await one<{ id: string }>(db, "select id from clinic.payments where method = 'cash'"))!;
    await refused(voidLine(db, karaj, "payments", id, "اشتباه"));
    await voidLine(db, doctor, "payments", id, "اشتباه");
    expect(await owedBy(db, patient)).toBe(2_800_000);
    await closeDay(db, karaj, "karaj", now, { pos: 5_000_000, card: 0, cash: 100_000 }, "");
    expect(await closeOf(db, "karaj", now)).toMatchObject({ expected: { cash: 0 }, counted: { cash: 100_000 } });
    await refused(addPayment(db, karaj, f, "pos", 1_000_000));
    await refused(closeDay(db, karaj, "karaj", now, { pos: 0, card: 0, cash: 0 }, ""));
    await db.query("insert into clinic.payments (patient_id, office, day, method, toman) values ($1, 'karaj', $2, 'pos', 5)", [patient, addDays(now, -2)]);
    expect(await openDays(db, ["karaj"])).toEqual([{ office: "karaj", day: addDays(now, -2) }]);
  });

  it("traces a payment back to the reel, and adds up the month", async () => {
    expect((await links(db))[0]).toMatchObject({ slug: "lip", opens: 1, came: 1, toman: 5_000_000 });
    await addExpense(db, karaj, { office: "karaj", day: now, kind: "bills", label: "برق", toman: 700_000 });
    await refused(addExpense(db, karaj, { office: null, day: now, kind: "bills", label: "برق", toman: 700_000 }));
    const m = await month(db, ["karaj", "tehran"], now, true);
    expect(m.income.karaj).toBeGreaterThanOrEqual(5_000_000);
    expect(m.spent).toBe(700_000);
    expect(m.bySource[0]).toMatchObject({ title: "ریل لب" });
  });

  it("moves an obligation to its next Persian month and records what was paid", async () => {
    await addObligation(db, doctor, { office: "karaj", label: "اجاره", due: "2026-12-27", every: "month", toman: 30_000_000 });
    const [o] = await obligations(db, ["karaj"], true);
    await settle(db, doctor, o!.id, 30_000_000, "rent");
    expect((await obligations(db, ["karaj"], true))[0]!.due).toBe("2027-01-26");
    expect((await one<{ n: number }>(db, "select count(*)::int as n from clinic.expenses where obligation_id = $1", [o!.id]))!.n).toBe(1);
  });

  it("keeps the price list by date", async () => {
    await refused(savePrices(db, karaj, {}));
    await savePrices(db, doctor, { "botox-face": [3000, 3500], "botox-area": [1000, null] }, addDays(now, -10));
    await savePrices(db, doctor, { "botox-face": [4000, 3500] });
    expect(await priceOf(db, "botox-face", "karaj")).toBe(4_000_000);
    expect((await savedPrices(db, addDays(now, -5)))!.figures["botox-face"]).toEqual([3000, 3500]);
    const p = (await savedPrices(db))!;
    expect(p.asOf).toBe(now);
    expect(p.figures["botox-area"]).toBeUndefined();
  });

  it("encrypts photos, asks for consent first, and shows them to the doctor", async () => {
    const f = { patient, visit, angle: "front", width: 900, height: 1200, bytes: jpeg };
    await refused(addPhoto(db, karaj, f));
    await setConsent(db, karaj, patient, "care", true);
    const id = await addPhoto(db, karaj, f);
    const raw = Buffer.from((await one<{ bytes: Uint8Array }>(db, "select bytes from clinic.photos where id = $1", [id]))!.bytes);
    expect(raw.includes(jpeg.subarray(0, 200))).toBe(false);
    expect((await readPhoto(db, doctor, id)).bytes.equals(jpeg)).toBe(true);
    await readPhoto(db, karaj, id);
    await db.query("update clinic.photos set at = now() - interval '2 days' where id = $1", [id]);
    await refused(readPhoto(db, karaj, id));
    await refused(readPhoto(db, tehran, id));
    await refused(removePhoto(db, karaj, id));
    await removePhoto(db, doctor, id);
    await refused(readPhoto(db, doctor, id));
  });

  it("gives the patient a private page, and brings a warning sign to the top of Today", async () => {
    const first = await makePass(db, karaj, patient), second = await makePass(db, doctor, patient);
    expect(await holder(db, first)).toBeUndefined();
    expect(await holder(db, second)).toMatchObject({ id: patient });
    expect(await checkIn(db, patient, "fine", [], "")).toEqual({ how: "fine", urgent: false });
    expect(await checkIn(db, patient, "fine", ["sight", "made-up"], "")).toEqual({ how: "warning", urgent: true });
    expect((await unseen(db, doctor)).map((c) => c.signs)).toEqual([["sight"]]);
    expect((await unseen(db, karaj)).length).toBe(1);
    expect(await unseen(db, tehran)).toEqual([]);
    expect((await attention(db, doctor))[0]).toMatchObject({ tone: "alarm" });
    expect((await attention(db, admin)).some((x) => x.tone === "alarm")).toBe(false);
  });

  it("hands messages to the right person", async () => {
    await addMessage(db, karaj, { office: "karaj", channel: "instagram", who: "someone", body: "سؤال پزشکی", need: "doctor" });
    const { id } = (await one<{ id: string }>(db, "select id from clinic.messages"))!;
    await refused(closeMessage(db, karaj, id, "پاسخ"));
    await refused(closeMessage(db, tehran, id, "پاسخ"));
    await closeMessage(db, doctor, id, "پاسخ");
  });

  it("takes offline entries in order, once, and explains the ones it cannot", async () => {
    const snap = await snapshot(db, karaj);
    expect(snap.visits.every((v) => v.office === "karaj")).toBe(true);
    expect(JSON.stringify(snap)).not.toContain("لیدوکائین");
    const u = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    const ops: Op[] = [
      { id: u(1), kind: "visit", office: "karaj", day: now, clock: "18:00", name: "بیمار آفلاین", mobile: "09127777777" },
      { id: u(2), kind: "move", visit: u(1), to: "arrived" },
      { id: u(3), kind: "payment", visit: u(1), method: "cash", toman: 900_000, day: addDays(now, -1) },
      { id: u(4), kind: "move", visit: u(1), to: "cancelled" },
    ];
    const first = await sync(db, karaj, ops);
    expect(first.map((r) => r.ok)).toEqual([true, true, true, false]);
    expect(first[3]!.why).toBeTruthy();
    expect(await sync(db, karaj, ops)).toEqual(first);
    expect((await one<{ n: number }>(db, "select count(*)::int as n from clinic.payments where id = $1", [u(3)]))!.n).toBe(1);
  });

  it("keeps clinical entries closed until they are switched on", async () => {
    process.env.CLINICAL_RECORDS = "";
    await refused(addNote(db, doctor, patient, "note", "x"));
    await refused(recordTreatment(db, doctor, treatment()));
    await refused(makePass(db, doctor, patient));
    await refused(setConsent(db, doctor, patient, "care", true));
  });

  describe("drafts", () => {
    let server: Server, reply = "", asked: { provider?: object; reasoning?: object; max_tokens?: number; messages: { content: string }[] };
    beforeAll(async () => {
      server = createServer((req, res) => {
        let b = "";
        req.on("data", (d) => (b += d)).on("end", () => { asked = JSON.parse(b); res.end(JSON.stringify({ choices: [{ message: { content: reply } }] })); });
      });
      await new Promise<void>((r) => server.listen(0, r));
    });
    afterAll(() => server.close());
    it("takes out names and numbers", () => {
      expect(anonymous("سارا رستگار با ۰۹۱۲۱۲۳۴۵۶۷ تماس گرفت، ۳۶ واحد", "سارا رستگار")).toBe("[بیمار] با [شماره] تماس گرفت، 36 واحد");
    });
    it("stays off without a key, and refuses anyone but the doctor for a record", async () => {
      await refused(brief(db, doctor, patient));
    });
    it("asks only providers that keep nothing, and never sends a name", async () => {
      Object.assign(process.env, { OPENROUTER_API_KEY: "test-only", AI_MODEL: "test/model", OPENROUTER_URL: `http://127.0.0.1:${(server.address() as { port: number }).port}` });
      try {
        await refused(brief(db, karaj, patient));
        reply = '{"lines":[{"text":"یک خط از پرونده.","from":"t1"},{"text":"بی‌منبع است.","from":"zz"},{"text":"عدد ۹۹۹ ساختگی.","from":"t1"}]}';
        const b = await brief(db, doctor, patient);
        expect(b.lines.map((l) => [l.text, l.ref])).toEqual([["یک خط از پرونده.", "t1"]]);
        expect(asked.provider).toEqual({ data_collection: "deny", zdr: true });
        // A model that thinks first must have room left for its answer.
        expect(asked.reasoning).toEqual({ effort: "low", exclude: true });
        expect(asked.max_tokens).toBeGreaterThan(4000);
        expect(asked.messages[1]!.content).not.toContain("بیمار یک");
        // The same record is not sent twice.
        asked = undefined as never;
        expect((await brief(db, doctor, patient)).id).toBe(b.id);
        expect(asked).toBeUndefined();
      } finally { delete process.env.OPENROUTER_API_KEY; }
    });
  });

  it("copies everything out and back", async () => {
    const copy = JSON.parse(JSON.stringify(await exportAll(db)));
    const other = await embeddedDb();
    await applyMigrations(other);
    const counts = await importAll(other, copy);
    expect(counts.patients).toBe((await one<{ n: number }>(db, "select count(*)::int as n from clinic.patients"))!.n);
    expect(await owedBy(other, patient)).toBe(await owedBy(db, patient));
    expect(await exportAll(other).then((x) => x.tables)).toEqual(copy.tables);
    await addNote(other, doctor, patient, "note", "بعد از بازگرداندن");
    await setConsent(other, doctor, patient, "teaching", true);
    await expect(importAll(other, copy)).rejects.toThrow(/not empty/);
  }, 60_000);

});
