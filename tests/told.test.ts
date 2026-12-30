/** The screens around the engine: whose notices someone sees, what they may choose and change, the open line, and what the two workers may keep. */
import { createECDH, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (jar.has(k) ? { name: k, value: jar.get(k)! } : undefined), set: (k: string, v: string, o?: { maxAge?: number }) => void (o?.maxAge === 0 ? jar.delete(k) : jar.set(k, v)) }), headers: async () => new Headers({ "x-forwarded-for": "192.0.2.7" }) }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: () => {} }));

import { events, wordsOf } from "@/content/notices";
import { POST as pushed } from "@/app/api/push/[id]/route";
import { GET as keyOf, POST as subscribe } from "@/app/api/push/route";
import { POST as renewed } from "@/app/api/push/renew/route";
import { GET as list, POST as look } from "@/app/clinic/notices/route";
import { GET as line } from "@/app/clinic/live/route";
import { quietHere } from "@/app/quiet";
import { addDays, nextOpen, today } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { eventSeen, tell } from "@/lib/books";
import { embeddedDb } from "@/lib/embedded";
import { apply } from "@/lib/hub";
import { forgetLines } from "@/lib/line";
import { openLine, openLines } from "@/lib/live";
import { remindOf } from "@/lib/instalments";
import { applyMigrations } from "@/lib/migrate";
import { addLine, answerMoney, discount, take, undoTake, voidLine } from "@/lib/money";
import { mailReceipt } from "@/lib/receipts";
import { letters, tellMessage, tellOffice } from "@/lib/mail";
import { answerPage, choicesBy, choose, failures, findHeard, myChoices, numbers, prefsOf, saveLimits, saveMedia, saveMine, saveWords, seeAll, sendAgain, testMine, timeline, toldPatient, toldStaff } from "@/lib/notice-room";
import { deliver, mailEvent, notify, practiceOf } from "@/lib/notify";
import { checkIn } from "@/lib/passes";
import { addPatient } from "@/lib/patients";
import { devicesOf, keepPush } from "@/lib/push";
import { openSession, type Staff } from "@/lib/staff";
import { toolOf } from "@/lib/tools";
import { createRequest, move } from "@/lib/visits";

const shared = globalThis as unknown as { clinicDb?: Db };
let mails: string[] = [], refuse = false;
beforeEach(() => {
  mails = []; refuse = false; jar.clear(); forgetLines();
  Object.assign(process.env, { CLINICAL_RECORDS: "on", RESEND_API_KEY: "k", MAIL_FROM: "clinic@example.com", DATABASE_URL: "in memory" });
  vi.stubGlobal("fetch", async (u: string, init: RequestInit = {}) => { if (!String(u).includes("resend")) return new Response(null, { status: 201 }); if (refuse) return new Response("no", { status: 422 }); if (String(u).endsWith("/emails")) mails.push(JSON.parse(String(init.body)).subject); return Response.json({ id: `e${Math.random()}` }); });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); for (const k of ["RESEND_API_KEY", "MAIL_FROM", "DATABASE_URL", "CLINIC_HUB", "CLINIC_DEMO", "VERCEL"]) delete process.env[k]; });
const browser = () => { const e = createECDH("prime256v1"); e.generateKeys(); return { endpoint: `https://fcm.googleapis.com/fcm/send/${randomBytes(12).toString("hex")}`, keys: { p256dh: e.getPublicKey("base64url"), auth: randomBytes(16).toString("base64url") } }; };
const ask = (url: string, body: object, h: Record<string, string> = {}) => new Request(`https://x.example${url}`, { method: "POST", headers: { "Content-Type": "application/json", ...h }, body: JSON.stringify(body) });

/** What someone reported from their page, and which row it became. */
const reported = async (...x: Parameters<typeof checkIn>) => { await checkIn(...x); return (await one<{ id: string }>(x[0], "select id from clinic.checkins where patient_id = $1 order by at desc limit 1", [x[1]]))!; };
describe("what people see of it", () => {
  let db: Db, doctor: Staff, desk: Staff, other: Staff, admin: Staff, k = 0;
  const day = nextOpen("karaj", addDays(today(), 3));
  const staff = async (name: string, role: Staff["role"], where: Staff["offices"]): Promise<Staff> => { const n = ++k, id = (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password, email, email_ok, alerts) values ($1, $2, $3, $4, 'x', $5, now(), '{}') returning id", [name, `0912100${String(1000 + n)}`, role, where, `${role}${n}@example.com`]))!.id; return { id, name, role, offices: where }; };
  const person = async (email: string | null = `q${++k}@example.com`, name = "سارا رستگار") => addPatient(db, doctor, "karaj", { name, mobile: `0913${String(2000000 + ++k)}`, birth_year: null, email });
  const asked = async (office: "karaj" | "tehran", name: string) => { const v = await createRequest(db, { office, day: nextOpen(office, addDays(today(), 3)), name, mobile: `0914${String(2000000 + ++k)}` }, "web"); if (!v.ok) throw new Error(v.why); await tellOffice(db, office, day, "fa", v.id); return v.id; };
  beforeAll(async () => {
    process.env.CLINICAL_RECORDS = "on";
    db = await embeddedDb(); await applyMigrations(db); shared.clinicDb = db;
    await db.query("insert into clinic.settings (key, value) values ('notices', $1)", [JSON.stringify({ quiet: { from: "03:00", to: "03:00" }, news: { from: "00:00", to: "23:59" } })]);
    doctor = await staff("دکتر آزمایشی", "doctor", ["karaj", "tehran"]); desk = await staff("دستیار کرج", "assistant", ["karaj"]); other = await staff("دستیار تهران", "assistant", ["tehran"]); admin = await staff("مدیر", "admin", ["karaj", "tehran"]);
  }, 60_000);
  const signIn = async (s: Staff) => { await db.query("update clinic.staff set email_ok = now() where id = $1", [s.id]); jar.set("clinic", await openSession(db, s.id)); };

  it("puts several of a kind in one line, with who they are about, and shows each office only its own", async () => {
    for (const n of ["مینا صدر", "ترانه کاویان"]) await asked("karaj", n);
    const t = await asked("tehran", "نگار پارسا");
    const a = await toldStaff(db, desk), b = await toldStaff(db, other);
    expect([a.unread, a.items[0]!.n, a.items[0]!.title, a.items[0]!.href]).toEqual([1, 2, "۲ درخواست نوبت تازه", "/clinic/calendar?view=waiting"]);
    expect(a.items[0]!.line).toContain("مینا صدر"); expect(a.items[0]!.line).not.toContain("نگار");
    expect([b.unread, b.items[0]!.n, b.items[0]!.href]).toEqual([1, 1, `/clinic/calendar?view=waiting#v-${t}`]);
    // The names are read for the screen and are nowhere in what was kept.
    expect(JSON.stringify(await many(db, "select title, line, key from clinic.notices"))).not.toMatch(/مینا|ترانه|نگار/);
    // An assistant who no longer works at that office no longer reads its news.
    expect((await toldStaff(db, { ...desk, offices: ["tehran"] })).items).toEqual([]);
    await seeAll(db, `staff:${desk.id}`);
    const seen = await toldStaff(db, desk); expect([seen.unread, seen.items.length]).toEqual([0, 2]);
    expect((await toldStaff(db, other)).unread).toBe(1);
  });
  it("opens only one's own notice, over the internet too", async () => {
    await signIn(other);
    const mine = (await (await list()).json()) as { items: { id: string }[] }, theirs = (await one<{ id: string }>(db, "select id from clinic.notices where staff_id = $1 limit 1", [desk.id]))!.id;
    await look(ask("/clinic/notices", { open: theirs })); await look(ask("/clinic/notices", { open: mine.items[0]!.id }));
    expect(await one(db, "select opened_at from clinic.notices where id = $1", [theirs])).toEqual({ opened_at: null });
    expect((await one<{ opened_at: Date }>(db, "select opened_at from clinic.notices where id = $1", [mine.items[0]!.id]))!.opened_at).toBeInstanceOf(Date);
    jar.clear(); expect([(await list()).status, (await look(ask("/clinic/notices", { all: 1 }))).status]).toEqual([401, 401]);
  });

  it("answers a question from a patient's page once, on that page, and tells the phone only that there is an answer", async () => {
    const p = await person(), q = await reported(db, p, "question", [], "بعد از ژل ورم دارم، طبیعی است؟");
    await expect(answerPage(db, other, q.id, "بله، تا سه روز")).rejects.toThrow(); await expect(answerPage(db, admin, q.id, "بله، تا سه روز")).rejects.toThrow();
    await answerPage(db, desk, q.id, "بله، تا سه روز. اگر بیشتر شد زنگ بزنید.");
    await expect(answerPage(db, desk, q.id, "بله")).rejects.toThrow("همین حالا");
    const t = await toldPatient(db, { id: p, scope: "full" });
    expect([t.unread, t.items[0]!.talk]).toEqual([1, { asked: "بعد از ژل ورم دارم، طبیعی است؟", answer: "بله، تا سه روز. اگر بیشتر شد زنگ بزنید." }]);
    // Someone who came with the member card sees nothing about health.
    expect((await toldPatient(db, { id: p, scope: "club" } as Parameters<typeof toldPatient>[1])).items).toEqual([]);
    await deliver(db);
    const letter = await one<{ subject: string; body: string }>(db, "select o.subject, o.body from clinic.outbox o join clinic.notice_sends s on s.id = o.id join clinic.notices n on n.id = s.notice_id where n.about = $1", [`answer:${q.id}`]);
    expect(`${letter!.subject} ${letter!.body}`).not.toMatch(/ورم|ژل|سه روز/);
    // The office's own notice went with it.
    expect((await toldStaff(db, desk)).items.filter((x) => x.event === "page.question")).toEqual([]);
    const w = await reported(db, p, "", ["pain"], "");
    await expect(answerPage(db, desk, w.id, "چیزی نیست")).rejects.toThrow(); await expect(answerPage(db, doctor, w.id, "همین حالا زنگ می‌زنم")).resolves.toBeUndefined();
  });

  it("lets a letter's link change what its own person hears, and nothing else", async () => {
    const p = await person(), key = (await one<{ news_key: string }>(db, "select news_key from clinic.patients where id = $1", [p]))!.news_key;
    expect(await choicesBy(db, "x")).toBeNull(); expect(await choicesBy(db, p)).toBeNull();
    expect((await choicesBy(db, key))!.on).toEqual({ visit: { email: true, push: true }, care: { email: true, push: true }, news: { email: false, push: false } });
    await choose(db, key, "news", "email", true);
    expect([(await one<{ news: boolean }>(db, "select news from clinic.patients where id = $1", [p]))!.news, (await choicesBy(db, key))!.on.news]).toEqual([true, { email: true, push: false }]);
    await choose(db, key, "news", "push", true); await choose(db, key, "news", "email", false);
    // One way left is still a yes, and it is only that way.
    const only = await notify(db, "news.letter", { to: { patient: p }, key: "only", words: { title: "خبر", letter: { subject: "خبر", body: "متن" } } });
    expect(only.went).toBe(1); expect(await one(db, "select s.state, s.why from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id where n.key like 'news.letter only%' and s.medium = 'email'")).toEqual({ state: "skipped", why: "chose-off" });
    await choose(db, key, "news", "push", false);
    expect((await one<{ news: boolean }>(db, "select news from clinic.patients where id = $1", [p]))!.news).toBe(false);
    // A yes said later at the desk means letters again, as on the first day.
    await db.query("update clinic.patients set news = true where id = $1", [p]); expect((await choicesBy(db, key))!.on.news).toEqual({ email: true, push: false });
    await choose(db, key, "care", "email", false);
    expect((await notify(db, "care.how", { to: { patient: p }, key: "c", facts: { link: "x", signs: "x", phones: "x" } }))).toMatchObject({ people: 1 });
    expect(await one(db, "select s.state, s.why from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id where n.event = 'care.how' and n.patient_id = $1 and s.medium = 'email'", [p])).toEqual({ state: "skipped", why: "chose-off" });
    for (const [g, m] of [["money", "email"], ["visit", "sms"], ["__proto__", "email"]]) await expect(choose(db, key, g!, m!, true)).rejects.toThrow();
    // Someone without a record holds the key of one visit, and only that is theirs to choose.
    const v = await asked("karaj", "بی پرونده"); await choose(db, v, "visit", "push", false); await expect(choose(db, v, "news", "email", true)).rejects.toThrow();
    expect((await choicesBy(db, v))).toMatchObject({ record: false, on: { visit: { email: true, push: false } } });
  });

  it("keeps only what someone changed, and never lets a warning reach the doctor by no way at all", async () => {
    const before = await myChoices(db, doctor), all = Object.fromEntries(before.rows.flatMap((r) => r.media.map((m) => [`${m.id}.${r.id}`, m.on ? "yes" : "no"]))), quiet = { on: true, from: "23:00", to: "07:00" };
    await saveMine(db, doctor, { set: all, quiet, wakes: true }); expect((await prefsOf(db, `staff:${doctor.id}`)).set).toEqual({});
    const dark = Object.fromEntries(Object.keys(all).map((x) => [x, x.endsWith(".warning") ? "no" : all[x]!]));
    // By email only whoever is ticked hears, so for this doctor the phone is the last way left.
    await expect(saveMine(db, doctor, { set: dark, quiet, wakes: true })).rejects.toThrow("هشدار");
    await saveMine(db, doctor, { set: { ...all, "push.page.question": "yes", "push.message.doctor": "no" }, quiet: { ...quiet, on: false }, wakes: false });
    expect(await prefsOf(db, `staff:${doctor.id}`)).toMatchObject({ set: { "push.message.doctor": false }, quiet: null, wakes: false });
    await expect(saveMine(db, doctor, { set: all, quiet: { on: true, from: "25:00", to: "" }, wakes: true })).rejects.toThrow();
    await saveMine(db, doctor, { set: all, quiet: { ...quiet, on: false }, wakes: true });
  });
  it("lets the doctor word what patients read, the admin the rest, and an assistant nothing", async () => {
    const w = wordsOf("visit.confirmed", "fa"), words = { title: w.title, line: w.line, subject: "نوبت شما در مطب ثبت شد: {وقت}", body: w.letter!.body };
    await expect(saveWords(db, desk, "visit.confirmed", "fa", words)).rejects.toThrow(); await expect(saveWords(db, admin, "visit.confirmed", "fa", words)).rejects.toThrow();
    await saveWords(db, doctor, "visit.confirmed", "fa", words);
    // Only the changed line is hers. The rest follows ours.
    expect((await practiceOf(db)).words).toEqual({ "visit.confirmed": { fa: { subject: words.subject } } });
    const p = await person(), v = await createRequest(db, { office: "karaj", day, name: "سارا رستگار", mobile: (await one<{ mobile: string }>(db, "select mobile from clinic.patients where id = $1", [p]))!.mobile }, "phone", new Date(), { patient: p }); if (!v.ok) throw new Error(v.why);
    await move(db, desk, v.id, "confirmed", "16:00"); await deliver(db); expect(mails.some((x) => x.startsWith("نوبت شما در مطب ثبت شد: "))).toBe(true);
    await expect(saveWords(db, doctor, "visit.confirmed", "fa", { ...words, body: "منتظرتان هستیم" })).rejects.toThrow("بماند");
    await expect(saveWords(db, doctor, "visit.confirmed", "fa", { ...words, subject: "نوبت بوتاکس شما ثبت شد: {وقت}" })).rejects.toThrow("بوتاکس");
    await saveWords(db, doctor, "visit.confirmed", "fa", null); expect((await practiceOf(db)).words).toEqual({});
    const mine = wordsOf("message.new", "fa"); await saveWords(db, admin, "message.new", "fa", { title: "پیامی در صندوق است", line: mine.line, subject: mine.letter?.subject ?? "", body: mine.letter?.body ?? "" }); await saveWords(db, admin, "message.new", "fa", null);
  });
  it("switches ways and limits, and keeps a loud way for a warning", async () => {
    await expect(saveMedia(db, desk, "visit.asked", [])).rejects.toThrow(); await expect(saveMedia(db, doctor, "warning", ["app"])).rejects.toThrow("ایمیل یا اعلان"); await expect(saveMedia(db, doctor, "nothing", [])).rejects.toThrow();
    await saveMedia(db, admin, "visit.asked", []); expect((await practiceOf(db)).media["visit.asked"]).toEqual(["app"]);
    await saveMedia(db, doctor, "plan.ready", ["app", "push", "email"]); expect((await practiceOf(db)).media["plan.ready"]).toEqual(["app", "push", "email"]);
    const x = { quiet: { from: "22:00", to: "09:00" }, news: { from: "10:00", to: "20:00", max: 4, days: 30 }, climb: 10 };
    for (const bad of [{ ...x, climb: 1 }, { ...x, news: { ...x.news, from: "21:00" } }, { ...x, news: { ...x.news, max: 99 } }, { ...x, quiet: { from: "", to: "09:00" } }]) await expect(saveLimits(db, doctor, bad)).rejects.toThrow();
    await expect(saveLimits(db, desk, x)).rejects.toThrow();
    await saveLimits(db, admin, { ...x, quiet: { from: "03:00", to: "03:00" }, news: { ...x.news, from: "00:00", to: "23:59", max: 3 } }); expect((await practiceOf(db)).news.max).toBe(3);
    expect((await many<{ action: string }>(db, "select action from clinic.audit where action = 'notices.save'")).length).toBeGreaterThan(4);
  });

  it("says what failed, once a day to the admin, and offers the one thing that helps", async () => {
    const p = await person(), about = `visit:${p}` as const;
    refuse = true; await notify(db, "care.review", { to: { patient: p }, about, facts: { link: "x", phone: "x" } });
    for (let i = 0; i < 6; i++) { await db.query("update clinic.outbox set handed_at = now() - interval '2 hours' where status = 'waiting'"); await deliver(db); }
    const [f] = await failures(db); expect(f).toMatchObject({ who: "سارا رستگار", medium: "ایمیل", act: "again" });
    const lost = () => many(db, "select 1 from clinic.notices where event = 'notices.failed'");
    expect(await lost()).toHaveLength(1); expect((await toldStaff(db, admin)).items.some((x) => x.event === "notices.failed")).toBe(true);
    refuse = false; await expect(sendAgain(db, desk, f!.id)).rejects.toThrow(); await sendAgain(db, admin, f!.id); await deliver(db);
    expect(await one(db, "select state from clinic.notice_sends where id = $1", [f!.id])).toEqual({ state: "sent" });
    const id = (await one<{ provider_id: string }>(db, "select provider_id from clinic.outbox where id = $1", [f!.id]))!.provider_id;
    await mailEvent(db, { type: "email.bounced", data: { email_id: id, bounce: { type: "Permanent" } } }); expect((await failures(db))[0]).toMatchObject({ act: "address", href: `/clinic/patients/${p}` }); expect(await lost()).toHaveLength(1);
    const n = await numbers(db, 7); expect(n.media.find((m) => m.id === "email")!.failed).toBeGreaterThan(0); expect(n.days).toHaveLength(7);
  });
  it("hears of a letter also when the news is faster than our own note of its number", async () => {
    const p = await person(); await notify(db, "care.review", { to: { patient: p }, about: "letter:early", facts: { link: "x", phone: "x" } });
    const id = (await one<{ id: string }>(db, "select s.id from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id where n.about = 'letter:early' and s.medium = 'email'"))!.id, news = mailEvent(db, { type: "email.delivered", data: { email_id: "early-1" } });
    await db.query("update clinic.outbox set status = 'handed', provider_id = 'early-1', handed_at = now() where id = $1", [id]); await news;
    expect(await one(db, "select state from clinic.notice_sends where id = $1", [id])).toEqual({ state: "reached" });
  });
  it("shows what one person was told to whoever may open them", async () => {
    const p = await person(); await db.query("update clinic.patients set office = 'karaj' where id = $1", [p]); await notify(db, "visit.confirmed", { to: { patient: p }, key: "t", facts: { when: "x", place: "x", link: "x", office: "x", page: "" } });
    const t = await timeline(db, desk, `patient:${p}`); expect(t.items[0]!.steps.map((x) => x.medium)).toContain("ایمیل"); expect(t.items[0]!.steps.every((x) => x.said)).toBe(true);
    await expect(timeline(db, other, `patient:${p}`)).rejects.toThrow(); await expect(timeline(db, desk, `staff:${doctor.id}`)).rejects.toThrow(); await expect(timeline(db, doctor, "staff:x")).rejects.toThrow();
    expect((await timeline(db, desk, `staff:${desk.id}`)).name).toBe("دستیار کرج"); expect((await findHeard(db, "دستیار%")).length).toBe(2); expect((await findHeard(db, "%")).length).toBeGreaterThan(4);
  });
  it("tries every way to oneself and says which did not work", async () => {
    const out = await testMine(db, desk); expect(out.map((x) => [x.medium, x.why])).toEqual([["push", "no-device"], ["email", null]]);
  });

  it("gives a person's agent the same, and asks before anything reaches a patient or changes a rule", async () => {
    const p = await person(), c = { db, s: desk }, run = (n: string, x: object, s = desk) => (toolOf(n)!.run as (c: object, x: object) => Promise<Record<string, unknown>>)({ db, s }, x), say = (n: string, x: object, s = doctor) => (toolOf(n)!.say as (c: object, x: object) => Promise<[string, string][]>)({ db, s }, x);
    const q = await reported(db, p, "question", [], "کی بیایم؟"); expect(((await run("my_notices", {})).notices as { title: string }[]).length).toBeGreaterThan(0);
    expect(await say("answer_checkin", { checkin_id: q.id, text: "شنبه" }, desk)).toEqual([["به", "سارا رستگار"], ["سؤال", "کی بیایم؟"], ["پاسخ", "شنبه"]]);
    await run("answer_checkin", { checkin_id: q.id, text: "شنبه" }); await expect(run("answer_checkin", { checkin_id: q.id, text: "شنبه" })).rejects.toThrow();
    expect(await run("heard_by_patient", { patient_id: p })).toMatchObject({ told: [{ what: expect.any(String) }] }); await expect(run("heard_by_patient", { patient_id: p }, other)).rejects.toThrow();
    await run("see_notices", {}); expect((await toldStaff(c.db, desk)).unread).toBe(0);
    expect(await run("notice_report", {}, admin)).toMatchObject({ rules: { news_at_most: 3 } });
    expect((await say("set_notice_limits", { news_at_most: 2 }))[1]![1]).toContain("حداکثر ۲ بار"); await run("set_notice_limits", { news_at_most: 2 }, doctor); expect((await practiceOf(db)).news).toMatchObject({ max: 2, days: 30, from: "00:00" });
    await expect(run("set_notice_ways", { event: "warning", ways: [] }, doctor)).rejects.toThrow(); await expect(run("word_notice", { event: "visit.confirmed", subject: "سلام" }, admin)).rejects.toThrow();
    expect(await say("word_notice", { event: "visit.confirmed", original: true })).toEqual([["خبر", expect.any(String)], ["متن", "برگشت به متن اول"]]);
  });

  describe("money", () => {
    const M = 1_000_000, bill = async (toman = 10 * M) => { const p = await person(), at = { patient: p, visit: null, office: "karaj" }; await addLine(db, doctor, at, { label: "کار", toman }); return { p, at }; };
    const heard = (event: string, s: Staff) => many<{ title: string; line: string; href: string; settled_why: string | null; id: string; about: string | null }>(db, "select id, title, line, href, settled_why, about from clinic.notices where event = $1 and staff_id = $2 order by made_at desc", [event, s.id]);
    it("tells the doctor what waits for her, and whoever asked what she said, with no amount on a locked phone", async () => {
      const { p, at } = await bill(); await keepPush(db, { staff: doctor.id }, browser());
      expect(await discount(db, desk, at, { percent: 40, why: "دوست خانوادگی" })).toMatchObject({ asked: true });
      const [ask] = await heard("money.ask", doctor); expect(ask!.line).toBe("تخفیف، ۴٬۰۰۰٬۰۰۰ تومان، از دستیار کرج"); expect(await heard("money.ask", admin)).toEqual([]);
      // Why someone gets a discount can say a lot about them. It stands in the books and nowhere else.
      expect(JSON.stringify(ask)).not.toContain("خانوادگی");
      for (const e of ["money.ask", "money.answered", "money.unusual"] as const) expect(events[e].bell).not.toMatch(/[{\d۰-۹]|تومان/);
      await answerMoney(db, doctor, ask!.about!.slice(9), true); await expect(answerMoney(db, doctor, ask!.about!.slice(9), true)).rejects.toThrow();
      expect((await heard("money.ask", doctor))[0]!.settled_why).toBe("answered"); expect(await heard("money.answered", desk)).toMatchObject([{ line: "تخفیف ۴٬۰۰۰٬۰۰۰ تومان: تأیید شد", href: `/clinic/patients/${p}` }]);
      // She said yes to it herself, so it is nothing unusual to her.
      expect(await heard("money.unusual", doctor)).toEqual([]);
    });
    it("tells her of something unusual once, not of what she did herself, and lets it go when it was looked at", async () => {
      const { at } = await bill(), a = await take(db, desk, at, [{ method: "pos", toman: 2 * M }]), b = await take(db, doctor, at, [{ method: "pos", toman: 3 * M }]);
      await undoTake(db, desk, a.receipt!).catch(() => voidLine(db, doctor, "payments", a.payments[0]!, "اشتباه")); await voidLine(db, doctor, "payments", b.payments[0]!, "اشتباه");
      const before = (await heard("money.unusual", doctor)).length, e = { kind: "difference", about: "karaj 2027-01-09", office: "karaj", toman: -350_000, staff: desk.id } as const;
      await tell(db, e); await tell(db, e); const list = await heard("money.unusual", doctor);
      expect(list).toHaveLength(before + 1); expect(list[0]!.line).toBe("صندوق با ثبت‌ها فرق داشت، ۳۵۰٬۰۰۰ تومان، مطب کرج");
      await eventSeen(db, admin, list[0]!.about!.slice(6)); expect((await heard("money.unusual", doctor))[0]!.settled_why).toBe("handled");
      // Told again after that, it stays quiet: it is the same event.
      await tell(db, e); expect(await heard("money.unusual", doctor)).toHaveLength(before + 1);
      // One kind, and hers to switch off.
      expect((await myChoices(db, doctor)).rows.map((r) => r.id)).toEqual(expect.arrayContaining(["money.unusual", "money.ask"]));
      await saveMedia(db, doctor, "money.unusual", []); expect((await practiceOf(db)).media["money.unusual"]).toEqual(["app"]);
    });
    it("sends a receipt and a reminder with the person's own choice, and tells the desk when it did not go", async () => {
      const { p, at } = await bill(), a = await take(db, desk, at, [{ method: "pos", toman: 2 * M }]); await mailReceipt(db, desk, a.receipt!); await mailReceipt(db, desk, a.receipt!);
      expect(await many(db, "select n.settled_why is null as stands, o.kind, o.status from clinic.notices n join clinic.notice_sends s on s.notice_id = n.id and s.medium = 'email' join clinic.outbox o on o.id = s.id where n.event = 'money.receipt' and n.patient_id = $1 order by n.made_at", [p])).toEqual([{ stands: false, kind: "receipt", status: "dropped" }, { stands: true, kind: "receipt", status: "waiting" }]);
      const line = (await toldPatient(db, { id: p, scope: "full" })).items[0]!; expect([line.title, line.line.startsWith("۲٬۰۰۰٬۰۰۰ تومان، "), line.href]).toEqual(["رسید پرداخت شما", true, `/me/receipt/${a.receipt}`]);
      const key = (await one<{ news_key: string }>(db, "select news_key from clinic.patients where id = $1", [p]))!.news_key; await choose(db, key, "visit", "email", false);
      const shares = () => many(db, "select 1 from clinic.shares where ref = $1", [a.receipt]), was = (await shares()).length;
      await expect(mailReceipt(db, desk, a.receipt!)).rejects.toThrow("خودش"); expect(await shares()).toHaveLength(was);
      const words = "سلام، وقت بخیر. ۸ میلیون تومان مانده است."; await expect(remindOf(db, desk, p, "mail", words)).rejects.toThrow("خودش"); expect(await many(db, "select 1 from clinic.audit where patient_id = $1 and action = 'money.asked'", [p])).toEqual([]);
      await choose(db, key, "visit", "email", true); await remindOf(db, desk, p, "mail", words); await deliver(db); expect(mails).toContain("یادآوری از مطب");
    });
    it("carries a request from the office computer to her phone, and her answer back", async () => {
      const id = crypto.randomUUID(), now = new Date().toISOString(), p = await person(), row = (state: string, more = {}) => ({ t: "money_asks", k: id, at: new Date().toISOString(), r: { id, kind: "refund", office: "karaj", patient_id: p, toman: 500_000, why: "x", input: {}, staff_id: desk.id, state, at: now, ...more } }), from = crypto.randomUUID();
      const go = (r: object) => apply(db, [r as never], { from, unseen: "0", veiled: false, skew: 0 });
      await go(row("waiting")); await go(row("waiting")); expect((await heard("money.ask", doctor)).filter((x) => x.about === `approval:${id}`)).toMatchObject([{ settled_why: null }]);
      await go(row("no", { closed_by: doctor.id, closed_at: now })); expect((await heard("money.ask", doctor)).filter((x) => x.about === `approval:${id}`)).toMatchObject([{ settled_why: "answered" }]);
      expect((await heard("money.answered", desk))[0]!.line).toBe("برگشت پول ۵۰۰٬۰۰۰ تومان: تأیید نشد");
    });
  });

  it("tells those at the office computer what arrived while they were apart, in one burst, and nothing that is old or answered", async () => {
    process.env.CLINIC_HUB = "1"; await seeAll(db, `staff:${desk.id}`);
    const now = new Date().toISOString(), old = new Date(Date.now() - 9 * 86400_000).toISOString(), visit = (over: object) => { const id = crypto.randomUUID(), n = ++k; return { t: "visits", k: id, at: now, r: { id, code: `B${n}`, office: "karaj", day, clock: null, minutes: 20, name: "نفر", mobile: `0916${String(1000000 + n)}`, status: "new", source: "web", lang: "fa", news: false, created_at: now, updated_at: now, ...over } }; };
    const letter = (over: object) => { const id = crypto.randomUUID(); return { t: "messages", k: id, at: now, r: { id, channel: "telegram", who: "نفر", body: "سلام", need: "assistant", status: "open", created_at: now, ...over } }; };
    const rows = [...Array.from({ length: 5 }, () => visit({})), visit({ created_at: old }), visit({ status: "confirmed", clock: "15:00" }), visit({ office: "tehran" }), letter({}), letter({ status: "done", closed_at: now }), letter({ created_at: old })];
    await apply(db, rows, { from: "cloud", unseen: "0", veiled: false, skew: 0 }); await apply(db, rows, { from: "cloud", unseen: "0", veiled: false, skew: 0 });
    const fresh = (await toldStaff(db, desk)).items.filter((x) => x.fresh);
    expect(fresh.map((x) => [x.event, x.n]).sort()).toEqual([["message.new", 1], ["visit.asked", 5]]);
    // Nothing leaves an office computer by itself.
    expect(mails).toEqual([]); expect(await many(db, "select 1 from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id where n.staff_id = $1 and s.medium <> 'app' and s.state <> 'skipped' and n.made_at > now() - interval '1 minute' and n.about = any($2)", [desk.id, rows.map((r) => `${r.t === "visits" ? "visit" : "message"}:${r.k}`)])).toEqual([]);
    delete process.env.CLINIC_HUB;
  });

  it("gives a browser to whoever is really here, and says when it is no longer theirs", async () => {
    const sub = browser(), post = async (b: object, h = {}) => { const r = await subscribe(ask("/api/push", b, h)); return r.status === 200 ? ((await r.json()) as object) : r.status; };
    expect((await (await keyOf()).json()).key).toMatch(/^[\w-]{80,}$/);
    expect([await post({ as: "staff", sub }), await post({ as: "me", sub }), await post({ as: "visit", visit: crypto.randomUUID(), sub }), await post({ as: "admin", sub }), await post({ as: "staff", sub }, { "Sec-Fetch-Site": "cross-site" })]).toEqual([401, 401, 401, 401, 403]);
    await signIn(desk);
    expect(await post({ as: "staff", sub: { ...sub, endpoint: "https://evil.example/x" } })).toBe(422);
    expect([await post({ as: "staff", check: sub.endpoint }), await post({ as: "staff", sub, label: "کروم<script>" }), await post({ as: "staff", check: sub.endpoint })]).toEqual([{ is: "unknown" }, { ok: true }, { is: "mine" }]);
    expect((await devicesOf(db, { staff: desk.id }))[0]!.label).toBe("کرومscript");
    // A colleague signs in at the same browser: it stops ringing for the first one, and asks before it rings for the second.
    await signIn(admin); expect(await post({ as: "staff", check: sub.endpoint })).toEqual({ is: "ended" }); expect(await devicesOf(db, { staff: desk.id })).toEqual([]);
    await post({ as: "staff", sub, shared: true }); expect(await devicesOf(db, { staff: admin.id })).toMatchObject([{ shared: true }]);
    const next = browser(); expect([(await renewed(ask("/api/push/renew", { old: sub.endpoint, sub: next }))).status, (await renewed(ask("/api/push/renew", { old: "https://fcm.googleapis.com/none", sub: browser() }))).status, (await renewed(ask("/api/push/renew", { old: next.endpoint, sub: {} }))).status]).toEqual([204, 404, 422]);
    // Signing out ends it here, without a script.
    await quietHere("staff"); expect(await devicesOf(db, { staff: admin.id })).toEqual([]); expect([...jar.keys()]).toEqual(["clinic"]);
    // Someone who has just booked is rung about that visit alone.
    const v = await asked("karaj", "تازه وارد"), mine = browser(); expect(await post({ as: "visit", visit: v, sub: mine })).toEqual({ ok: true }); expect(await devicesOf(db, { visit: v })).toHaveLength(1);
    process.env.CLINIC_HUB = "1"; expect([(await (await keyOf()).json()).key, await post({ as: "staff", sub })]).toEqual([null, 403]);
  });
  it("hears from a phone what it showed, and answers whether the matter still stands", async () => {
    const p = await person(null); await keepPush(db, { patient: p }, browser()); await notify(db, "plan.ready", { to: { patient: p }, about: "plan:here", facts: { link: "x" } }); await deliver(db, new Date(Date.now() + 1000));
    const id = (await one<{ id: string }>(db, "select s.id from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id where n.about = 'plan:here' and s.medium = 'push'"))!.id, tell = async (i: string, did: string) => { const r = await pushed(ask(`/api/push/${i}`, { did }), { params: Promise.resolve({ id: i }) }); return r.status === 200 ? ((await r.json()) as { still: boolean }).still : r.status; };
    expect([await tell(id, "shown"), await tell(id, "opened"), await tell(id, "shown"), await tell(id, "deleted"), await tell(crypto.randomUUID(), "shown"), await tell("../x", "opened")]).toEqual([true, true, false, 422, false, false]);
    expect(await one(db, "select state from clinic.notice_sends where id = $1", [id])).toEqual({ state: "opened" });
  });

  it("tells an open screen within two seconds, carries nothing but numbers, and closes for whoever may no longer listen", async () => {
    await signIn(desk); const stop = new AbortController(), res = await line({ signal: stop.signal } as Request), text = new TextDecoder(), r = res.body!.getReader();
    let got = ""; const until = async (w: string, ms = 5_000) => { const t = Date.now(); while (!got.includes(w) && Date.now() - t < ms) { const x = await Promise.race([r.read(), new Promise<{ done: true; value?: undefined }>((ok) => setTimeout(() => ok({ done: true }), ms))]); if (x.value) got += text.decode(x.value); if (x.done) break; } return Date.now() - t; };
    expect([res.status, res.headers.get("content-type"), res.headers.get("cache-control")]).toEqual([200, "text/event-stream; charset=utf-8", "private, no-store, no-transform"]);
    await until("event: hello"); expect(openLines()).toBe(1); got = "";
    const m = (await one<{ id: string }>(db, "insert into clinic.messages (channel, who, body, need) values ('phone', 'مهسا', 'نوبت می‌خواهم', 'assistant') returning id"))!.id; await tellMessage(db, m);
    const took = await until("event: told"); expect(got).toMatch(/event: told\ndata: \{"t":"\d+"\}/); expect(took).toBeLessThan(2_600); expect(got).not.toMatch(/مهسا|نوبت/);
    stop.abort(); expect(openLines()).toBe(0);
    jar.clear(); expect((await line(new Request("https://x.example/clinic/live"))).status).toBe(401);
    // Where a line cannot be held, the screen is told to ask instead.
    Object.assign(process.env, { CLINIC_DEMO: "1", VERCEL: "1" }); expect(openLine({ ref: "x", all: false, t: "0", n: "0", still: async () => true, signal: stop.signal }).status).toBe(204);
  }, 15_000);
  it("remembers who is looking, so that their phone stays silent for what they can see", async () => {
    await letters(db, await asked("karaj", "حاضر")); expect((await one<{ here: boolean }>(db, "select here_at > now() - interval '70 seconds' as here from clinic.notice_prefs where person = $1", [`staff:${desk.id}`]))?.here).toBe(true);
  });
});

/** The workers as a browser runs them, with everything they touch written down. */
describe("the workers", () => {
  type Shown = { title: string; o: { body: string; tag: string; data: { u: string; k?: string } }; close: () => void };
  const worker = (file: string, scope: string, o: { pages?: { url: string; focused: boolean; hears?: boolean }[]; answer?: object } = {}) => {
    const on = new Map<string, (e: object) => void>(), shown: Shown[] = [], opened: string[] = [], focused: string[] = [], told: object[] = [], kept: string[] = [], called: string[] = [];
    const clients = { matchAll: async () => (o.pages ?? []).map((p) => ({ ...p, focus: async () => { focused.push(p.url); }, postMessage: (d: object, ports?: { postMessage: (x: string) => void }[]) => { told.push(d); if (p.hears) ports?.[0]?.postMessage("ok"); } })), openWindow: async (u: string) => { opened.push(u); }, claim: async () => {} };
    const store = new Map<string, unknown>(), indexedDB = { open: () => { const r = { result: { createObjectStore() {}, transaction: () => { const t = { oncomplete: () => {}, onerror: () => {}, objectStore: () => ({ get: (key: string) => ({ result: store.get(key) }), put: (v: unknown, key: string) => { store.set(key, v); return {}; } }) }; setTimeout(() => t.oncomplete()); return t; } }, onsuccess: () => {}, onerror: () => {}, onupgradeneeded: () => {} }; setTimeout(() => r.onsuccess()); return r; } };
    const self = { registration: { scope: `https://x.example${scope}`, showNotification: async (title: string, n: Shown["o"]) => { const same = shown.findIndex((x) => x.o.tag === n.tag), row = { title, o: n, close: () => { const i = shown.indexOf(row); if (i >= 0) shown.splice(i, 1); } }; if (same >= 0) shown.splice(same, 1); shown.push(row); }, getNotifications: async ({ tag }: { tag: string }) => shown.filter((x) => x.o.tag === tag).map((x) => ({ data: x.o.data, close: x.close })) }, location: new URL("https://x.example/"), clients, skipWaiting: async () => {}, addEventListener: (n: string, f: (e: object) => void) => void on.set(n, f) };
    const ctx = { self, indexedDB, URL, Promise, setTimeout, clearTimeout, MessageChannel: class { port1 = { onmessage: () => {} }; port2 = { postMessage: () => setTimeout(() => this.port1.onmessage()) }; }, AbortSignal, JSON, encodeURIComponent, navigator: { userAgent: "Chrome" }, caches: { open: async (n: string) => { kept.push(n); return { match: async () => undefined, keys: async () => [] }; }, keys: async () => [] }, fetch: async (u: string) => { called.push(String(u)); return Response.json(o.answer ?? { still: true }); }, importScripts: (f: string) => runInNewContext(readFileSync(`public${f}`, "utf8"), ctx) };
    runInNewContext(readFileSync(`public${file}`, "utf8"), ctx);
    const fire = async (n: string, e: object) => { const waits: Promise<unknown>[] = []; on.get(n)!({ ...e, waitUntil: (p: Promise<unknown>) => waits.push(p) }); await Promise.all(waits); };
    return { on, shown, opened, focused, told, kept, called, store, push: (d: unknown) => fire("push", { data: { json: () => { if (typeof d === "string") throw new Error("no"); return d; } } }), touch: () => fire("notificationclick", { notification: { data: shown[0]!.o.data, close: shown[0]!.close } }), say: (d: object) => fire("message", { data: d }) };
  };
  const bell = { t: "مطب دکتر مریم حاجی‌بابایی", b: "پیامی از مطب دارید.", u: "/me#told", g: "matab", k: "a", l: "fa" };

  it("has a worker for patients that takes no part in loading a page and keeps none", async () => {
    const w = worker("/me/sw.js", "/me"); expect(w.on.has("fetch")).toBe(false);
    await w.push(bell); await w.push({ ...bell, k: "b" }); expect(w.shown).toHaveLength(1); expect(w.shown[0]).toMatchObject({ title: bell.t, o: { body: bell.b, data: { u: "/me#told", k: "b" } } });
    expect(w.kept).toEqual([]); expect(readFileSync("public/me/sw.js", "utf8") + readFileSync("public/bell.js", "utf8")).not.toContain("caches");
  });
  it("shows something harmless for a message it cannot read, and takes back what was settled meanwhile", async () => {
    const w = worker("/me/sw.js", "/me"); await w.push("?"); expect(w.shown[0]!.o.body).toBe("پیامی دارید.");
    const late = worker("/clinic/sw.js", "/clinic", { answer: { still: false } }); await late.push(bell); expect(late.shown).toEqual([]); expect(late.called).toEqual(["/api/push/a"]);
  });
  it("does not ring over a page that is in front, and leads an open or a closed one to the right place", async () => {
    const front = worker("/clinic/sw.js", "/clinic", { pages: [{ url: "https://x.example/clinic/calendar", focused: true }] }); await front.push(bell); expect([front.shown, front.told]).toEqual([[], [{ told: true }]]);
    const behind = worker("/clinic/sw.js", "/clinic", { pages: [{ url: "https://x.example/prices", focused: false, hears: true }, { url: "https://x.example/clinic", focused: false, hears: true }] }); await behind.push({ ...bell, u: "/clinic/messages" }); await behind.touch();
    expect([behind.told, behind.focused, behind.opened, behind.shown]).toEqual([[{ go: "/clinic/messages" }], ["https://x.example/clinic"], [], []]);
    const closed = worker("/me/sw.js", "/me"); await closed.push(bell); await closed.touch(); expect(closed.opened).toEqual(["/me#told"]);
    // Whoever came by a private link goes back by it, and it was never sent anywhere.
    const link = worker("/me/sw.js", "/me"); await link.say({ bell: { home: "/my/abc" } }); await link.push(bell); await link.touch(); expect(link.opened).toEqual(["/my/abc#told"]); expect(link.called.join()).not.toContain("abc");
  });
});
