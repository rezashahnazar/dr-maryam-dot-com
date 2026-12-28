/** The books a review once found wrong: the calendar, bookings, recalls, letters, refunds, gift cards, credit, day closes, and the two copies. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { START, type ClubRules } from "@/content/club";
import { officeIds, offices } from "@/content/practice";
import { stopNews } from "@/lib/campaigns";
import { closeReturn, recordTreatment, returnsOf, voidTreatment } from "@/lib/care";
import { cardBy, cardsIn, giveCredit, join, makeCards, memberOf, sellGift, spendable, useGift } from "@/lib/club";
import { addDays, addPersianMonths, fromPersian, latinDigits, persianMonth, persianParts, shortDay, today, weekdayOf } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { apply, changes, cursor, type Page, type Row } from "@/lib/hub";
import { forgetLines } from "@/lib/line";
import { flush } from "@/lib/mail";
import { applyMigrations } from "@/lib/migrate";
import { addCharge, addExpense, addObligation, addPayment, closeDay, closeOf, expensesIn, month, obligations, openDays, owedBy, settle, takings, voidLine } from "@/lib/money";
import { setNews } from "@/lib/news";
import { Refused } from "@/lib/refused";
import { twoReports } from "@/lib/report";
import { hoursOf, offers, saveHours, setOnline } from "@/lib/schedule";
import type { Staff } from "@/lib/staff";
import { createRequest, move } from "@/lib/visits";

vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: () => {} }));
const MAIL = { RESEND_API_KEY: "k", MAIL_FROM: "clinic@example.com" }, both = ["karaj", "tehran"] as const, fa = (day: string) => latinDigits(shortDay(day)), shared = globalThis as unknown as { clinicDb?: Db };
let db: Db & { close(): Promise<void> }, doctor: Staff, desk: Staff, n = 0, refuse = false, sent: { to: string; subject: string }[] = [];
const fresh = async () => { const x = await embeddedDb(); await applyMigrations(x); return x; };
const person = async (o: { email?: string | null; news?: boolean } = {}) => { n++; return (await one<{ id: string }>(db, "insert into clinic.patients (name, mobile, office, email, news) values ($1, $2, 'karaj', $3, $4) returning id", [`بیمار ${"ابپتثجچحخد"[n % 10]}لف`, `0912${String(1000000 + n)}`, o.email === undefined ? `p${n}@example.com` : o.email, o.news ?? false]))!.id; };
const rules = (r: Partial<ClubRules>) => db.query("insert into clinic.settings (key, value) values ('club', $1) on conflict (key) do update set value = excluded.value", [JSON.stringify({ ...START, on: true, opens: 0, ...r })]);
const member = async (o: Parameters<typeof person>[0] & { born?: string } = {}) => { const p = await person(o); await join(db, doctor, p, { news: o.news ?? false, born: o.born }); return p; };
const visit = async (p: string, status = "arrived", day = today(), clock = "15:00") => (await one<{ id: string }>(db, "insert into clinic.visits (code, office, day, clock, name, mobile, patient_id, status, source) select left(gen_random_uuid()::text, 13), 'karaj', $2, $4, name, mobile, id, $3, 'phone' from clinic.patients where id = $1 returning id", [p, day, status, clock]))!.id;
const bill = (p: string, toman: number, v: string | null = null) => addCharge(db, doctor, { patient: p, visit: v, office: "karaj" }, "کار", toman);
const pay = (p: string, method: string, toman: number, v: string | null = null, day = today()) => addPayment(db, doctor, { patient: p, visit: v, office: "karaj" }, method, toman, day);
const treat = (p: string, o: object = {}, day = today()) => recordTreatment(db, doctor, { patient: p, visit: null, office: "karaj", item: "botox-face", batch: null, amount: null, unit: null, areas: [], photo: null, points: [], note: "", toman: null, review: null, repeat: null, ...o }, day);
const ready = async (p: string) => (await memberOf(db, p))!.ready;
const giftCard = async (buyer: string, toman: number) => { const [c] = await cardsIn(db, await makeCards(db, doctor, { kind: "gift", design: "wine", n: 1, note: "" })); await sellGift(db, doctor, { raw: c!.code, buyer, toman, method: "pos", office: "karaj" }); return c!.code; };
const hours = (list: { office: "karaj" | "tehran"; weekday: ReturnType<typeof weekdayOf>; opens: string; closes: string }[] = officeIds.flatMap((office) => offices[office].days.map((weekday) => ({ office, weekday, opens: "13:00", closes: "20:00" })))) => saveHours(db, doctor, list, { minutes: 20, hoursBefore: 3 });

describe("the books", () => {
  beforeEach(async () => {
    for (const k of [...Object.keys(MAIL), "CRON_SECRET", "DATABASE_URL"]) delete process.env[k];
    process.env.CLINICAL_RECORDS = "on"; refuse = false; sent = []; forgetLines();
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => { const b = JSON.parse(String(init.body)); sent.push({ to: b.to[0], subject: b.subject }); return refuse ? new Response("Too many requests", { status: 429 }) : Response.json({ id: `e${sent.length}` }); });
    db = await fresh();
    const add = async (name: string, mobile: string, role: Staff["role"], where: Staff["offices"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password, email, email_ok, alerts) values ($1, $2, $3, $4, 'x', $2 || '@x.example', now(), $5) returning id", [name, mobile, role, where, role === "doctor" ? ["doctor"] : where]))!.id, name, role, offices: where });
    doctor = await add("دکتر آزمایشی", "09120000001", "doctor", ["karaj", "tehran"]); desk = await add("دستیار آزمایشی", "09120000002", "assistant", ["karaj", "tehran"]);
  }, 60_000);
  afterEach(async () => { vi.useRealTimers(); vi.unstubAllGlobals(); shared.clinicDb = undefined; await db.close(); });

  it("counts Persian months both ways over the new year, and goes back to the 31st when it was set for the 31st", () => {
    for (let m = 1; m <= 12; m++) for (let k = -26; k <= 26; k++) { const at = 1405 * 12 + m - 1 + k; expect(addPersianMonths(fromPersian(`1405/${m}/1`)!, k), `1405/${m} ${k}`).toBe(fromPersian(`${Math.floor(at / 12)}/${(at % 12) + 1}/1`)); }
    expect(fa(addPersianMonths(fromPersian("1406/1/31")!, -1))).toBe("1405/12/29"); expect(fa(addPersianMonths(fromPersian("1405/12/29")!, 1))).toBe("1406/01/29"); expect(fa(addPersianMonths(fromPersian("1405/12/29")!, 1, 31))).toBe("1406/01/31");
  });
  it("shows spending, the month and the report in Farvardin as in any other month", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2027-04-05T09:00:00Z")); expect(fa(today())).toBe("1406/01/16");
    const spend = (day: string, toman: number) => addExpense(db, doctor, { office: "karaj", day: fromPersian(day)!, kind: "rent", label: "اجاره", toman }); await spend("1405/11/30", 1_000); await spend("1405/12/01", 20_000); await spend("1406/01/10", 300_000);
    expect((await expensesIn(db, both, addPersianMonths(persianMonth(today())[0], -1), today(), true)).map((e) => e.toman)).toEqual([300_000, 20_000]);
    expect(await month(db, both, today(), true)).toMatchObject({ first: fromPersian("1406/1/1"), spent: 300_000 });
    for (let m = 1; m <= 12; m++) { const r = await twoReports(db, both, fromPersian(`1406/${m}/10`)!); expect([r.now.first, r.before.first, r.before.last].map(fa), `month ${m}`).toEqual([-2, -5].map((k) => fa(addPersianMonths(fromPersian(`1406/${m}/1`)!, k))).concat(fa(addDays(r.now.first, -1)))); }
    const r = await twoReports(db, both, today()); expect([fa(r.now.first), fa(r.before.first)]).toEqual(["1405/11/01", "1405/08/01"]);
  });
  it("keeps a rent due on the 31st at the end of short months, and brings it back to the 31st", async () => {
    await addObligation(db, doctor, { office: "karaj", label: "اجاره", due: fromPersian("1405/06/31"), every: "month", toman: 1_000 }); const due: string[] = [];
    for (let i = 0; i < 9; i++) { const o = (await obligations(db, ["karaj"], true))[0]!; due.push(fa(o.due)); await settle(db, doctor, o.id, null, "rent"); }
    expect(due).toEqual(["1405/06/31", "1405/07/30", "1405/08/30", "1405/09/30", "1405/10/30", "1405/11/30", "1405/12/29", "1406/01/31", "1406/02/31"]);
  });

  it("answers a second booking for the same day with the time that is in the book", async () => {
    await hours(); await setOnline(db, doctor, true); const o = (await offers(db)).karaj[1]!, who = { office: "karaj" as const, day: o.day, name: "سارا رستگار", mobile: "09121234567" };
    const a = await createRequest(db, { ...who, clock: o.times![3]! }); expect(a).toMatchObject({ ok: true, repeat: false, clock: o.times![3] });
    expect(await createRequest(db, { ...who, clock: o.times![9]! })).toEqual({ ...a, repeat: true });
    // The site itself says the same, also after the desk has given another hour.
    shared.clinicDb = db; process.env.DATABASE_URL = "x"; if (a.ok) await move(db, doctor, a.id, "confirmed", "19:00");
    const { POST } = await import("@/app/api/visits/route"), res = await POST(new Request("http://localhost/api/visits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...who, clock: o.times![9] }) }));
    expect(res.status).toBe(201); expect(await res.json()).toMatchObject({ day: o.day, clock: "19:00" }); expect(await many(db, "select clock from clinic.visits")).toEqual([{ clock: "19:00" }]);
  });
  describe("a visit whose hour went to someone else", () => {
    const lost = async (to: "cancelled" | "missed") => {
      await hours(); const { day } = (await offers(db)).karaj[2]!, a = await createRequest(db, { office: "karaj", day, clock: "14:00", name: "نفر یک", mobile: "09121234503" }); if (!a.ok) throw new Error(a.why);
      await move(db, doctor, a.id, "confirmed"); await move(db, doctor, a.id, to);
      const b = await createRequest(db, { office: "karaj", day, clock: to === "missed" ? null : "14:00", name: "نفر دو", mobile: "09121234504" }, to === "missed" ? "phone" : "web"); if (!b.ok) throw new Error(b.why); await move(db, doctor, b.id, "confirmed", "14:00"); return a.id;
    };
    const at = (id: string) => one(db, "select status, clock from clinic.visits where id = $1", [id]);
    it("comes back after it was missed only with an hour of its own", async () => {
      const id = await lost("missed"); await expect(move(db, desk, id, "confirmed")).rejects.toThrow("نفر دو"); expect(await at(id)).toMatchObject({ status: "missed" });
      await move(db, desk, id, "confirmed", "15:00"); expect(await at(id)).toEqual({ status: "confirmed", clock: "15:00" });
    });
    it("comes back after it was cancelled only with an hour of its own", async () => {
      const id = await lost("cancelled"), reopen = async (clock?: string) => { await move(db, desk, id, "new", clock); await move(db, desk, id, "confirmed", clock); };
      await expect(reopen()).rejects.toBeInstanceOf(Refused); await reopen("15:00"); expect(await at(id)).toEqual({ status: "confirmed", clock: "15:00" });
    });
  });

  describe("crossing out a treatment", () => {
    const due = async (p: string) => (await returnsOf(db, p)).map((r) => `${r.kind} ${r.due}`).sort(), R = { review: 14, repeat: 120 }, before = addDays(today(), -100);
    it("puts back the recalls it had closed, and not one that was closed by hand", async () => {
      const p = await person(), other = await person(); await treat(p, R, before); await treat(other, R, before); const was = await due(p); expect(was).toHaveLength(2);
      const byHand = (await returnsOf(db, p)).find((r) => r.kind === "review")!; await closeReturn(db, desk, byHand.id, "done");
      const wrong = await treat(p, R); expect(await due(p)).toEqual([`repeat ${addDays(today(), 120)}`, `review ${addDays(today(), 14)}`]);
      await voidTreatment(db, doctor, wrong, "بیمار اشتباه"); expect(await due(p)).toEqual(was.filter((x) => x.startsWith("repeat"))); expect(await due(other)).toEqual(was);
    });
    it("does not bring back an old recall that the right entry has replaced since", async () => {
      const p = await person(); await treat(p, R, before); const wrong = await treat(p, R); await treat(p, { review: 21, repeat: 90 });
      const right = [`repeat ${addDays(today(), 90)}`, `review ${addDays(today(), 21)}`]; expect(await due(p)).toEqual(right);
      await voidTreatment(db, doctor, wrong, "روزها اشتباه بود"); expect(await due(p)).toEqual(right);
    });
  });

  it("writes each letter once, however often the morning job runs", async () => {
    await rules({}); const [, m, d] = persianParts(today()), born = `${m}/${d}`, p = await member({ news: true, born }), q = await member({ news: true }), late = await person({ news: true });
    await db.query("insert into clinic.credits (patient_id, kind, toman, opens, ends) values ($1, 'gift', 500000, $2, $3)", [q, today(), addDays(today(), 30)]); await treat(q, { checks: [2] }, addDays(today(), -2)); await visit(late, "done", addDays(today(), -200)); await visit(p, "done", addDays(today(), -3)); await visit(p, "confirmed");
    await db.query("insert into clinic.settings (key, value) values ('reviews', '{\"days\": 3, \"karaj\": \"https://g.page/x\"}')"); await db.query("insert into clinic.campaigns (kind, name, subject, body, about, standing, hold, state, signed_at) values ('lapsed', 'x', 'مدتی است شما را ندیده‌ایم', 'متن', '{}', true, 0, 'on', now())");
    Object.assign(process.env, MAIL, { CRON_SECRET: "s", DATABASE_URL: "x" }); shared.clinicDb = db; const { GET } = await import("@/app/api/daily/route");
    for (let i = 0; i < 5; i++) expect((await GET(new Request("http://localhost/api/daily", { headers: { authorization: "Bearer s" } }))).status).toBe(200);
    const written = await many<{ kind: string; n: number }>(db, "select kind, count(*)::int as n from clinic.outbox group by 1 order by 1");
    expect(written).toEqual([{ kind: "campaign", n: 1 }, { kind: "club", n: 2 }, { kind: "digest", n: 2 }, { kind: "followup", n: 1 }, { kind: "review", n: 1 }]); expect(new Set(sent.map((x) => `${x.to} ${x.subject}`)).size).toBe(sent.length);
    expect(await ready(p), "one birthday, one gift").toBe(START.birthday);
  });
  it("tries a refused letter again some minutes after the last try, not at once because it was written long ago", async () => {
    Object.assign(process.env, MAIL); await db.query("insert into clinic.outbox (kind, email, subject, body, created_at) values ('confirm', 'a@example.com', 's', 'b', now() - interval '40 minutes')");
    const row = () => one(db, "select status, tries from clinic.outbox"), wait = (mins: number) => db.query("update clinic.outbox set handed_at = now() - make_interval(mins => $1)", [mins]);
    refuse = true; for (let i = 0; i < 3; i++) await flush(db); expect(sent).toHaveLength(1); expect(await row()).toEqual({ status: "waiting", tries: 1 });
    await wait(4); await flush(db); expect(sent).toHaveLength(1); await wait(6); await flush(db); expect(await row()).toEqual({ status: "waiting", tries: 2 }); await wait(6); await flush(db); expect(sent, "each time a little later").toHaveLength(2);
    refuse = false; await wait(11); expect(await flush(db)).toEqual({ sent: 1, failed: 0 }); expect(await row()).toMatchObject({ status: "handed" });
  });
  it.each<[string, (id: string) => Promise<unknown>]>([
    ["from the letter's own link", async (id) => stopNews(db, (await one<{ k: string }>(db, "select news_key as k from clinic.patients where id = $1", [id]))!.k)],
    ["on the patient's own page", (id) => setNews(db, id, false)],
  ])("switching news off drops what is waiting and stops every record with that address: %s", async (_, off) => {
    const mum = await person({ email: "family@example.com", news: true }); await person({ email: "family@example.com", news: true }); await person({ email: "else@example.com", news: true });
    for (const email of ["family@example.com", "else@example.com"]) for (const kind of ["campaign", "club", "confirm"]) await db.query("insert into clinic.outbox (kind, email, subject, body) values ($1, $2, 's', 'b')", [kind, email]);
    await off(mum); const waiting = await many<{ email: string; kind: string }>(db, "select email, kind from clinic.outbox where status = 'waiting' order by 1, 2");
    expect(waiting.filter((x) => x.email === "family@example.com").map((x) => x.kind), "their own visit's letter still goes").toEqual(["confirm"]); expect(waiting.filter((x) => x.email === "else@example.com")).toHaveLength(3);
    expect(await many(db, "select email from clinic.patients where news")).toEqual([{ email: "else@example.com" }]);
  });
  it("saving a record that never wanted news leaves the letters of the rest of the family alone", async () => {
    await person({ email: "family@example.com", news: true }); const child = await person({ email: "family@example.com" }); await db.query("insert into clinic.outbox (kind, email, subject, body) values ('campaign', 'family@example.com', 's', 'b')");
    await setNews(db, child, false); expect(await many(db, "select status from clinic.outbox")).toEqual([{ status: "waiting" }]); expect(await many(db, "select 1 from clinic.patients where news")).toHaveLength(1);
  });

  describe("a refund", () => {
    it("takes back the share it had earned, up to the cap, and never a gift card or a gift", async () => {
      await rules({ rates: { ...START.rates, injections: 3 }, cap: 1_000_000 }); const p = await member(), v = await visit(p); await useGift(db, doctor, await giftCard(await person(), 5_000_000), p); await giveCredit(db, doctor, p, 200_000, "هدیه"); const own = 5_200_000;
      await treat(p, { visit: v, toman: 100_000_000 }); expect((await pay(p, "pos", 100_000_000, v)).earned).toBe(1_000_000); expect(await ready(p)).toBe(own + 1_000_000);
      await pay(p, "pos", -25_000_000, v); expect(await ready(p), "a quarter").toBe(own + 750_000); await pay(p, "pos", -75_000_000, v); expect(await ready(p)).toBe(own);
    });
    it("takes the share back also when the treatment was crossed out first, and nothing from someone who had earned nothing", async () => {
      await rules({}); const p = await member(), v = await visit(p), t = await treat(p, { visit: v, toman: 10_000_000 }); expect((await pay(p, "pos", 10_000_000, v)).earned).toBe(300_000);
      await voidTreatment(db, doctor, t, "انجام نشد"); await pay(p, "pos", -10_000_000, v); expect(await ready(p)).toBe(0); expect(await owedBy(db, p)).toBe(0);
      const q = await person(), w = await visit(q); await treat(q, { visit: w, toman: 10_000_000 }); await pay(q, "pos", 10_000_000, w); await join(db, doctor, q, { news: false }); await giveCredit(db, doctor, q, 300_000, "هدیه"); await pay(q, "pos", -10_000_000, w); expect(await ready(q)).toBe(300_000);
    });
    it("can leave a day below zero, and that day can still be closed", async () => {
      await pay(await person(), "card", -2_000_000); const t = await takings(db, "karaj", today()); expect(t).toEqual({ pos: 0, card: -2_000_000, cash: 0 });
      await closeDay(db, desk, "karaj", today(), t, ""); expect(await closeOf(db, "karaj", today())).toMatchObject({ expected: t, counted: t }); expect(await openDays(db, ["karaj"], addDays(today(), 1))).toEqual([]);
    });
  });
  it("crossing out the sale of a gift card ends the card, and is refused once the card was used", async () => {
    await rules({}); const buyer = await person(), q = await member(), sale = async () => (await one<{ id: string }>(db, "select id from clinic.payments where patient_id = $1 and void_at is null", [buyer]))!.id;
    const first = await giftCard(buyer, 5_000_000); await voidLine(db, doctor, "payments", await sale(), "فروش اشتباه"); expect((await cardBy(db, first))!.state).toBe("ended"); await expect(useGift(db, desk, first, q)).rejects.toThrow("پیدا نشد"); expect(await ready(q)).toBe(0);
    const second = await giftCard(buyer, 3_000_000); await useGift(db, desk, second, q); await expect(voidLine(db, doctor, "payments", await sale(), "فروش اشتباه")).rejects.toThrow("استفاده شده"); expect((await takings(db, "karaj", today())).pos).toBe(3_000_000); expect(await ready(q)).toBe(3_000_000);
  });
  it("lets credit pay its share of a bill once, however often it is pressed, while a gift card may pay all of it", async () => {
    await rules({ share: 20 }); const press = async (p: string, most = Infinity) => { let total = 0; for (let i = 0; i < 40; i++) { const k = Math.min(most, await spendable(db, p, await owedBy(db, p))); if (!k) break; await expect(pay(p, "credit", k + 20_000_000)).rejects.toThrow("حداکثر"); await pay(p, "credit", k); total += k; } return total; };
    const p = await member(); await giveCredit(db, doctor, p, 20_000_000, "هدیه"); await bill(p, 10_000_000); expect(await press(p, 700_000)).toBe(2_000_000); expect(await owedBy(db, p)).toBe(8_000_000);
    const q = await member(); await useGift(db, doctor, await giftCard(await person(), 6_000_000), q); await bill(q, 5_000_000); expect(await press(q), "a whole bill").toBe(5_000_000);
    const r = await member(); await giveCredit(db, doctor, r, 20_000_000, "هدیه"); await useGift(db, doctor, await giftCard(await person(), 3_000_000), r); await bill(r, 10_000_000); expect(await press(r, 900_000), "the card and the share").toBe(5_000_000);
  });
  it("keeps credit inside its share of one bill on later days too", async () => {
    await rules({ share: 20 }); const p = await member(); await giveCredit(db, doctor, p, 20_000_000, "هدیه"); await bill(p, 10_000_000); let total = 0;
    for (let i = 0; i < 6; i++) { const day = addDays(today(), i), k = await spendable(db, p, await owedBy(db, p), day); if (k) await pay(p, "credit", k, null, day); total += k; }
    expect(total).toBe(2_000_000);
  });

  it("tells the office computer that a working day was cleared", async () => {
    const h = (opens: string, closes: string) => hours([{ office: "karaj", weekday: "Tue", opens, closes }, { office: "karaj", weekday: "Sat", opens: "13:00", closes: "20:00" }]), hub = await fresh();
    const send = async (after: string) => { const { rows } = await changes(db, after, "hub", true); await apply(hub, rows, { from: "cloud", unseen: "99999999", veiled: false, skew: 0 }); return rows; };
    await h("13:00", "20:00"); await send("0"); expect(Object.keys((await hoursOf(hub)).karaj).sort()).toEqual(["Sat", "Tue"]);
    const from = await cursor(db); await h("", ""); expect(Object.keys((await hoursOf(db)).karaj)).toEqual(["Sat"]); expect((await offers(db)).karaj.filter((o) => o.times).every((o) => weekdayOf(o.day) === "Sat")).toBe(true);
    expect((await send(from)).filter((r) => r.t === "hours").map((r) => r.k)).toContain("karaj|Tue"); expect(Object.keys((await hoursOf(hub)).karaj)).toEqual(["Sat"]); await hub.close();
  });
  it("hands over many small changes in pages of no more than four thousand rows, each row once", async () => {
    await db.query("insert into clinic.audit (staff_id, action) select $1, 'patient.open' from generate_series(1, 9000)", [doctor.id]); const all: Row[] = [], pages: number[] = [];
    for (let next: Page["next"] = { i: 0, k: "" }; next; ) { const page: Page = await changes(db, "0", "cloud", true, next); next = page.next; pages.push(page.rows.length); all.push(...page.rows); }
    expect(Math.max(...pages)).toBeLessThanOrEqual(4000); const audit = all.filter((r) => r.t === "audit").map((r) => r.k); expect(audit.length).toBe((await one<{ n: number }>(db, "select count(*)::int as n from clinic.audit"))!.n); expect(new Set(audit).size).toBe(audit.length);
  });
});
