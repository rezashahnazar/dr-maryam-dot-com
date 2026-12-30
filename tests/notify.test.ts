/** One engine for everything the clinic tells anyone. The mail service and the browsers' push services here say whatever a test needs. */
import { createECDH, randomBytes } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { asksFor, eventIds, events, patientBell, reasons, wordsOf, wrongWith, type EventId } from "@/content/notices";
import { TREATMENT } from "@/content/campaigns";
import { endPlan, signPlan } from "@/lib/ai";
import { exportAll, restore } from "@/lib/backup";
import { addDays, nextOpen, today } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { apply } from "@/lib/hub";
import { handMessage } from "@/lib/inbox";
import { askErase } from "@/lib/me";
import { digest, flush, letters, moment, tellCancelled, tellDoctor, tellMessage, tellOffice } from "@/lib/mail";
import { addMedium, bellOf, media } from "@/lib/media";
import { applyMigrations } from "@/lib/migrate";
import { decide, endOf, GLANCE, nextTry, within, type Case } from "@/lib/notice-rules";
import { deliver, forgetNotices, lookedAt, mailEvent, notify, openNotice, receipt, settle } from "@/lib/notify";
import { addPatient } from "@/lib/patients";
import { checkIn, markSeen } from "@/lib/passes";
import { devicesOf, dropDevice, keepPush, keysOf, readSub, renewPush, type Sub } from "@/lib/push";
import { shutOut, signOut, openSession, type Staff } from "@/lib/staff";
import { forgetLines } from "@/lib/line";
import { createRequest, giveUp, move, reschedule } from "@/lib/visits";

const at = (clock: string, day = "2027-01-09") => moment(day, clock);
describe("the rules", () => {
  const base: Case = {
    event: { kind: "know", to: "patient" }, loud: true, connected: true, on: true, now: at("12:00"), at: at("12:00"), until: null,
    practice: { quiet: { from: "22:00", to: "09:00" }, news: { from: "10:00", to: "20:00", max: 3, days: 30 }, opens: null },
    person: { reach: null, choice: undefined, usual: true, news: false, told: 0, quiet: { from: "22:00", to: "09:00" }, wakes: true, here: false },
  };
  const go = (over: Partial<Omit<Case, "person" | "event">> & { person?: Partial<Case["person"]>; event?: Partial<Case["event"]> } = {}) => decide({ ...base, ...over, person: { ...base.person, ...over.person }, event: { ...base.event, ...over.event } });

  it("reads a span that passes midnight, to the minute", () => {
    const night = { from: "22:00", to: "09:00" };
    expect([["21:59", false], ["22:00", true], ["23:59", true], ["00:00", true], ["08:59", true], ["09:00", false]].map(([c]) => within(night, at(c as string)))).toEqual([false, true, true, true, true, false]);
    expect(endOf(night, at("23:30"))).toEqual(at("09:00", "2027-01-10"));
    expect(endOf(night, at("00:30"))).toEqual(at("09:00"));
    // The last night of a year, of either calendar.
    expect(endOf(night, at("22:00", "2026-12-31"))).toEqual(at("09:00", "2027-01-01"));
    expect(endOf(night, at("23:00", "2027-03-20"))).toEqual(at("09:00", "2027-03-21"));
    expect(within({ from: "10:00", to: "10:00" }, at("10:00"))).toBe(false);
  });
  it("holds a loud medium until morning and lets a letter go", () => {
    expect(go({ now: at("23:00"), at: at("23:00") })).toEqual({ go: true, at: at("09:00", "2027-01-10"), why: "quiet" });
    expect(go({ now: at("23:00"), at: at("23:00"), loud: false })).toEqual({ go: true, at: at("23:00"), why: null });
  });
  it("wakes for a warning, unless they said no to that", () => {
    const night = { now: at("03:00"), at: at("03:00"), event: { kind: "now" as const, to: "doctor" as const, wakes: true as const } };
    expect(go(night)).toEqual({ go: true, at: at("03:00"), why: null });
    expect(go({ ...night, person: { wakes: false } })).toEqual({ go: true, at: at("09:00"), why: "quiet" });
  });
  it("keeps what is only good to know for the hours the practice is open", () => {
    const opens = at("13:00", "2027-01-10");
    expect(go({ event: { to: "office" }, practice: { ...base.practice, opens } })).toEqual({ go: true, at: opens, why: "closed" });
    expect(go({ event: { to: "office", kind: "now" }, practice: { ...base.practice, opens } })).toEqual({ go: true, at: at("12:00"), why: null });
  });
  it("needs a yes for news, in daytime, and stops at the ceiling whatever the medium", () => {
    const news = { event: { kind: "news" as const } };
    expect(go(news)).toEqual({ go: false, why: "no-consent" });
    expect(go({ ...news, person: { news: true } })).toEqual({ go: true, at: at("12:00"), why: null });
    expect(go({ ...news, person: { news: true, told: 3 } })).toEqual({ go: false, why: "ceiling" });
    for (const loud of [true, false]) expect(go({ ...news, loud, now: at("20:00"), at: at("20:00"), person: { news: true } })).toEqual({ go: true, at: at("10:00", "2027-01-10"), why: "daytime" });
    // A yes to news is not a yes to anything else, nor the other way round.
    expect(go({ event: { kind: "care" }, person: { news: false } }).go).toBe(true);
  });
  it("gives the first reason that holds: the practice, then the person, then what is possible, then the hour", () => {
    const all = { connected: false, on: false, event: { kind: "news" as const }, person: { choice: false as const, reach: "no-device" as const, told: 9 }, until: at("11:00") };
    const why = (o: object, p: object = {}) => { const v = go({ ...all, ...o, person: { ...all.person, ...p } }); return v.go ? null : v.why; };
    expect([why({}), why({ connected: true }), why({ connected: true, on: true }), why({ connected: true, on: true }, { news: true }), why({ connected: true, on: true }, { news: true, choice: "summary" }), why({ connected: true, on: true }, { news: true, choice: true }), why({ connected: true, on: true }, { news: true, choice: true, reach: null }), why({ connected: true, on: true }, { news: true, choice: true, reach: null, told: 0 }), why({ connected: true, on: true, until: null }, { news: true, choice: true, reach: null, told: 0 })])
      .toEqual(["unconnected", "event-off", "no-consent", "chose-off", "in-summary", "no-device", "ceiling", "late", null]);
    expect(go({ person: { usual: false } })).toEqual({ go: false, why: "not-chosen" });
    expect(go({ person: { usual: false, choice: true } }).go).toBe(true);
  });
  it("never sends what is no longer of use, also when it would only be late because of the night", () => {
    expect(go({ until: at("12:00") })).toEqual({ go: false, why: "late" });
    expect(go({ now: at("23:00"), at: at("23:00"), until: at("08:00", "2027-01-10") })).toEqual({ go: false, why: "late" });
  });
  it("gives someone with the app open a moment to see it there", () => {
    expect(go({ person: { here: true } })).toEqual({ go: true, at: new Date(at("12:00").getTime() + GLANCE), why: "here" });
    expect(go({ person: { here: true }, at: at("18:00") })).toEqual({ go: true, at: at("18:00"), why: null });
  });
  it("waits longer after each failure, and at least as long as it was asked to", () => {
    expect([1, 2, 3, 7, 20].map((n) => nextTry(n) / 60_000)).toEqual([1, 2, 4, 60, 60]);
    expect(nextTry(1, 600_000)).toBe(600_000);
  });
});

describe("the catalogue", () => {
  it("has words for every event, and every part in them is known", () => {
    for (const id of eventIds) for (const lang of ["fa", "en"] as const) {
      const w = wordsOf(id, lang), all = [w.title, w.line, w.letter?.subject, w.letter?.body].filter(Boolean).join("\n");
      expect(w.title.length, id).toBeGreaterThan(3);
      expect(asksFor(all).filter((t) => /[^a-z]/.test(t)), id).toEqual([]);
      if (w.letter) expect(wrongWith(id, events[id].en ? lang : "fa", { title: w.title, line: w.line, ...w.letter }), id).toEqual([]);
      expect(TREATMENT.test(all.replace(/\u200c/g, " ").replace(/بعد از درمان/g, "")), id).toBe(false);
    }
  });
  it("shows no name, day or treatment on a locked phone, whatever the event", () => {
    const someone = { staff: null, lang: "fa" as const }, clerk = { staff: { id: "x", role: "assistant" as const, offices: [], alerts: [] }, lang: "fa" as const };
    for (const id of eventIds) {
      expect(bellOf(id, someone, "کرج")).toEqual(patientBell.fa);
      if (events[id].to === "patient") continue;
      expect(events[id].bell, id).toBeTruthy();
      expect(asksFor(events[id].bell!).filter((t) => t !== "office"), id).toEqual([]);
      expect(bellOf(id, clerk, "").body, id).not.toMatch(/[{}]|، ?مطب ?$/);
    }
    expect(patientBell.fa.body).toBe("پیامی از مطب دارید.");
  });
  it("refuses words that would break a letter or give something away", () => {
    const w = wordsOf("visit.confirmed", "fa"), ok = { title: w.title, line: w.line, ...w.letter! }, wrong = (o: Partial<typeof ok>) => wrongWith("visit.confirmed", "fa", { ...ok, ...o }).join(" ");
    expect(wrong({ body: ok.body.replace("{لینک}", "") })).toContain("{لینک}");
    expect(wrong({ body: `${ok.body} {درمان}` })).toContain("پر نمی‌شود");
    expect(wrong({ subject: "نوبت بوتاکس شما: {وقت}" })).toContain("بوتاکس");
    expect(wrong({ body: `${ok.body}\nhttps://evil.example` })).toContain("لینک");
    expect(wrong({ body: `${ok.body} {نام` })).toContain("آکولاد");
    expect(wrong({ title: "" })).toContain("خالی");
    expect(wrong({ body: `${ok.body}\nبهترین مطب شهر` })).toContain("بهترین");
  });
  it("can say every reason in plain words", () => { for (const w of Object.values(reasons)) expect(w).toMatch(/[آ-ی]/); });
});

/* the engine, on a real schema */
type Sent = { url: string; body: Record<string, unknown>; headers: Record<string, string> };
let sent: Sent[] = [], mail: (s: Sent) => Response | Promise<Response>, phone: (s: Sent) => Response | Promise<Response>;
const rings = () => sent.filter((s) => /googleapis|mozilla|apple/.test(s.url)), mails = () => sent.filter((s) => s.url.endsWith("/emails")).map((s) => s.body);
beforeEach(() => {
  sent = []; forgetLines();
  mail = () => Response.json({ id: `e${sent.length}-${Math.random()}` }); phone = () => new Response(null, { status: 201 });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => { const s = { url: String(url), body: typeof init.body === "string" ? JSON.parse(init.body) : {}, headers: (init.headers ?? {}) as Record<string, string> }; sent.push(s); return s.url.includes("resend") ? mail(s) : phone(s); });
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(process.env, { CLINICAL_RECORDS: "on", RESEND_API_KEY: "k", MAIL_FROM: "clinic@example.com" });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); for (const k of ["RESEND_API_KEY", "MAIL_FROM", "CLINIC_HUB", "CLINIC_DEMO"]) delete process.env[k]; });

const browser = (host = "fcm.googleapis.com/fcm/send"): Sub => { const e = createECDH("prime256v1"); e.generateKeys(); return { endpoint: `https://${host}/${randomBytes(12).toString("hex")}`, keys: { p256dh: e.getPublicKey("base64url"), auth: randomBytes(16).toString("base64url") } }; };
/** The practice here has no quiet hours, so no test depends on the hour it runs at. */
const soon = (minutes = 0) => new Date(Date.now() + minutes * 60_000 + 5);
const always = { from: "03:00", to: "03:00" };

/** What someone reported from their page, and which row it became. */
const reported = async (...x: Parameters<typeof checkIn>) => { await checkIn(...x); return (await one<{ id: string }>(x[0], "select id from clinic.checkins where patient_id = $1 order by at desc limit 1", [x[1]]))!; };
describe("telling people", () => {
  let db: Db, doctor: Staff, desk: Staff, other: Staff, admin: Staff, k = 0;
  const day = nextOpen("karaj", addDays(today(), 3));
  const staff = async (name: string, role: Staff["role"], where: Staff["offices"], alerts: string[]): Promise<Staff> => { const n = ++k, id = (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password, email, email_ok, alerts) values ($1, $2, $3, $4, 'x', $5, now(), $6) returning id", [name, `0912000${String(1000 + n)}`, role, where, `${role}${n}@example.com`, alerts]))!.id; await db.query("insert into clinic.notice_prefs (person, value) values ($1, $2)", [`staff:${id}`, JSON.stringify({ quiet: null })]); return { id, name, role, offices: where }; };
  const person = async (o: { email?: string | null; news?: boolean; name?: string } = {}) => {
    const n = ++k, id = await addPatient(db, doctor, "karaj", { name: o.name ?? "سارا رستگار", mobile: `0913${String(1000000 + n)}`, birth_year: null, email: o.email === undefined ? `p${n}@example.com` : o.email });
    if (o.news) await db.query("update clinic.patients set news = true where id = $1", [id]);
    return id;
  };
  const visitOf = async (patient: string | null, clock = "16:00", o: { email?: string; day?: string } = {}) => {
    const p = patient && (await one<{ name: string; mobile: string }>(db, "select name, mobile from clinic.patients where id = $1", [patient])), n = ++k;
    const v = await createRequest(db, { office: "karaj", day: o.day ?? day, name: p ? p.name : "نفر تازه", mobile: p ? p.mobile : `0914${String(1000000 + n)}`, email: o.email }, "phone", new Date(), { patient });
    if (!v.ok) throw new Error(v.why);
    if (clock) await move(db, desk, v.id, "confirmed", clock);
    return v.id;
  };
  const sends = (event: EventId, who: string) => many<{ medium: string; state: string; why: string | null }>(db, "select s.medium, s.state, s.why from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id where n.event = $1 and (n.staff_id::text = $2 or n.patient_id::text = $2 or n.visit_id::text = $2) and n.settled_at is null order by n.made_at, s.place", [event, who]);
  const by = async (event: EventId, who: string) => Object.fromEntries((await sends(event, who)).map((s) => [s.medium, s.why ? `${s.state} ${s.why}` : s.state]));
  beforeAll(async () => {
    process.env.CLINICAL_RECORDS = "on";
    db = await embeddedDb(); await applyMigrations(db);
    await db.query("insert into clinic.settings (key, value) values ('notices', $1)", [JSON.stringify({ quiet: always, news: { from: "00:00", to: "23:59" } })]);
    doctor = await staff("دکتر آزمایشی", "doctor", ["karaj", "tehran"], ["doctor"]); desk = await staff("دستیار کرج", "assistant", ["karaj"], ["karaj"]); other = await staff("دستیار تهران", "assistant", ["tehran"], []); admin = await staff("مدیر", "admin", ["karaj", "tehran"], []);
  }, 60_000);

  it("breaks nothing of the work it reports on", async () => {
    // Words are missing, a part is missing, a link leads out, and an event nobody knows: each is refused, and the booking stands.
    const before = (await one<{ n: number }>(db, "select count(*)::int as n from clinic.notices"))!.n, c = await db.connect();
    await c.query("begin");
    await c.query("insert into clinic.settings (key, value) values ('proof', '1')");
    const bad = [await notify(c, "news.letter", { to: {} } as never), await notify(c, "visit.asked", { office: "karaj" }), await notify(c, "work.ready", { staff: desk.id, facts: { what: "x" }, href: "https://evil.example" }), await notify(c, "nonsense" as never, {} as never), await notify(c, "work.ready", { staff: "me", facts: { what: "x" } })];
    await c.query("commit"); c.release();
    expect(bad.map((b) => b.failed)).toEqual([true, true, true, true, true]);
    expect(await one(db, "select value from clinic.settings where key = 'proof'")).toEqual({ value: 1 });
    expect((await one<{ n: number }>(db, "select count(*)::int as n from clinic.notices"))!.n).toBe(before);
  });
  it("tells a confirmed visit once, however often it is pressed or sent", async () => {
    const p = await person(), v = await visitOf(p);
    await move(db, desk, v, "confirmed", "16:00"); await letters(db, v); await move(db, desk, v, "arrived"); await move(db, desk, v, "confirmed", "16:00");
    await flush(db);
    expect(mails().filter((m) => !m.scheduled_at)).toHaveLength(1);
    expect(String(mails()[0]!.text)).toMatch(/انتخاب کنید چه خبرهایی برایتان بیاید: https:\/\/www\.dr-maryam\.com\/n\/[0-9a-f-]{36}$/);
    expect(await by("visit.confirmed", p)).toMatchObject({ app: "sent", push: "skipped no-device", email: "sent" });
    await reschedule(db, desk, v, day, "17:00"); await flush(db);
    expect(mails().at(-2)!.subject).toMatch(/تغییر کرد/);
    expect(sent.filter((s) => s.url.endsWith("/cancel"))).toHaveLength(1);
    expect(await sends("visit.confirmed", p)).toEqual([]);
  });
  it("speaks of a cancelled visit again when it was confirmed again in between", async () => {
    const p = await person(), v = await visitOf(p);
    await move(db, desk, v, "cancelled"); await move(db, desk, v, "new"); await move(db, desk, v, "confirmed", "16:00"); await move(db, desk, v, "cancelled");
    expect((await many<{ settled: boolean }>(db, "select settled_at is not null as settled from clinic.notices where event = 'visit.cancelled' and patient_id = $1 order by made_at", [p])).map((x) => x.settled)).toEqual([true, false]);
  });
  it("lets the way someone came decide nothing about a stranger's phone", async () => {
    // Whoever types another person's name and number may hear about that visit, and about nothing else of that person.
    const p = await person(), v = await visitOf(p, "");
    await keepPush(db, { visit: v }, browser());
    expect(await devicesOf(db, { patient: p })).toHaveLength(0);
    await move(db, desk, v, "confirmed", "18:00"); await deliver(db, soon());
    expect(rings()).toHaveLength(1);
    await notify(db, "plan.ready", { to: { patient: p }, about: `plan:${p}`, facts: { link: "x" } });
    expect(await by("plan.ready", p)).toMatchObject({ push: "skipped no-device" });
    await move(db, desk, v, "arrived");
    expect(await devicesOf(db, { patient: p })).toHaveLength(1);
  });
  it("rings a phone without a name, a day or a reason, and leads to the right page", async () => {
    const p = await person({ name: "نازنین فرهمند" }), v = await visitOf(p), keys = await keysOf(db);
    expect(await keysOf(db)).toEqual(keys);
    await keepPush(db, { patient: p }, browser(), { label: "کروم روی اندروید" }); await keepPush(db, { patient: p }, browser("updates.push.services.mozilla.com/wpush/v2"));
    await reschedule(db, desk, v, day, "19:00");
    await deliver(db, soon());
    expect(rings()).toHaveLength(2);
    expect(rings()[0]!.headers).toMatchObject({ TTL: expect.any(String), Urgency: "normal", "Content-Encoding": "aes128gcm", Authorization: expect.stringMatching(/^vapid t=/) });
    expect(JSON.stringify(sent.filter((s) => rings().includes(s)))).not.toMatch(/نازنین|19:00/);
    const s = (await one<{ id: string }>(db, "select s.id from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id where n.patient_id = $1 and n.event = 'visit.moved' and s.medium = 'push'", [p]))!.id;
    expect(await receipt(db, s, "shown")).toBe(true);
    expect((await by("visit.moved", p)).push).toBe("reached");
    await receipt(db, s, "opened"); await receipt(db, s, "shown");
    expect((await by("visit.moved", p)).push).toBe("opened");
    // The visit is cancelled: a phone that wakes later is told that the matter is over.
    await giveUp(db, v);
    expect(await receipt(db, s, "shown")).toBe(false);
    expect(await receipt(db, "nonsense", "shown")).toBe(false);
  });
  it("does not ring for what the patient has just done themselves", async () => {
    const p = await person(), v = await visitOf(p);
    await keepPush(db, { patient: p }, browser()); await deliver(db, soon()); sent = [];
    await giveUp(db, v); await deliver(db, soon());
    expect(await by("visit.cancelled", p)).toMatchObject({ push: "skipped own", email: "sent" });
    expect(rings()).toHaveLength(0);
  });

  it("tells the office in the app, and by email only whoever is ticked for it", async () => {
    await tellOffice(db, "karaj", day, "fa", "00000004-0000-4000-8000-000000000001"); await tellOffice(db, "karaj", day, "fa", "00000004-0000-4000-8000-000000000001");
    expect(await by("visit.asked", desk.id)).toEqual({ app: "sent", push: "skipped no-device", email: "waiting" });
    expect(await sends("visit.asked", other.id)).toEqual([]);
    await tellOffice(db, "tehran", day);
    expect(await by("visit.asked", other.id)).toMatchObject({ app: "sent", email: "skipped not-chosen" });
    await flush(db);
    expect(mails().filter((m) => String(m.subject).startsWith("درخواست نوبت تازه")).map((m) => (m.to as string[])[0])).toEqual([expect.stringContaining("assistant")]);
  });
  it("lets a request go everywhere as soon as someone has phoned", async () => {
    const v = await visitOf(null, "");
    await tellOffice(db, "karaj", day, "fa", v);
    expect((await sends("visit.asked", desk.id)).length).toBeGreaterThan(0);
    await move(db, desk, v, "confirmed", "13:20");
    expect(await one(db, "select settled_why from clinic.notices where about = $1 and event = 'visit.asked'", [`visit:${v}`])).toEqual({ settled_why: "handled" });
    expect(await one(db, "select status from clinic.outbox o join clinic.notice_sends s on s.id = o.id join clinic.notices n on n.id = s.notice_id where n.about = $1 and n.event = 'visit.asked'", [`visit:${v}`])).toEqual({ status: "dropped" });
  });
  it("rings once for several of the same kind, and keeps each one's own reason", async () => {
    await keepPush(db, { staff: desk.id }, browser());
    for (let i = 0; i < 4; i++) await tellMessage(db, (await one<{ id: string }>(db, "insert into clinic.messages (channel, who, body, need) values ('telegram', 'آرش', 'سلام', 'assistant') returning id"))!.id);
    await deliver(db, soon());
    expect(rings()).toHaveLength(1);
    expect((await sends("message.new", desk.id)).filter((s) => s.medium === "push").map((s) => s.why ?? s.state).sort()).toEqual(["joined", "joined", "joined", "sent"]);
  });
  it("hands a message on: the next one hears, the first no longer does, and whoever did it hears nothing", async () => {
    const m = (await one<{ id: string }>(db, "insert into clinic.messages (channel, who, body, need) values ('email', 'سمانه', 'سؤال', 'assistant') returning id"))!.id;
    await tellMessage(db, m); await handMessage(db, desk, m, "doctor");
    const live = await many<{ event: string; staff_id: string }>(db, "select event, staff_id from clinic.notices where about = $1 and settled_at is null", [`message:${m}`]);
    expect(live).toEqual([{ event: "message.doctor", staff_id: doctor.id }]);
    await handMessage(db, doctor, m, "assistant"); await handMessage(db, desk, m, "assistant");
    expect((await many<{ staff_id: string }>(db, "select staff_id from clinic.notices where about = $1 and settled_at is null", [`message:${m}`])).map((x) => x.staff_id)).not.toContain(doctor.id);
    await db.query("update clinic.messages set status = 'done' where id = $1", [m]);
    expect(await many(db, "select 1 from clinic.notices where about = $1 and settled_at is null", [`message:${m}`])).toEqual([]);
  });

  it("goes to the next person when nobody opens a warning, and stops the moment someone does", async () => {
    const p = await person(), told = await reported(db, p, "", ["pain"], ""), about = `checkin:${told.id}`, now = new Date();
    const steps = await many<{ event: string; role: string; wait: number }>(db, "select n.event, s.role, round(extract(epoch from n.at - n.made_at) / 60)::int as wait from clinic.notices n join clinic.staff s on s.id = n.staff_id where n.about = $1 order by n.at", [about]);
    expect(steps).toEqual([{ event: "warning", role: "doctor", wait: 0 }, { event: "warning.unopened", role: "assistant", wait: 10 }, { event: "warning.waits", role: "admin", wait: 20 }]);
    await deliver(db);
    // The next two letters already wait at the mail service, so they go even if nothing here is awake.
    const waits = mails().filter((m) => m.scheduled_at).map((m) => Math.round((new Date(String(m.scheduled_at)).getTime() - now.getTime()) / 60_000));
    expect(waits.sort()).toEqual([10, 20]);
    expect(JSON.stringify(mails())).not.toMatch(/سارا|درد/);
    await lookedAt(db, admin, [about]);
    expect(await many(db, "select 1 from clinic.notices where about = $1 and settled_at is null", [about])).toHaveLength(3);
    await lookedAt(db, doctor, [about]);
    expect((await many<{ event: string }>(db, "select event from clinic.notices where about = $1 and settled_at is null", [about])).map((x) => x.event)).toEqual(["warning"]);
    await deliver(db);
    expect(sent.filter((s) => s.url.endsWith("/cancel"))).toHaveLength(2);
    await markSeen(db, doctor, told.id);
    expect(await many(db, "select 1 from clinic.notices where about = $1 and settled_at is null", [about])).toHaveLength(0);
  });
  it("calls the next person at once when there is no doctor to call", async () => {
    await db.query("update clinic.staff set active = false where id = $1", [doctor.id]);
    await tellDoctor(db, { about: "message:00000000-0000-4000-8000-0000000000aa" });
    await db.query("update clinic.staff set active = true where id = $1", [doctor.id]);
    expect(await many(db, "select distinct n.event, round(extract(epoch from n.at - n.made_at) / 60)::int as wait from clinic.notices n where n.about = 'message:00000000-0000-4000-8000-0000000000aa' order by wait")).toEqual([{ event: "warning.unopened", wait: 0 }, { event: "warning.waits", wait: 10 }]);
  });

  it("says once and quietly that a time limit in the signed plan is over, only where that was switched on", async () => {
    const p = await person({ email: null }), body = "تا ۴ ساعت دراز نکشید.\nتا فردا ورزش نکنید.\nتا فردا آرایش نکنید.\nکرم را هر شب بزنید.", limits = () => many<{ key: string; at: Date; about: string; title: string; line: string }>(db, "select key, at, about, title, line from clinic.notices where event = 'plan.limit' and patient_id = $1 and settled_at is null order by at", [p]);
    await keepPush(db, { patient: p }, browser());
    await signPlan(db, doctor, p, null, body); expect(await limits()).toEqual([]);
    await db.query("update clinic.settings set value = value || '{\"media\":{\"plan.limit\":[\"app\",\"push\"]}}' where key = 'notices'");
    try {
      await signPlan(db, doctor, p, null, body); const [soonest, tomorrow, ...more] = await limits();
      // Two lines that end at the same midnight are one notice, and a rhythm is no limit.
      expect(more).toEqual([]); expect(tomorrow!.at).toEqual(moment(addDays(today(), 2), "00:00")); expect(Math.round((soonest!.at.getTime() - Date.now()) / 36e5)).toBe(4);
      expect(JSON.stringify(await limits())).not.toMatch(/ورزش|آرایش|دراز|ساعت/);
      sent = []; await deliver(db, new Date(soonest!.at.getTime() - 60_000)); const before = rings().length;
      await deliver(db, new Date(soonest!.at.getTime() + 60_000)); await deliver(db, new Date(soonest!.at.getTime() + 120_000));
      expect(rings().length - before).toBe(1); expect(rings().at(-1)!.headers.Urgency).toBe("normal");
      // A new plan takes the old one's limits back, and one switched off again meanwhile stays silent.
      await signPlan(db, doctor, p, null, "تا یک هفته سونا نروید."); expect((await limits()).map((x) => x.at)).toEqual([moment(addDays(today(), 8), "00:00")]);
      await db.query("update clinic.settings set value = value - 'media' where key = 'notices'"); await deliver(db, soon()); sent = []; await deliver(db, moment(addDays(today(), 8), "10:00")); expect(rings()).toEqual([]);
      await endPlan(db, doctor, p); expect(await limits()).toEqual([]);
    } finally { await db.query("update clinic.settings set value = value - 'media' where key = 'notices'"); }
  });
  it("sends news only with a yes, counts all media together, and stops with a no", async () => {
    const p = await person(), q = await person({ news: true }), news = (who: string, key: string) => notify(db, "news.letter", { to: { patient: who }, key, words: { title: "خبر", letter: { subject: "خبر", body: "متن" } } }, soon());
    await news(p, "a");
    expect(await by("news.letter", p)).toMatchObject({ app: "skipped no-consent", email: "skipped no-consent" });
    await keepPush(db, { patient: q }, browser());
    for (const key of ["a", "b", "c", "d", "e"]) await news(q, key);
    const got = await sends("news.letter", q);
    expect(got.filter((s) => s.medium === "email").map((s) => s.why ?? s.state)).toEqual(["waiting", "waiting", "waiting", "waiting", "ceiling"]);
    // The phone stays silent for news until they ask for that too.
    expect(new Set(got.filter((s) => s.medium === "push").map((s) => s.why))).toEqual(new Set(["not-chosen"]));
    const care = await notify(db, "care.letter", { to: { patient: q }, key: "c", words: { title: "مراقبت", letter: { subject: "مراقبت", body: "متن" } } }, soon());
    expect(care.went).toBe(1);
    await db.query("update clinic.patients set news = false where id = $1", [q]);
    expect((await sends("news.letter", q)).filter((s) => s.state === "waiting")).toEqual([]);
    expect(await by("care.letter", q)).toMatchObject({ email: "waiting" });
    await flush(db);
    expect(mails().filter((m) => m.subject === "خبر")).toHaveLength(0);
    expect(mails().filter((m) => m.subject === "مراقبت")).toHaveLength(1);
  });
  it("respects what each person chose", async () => {
    const p = await person();
    await db.query("insert into clinic.notice_prefs (person, value) values ($1, $2)", [`patient:${p}`, JSON.stringify({ set: { "email.visit": false } })]);
    const v = await visitOf(p);
    expect(await by("visit.confirmed", p)).toMatchObject({ app: "sent", email: "skipped chose-off" });
    await db.query("update clinic.notice_prefs set value = $2 where person = $1", [`staff:${desk.id}`, JSON.stringify({ quiet: null, set: { "email.visit.given_up": "summary" } })]);
    await tellCancelled(db, "karaj", day, "16:00", v);
    expect(await by("visit.given_up", desk.id)).toMatchObject({ app: "sent", email: "skipped in-summary" });
    await db.query("update clinic.notice_prefs set value = $2 where person = $1", [`staff:${desk.id}`, JSON.stringify({ quiet: null })]);
  });

  it("takes the next way when the first cannot reach someone", async () => {
    const p = await person(); await keepPush(db, { patient: p }, browser());
    await notify(db, "page.answered", { to: { patient: p }, about: "answer:1", facts: { link: "https://www.dr-maryam.com/me" } }, soon());
    expect(await by("page.answered", p)).toEqual({ app: "sent", push: "waiting", email: "held first" });
    phone = () => new Response(null, { status: 410 });
    await deliver(db, soon());
    expect(await by("page.answered", p)).toMatchObject({ push: "failed gone", email: "sent" });
    expect(mails().filter((m) => String(m.subject).startsWith("پاسخ مطب"))).toHaveLength(1);
    expect(await devicesOf(db, { patient: p })).toHaveLength(0);
    const n = rings().length; await deliver(db, soon()); expect(rings()).toHaveLength(n);
  });
  it("takes the next way too when a phone was called and nothing is heard of it for hours", async () => {
    const p = await person(); await keepPush(db, { patient: p }, browser());
    await notify(db, "page.answered", { to: { patient: p }, about: "answer:2", facts: { link: "x" } }, soon());
    const answers = () => mails().filter((m) => String(m.subject).startsWith("پاسخ مطب")).length;
    await deliver(db, soon()); expect(answers()).toBe(0);
    await deliver(db, soon(120)); expect(answers()).toBe(0);
    await deliver(db, soon(240)); expect(answers()).toBe(1);
  });
  it("tries again when a push service is slow or busy, waits as long as it asks, and gives up when it is of no use", async () => {
    const p = await person({ email: null }); await keepPush(db, { patient: p }, browser());
    await db.query("insert into clinic.patient_sessions (token_hash, patient_id, scope, via, until) values ($1, $2, 'full', 'email', now() + interval '1 day')", [randomBytes(8).toString("hex"), p]);
    const start = soon();
    await notify(db, "care.how", { to: { patient: p }, about: "followup:1", until: new Date(start.getTime() + 36e5), facts: { link: "x", signs: "x", phones: "x" } }, start);
    phone = () => new Response(null, { status: 429, headers: { "retry-after": "1800" } });
    await deliver(db, start);
    expect(await by("care.how", p)).toMatchObject({ push: "waiting again", email: "skipped no-address" });
    const n = rings().length;
    await deliver(db, new Date(start.getTime() + 10 * 60_000)); expect(rings()).toHaveLength(n);
    phone = () => { throw new TypeError("fetch failed"); };
    forgetLines(); await deliver(db, new Date(start.getTime() + 31 * 60_000));
    expect(await by("care.how", p)).toMatchObject({ push: "waiting again" });
    forgetLines(); await deliver(db, new Date(start.getTime() + 61 * 60_000));
    expect((await by("care.how", p)).push).toMatch(/dropped late|failed unreachable/);
    expect(await devicesOf(db, { patient: p })).toHaveLength(1);
  });
  it("keeps the hour of someone who set it, for phones and not for letters", async () => {
    const clerk = await staff("دستیار شب", "assistant", ["karaj"], ["karaj"]), late = moment(today(), "23:30");
    await db.query("update clinic.notice_prefs set value = '{\"quiet\":{\"from\":\"21:00\",\"to\":\"08:00\"}}' where person = $1", [`staff:${clerk.id}`]);
    await keepPush(db, { staff: clerk.id }, browser());
    await notify(db, "agent.ask", { staff: clerk.id, key: "n", facts: { what: "کار" } }, late);
    await deliver(db, late); expect(rings()).toHaveLength(0);
    expect(await by("agent.ask", clerk.id)).toMatchObject({ app: "sent", push: "waiting quiet" });
    await deliver(db, moment(addDays(today(), 1), "07:59")); expect(rings()).toHaveLength(0);
    await deliver(db, moment(addDays(today(), 1), "08:00")); expect(rings()).toHaveLength(1);
    await db.query("update clinic.staff set active = false where id = $1", [clerk.id]);
  });
  it("does not ring someone who has just seen it on the open screen", async () => {
    await keepPush(db, { staff: desk.id }, browser());
    await db.query("update clinic.notice_prefs set here_at = now() where person = $1", [`staff:${desk.id}`]);
    await notify(db, "agent.ask", { staff: desk.id, key: "job", facts: { what: "کار" } });
    expect(await by("agent.ask", desk.id)).toMatchObject({ push: "waiting here" });
    const n = (await one<{ id: string }>(db, "select id from clinic.notices where event = 'agent.ask' and staff_id = $1", [desk.id]))!.id;
    await openNotice(db, n, `staff:${other.id}`);
    expect((await by("agent.ask", desk.id)).app).toBe("sent");
    await openNotice(db, n, `staff:${desk.id}`);
    await deliver(db, new Date(Date.now() + 60_000));
    expect(rings()).toHaveLength(0);
    expect(await by("agent.ask", desk.id)).toEqual({ app: "opened", push: "dropped seen", email: "skipped event-off" });
    await db.query("update clinic.notice_prefs set here_at = null");
  });

  it("survives a mail service that is away for a day, and sends nothing that has passed", async () => {
    const p = await person(), next = nextOpen("karaj", addDays(today(), 1)), v = await visitOf(p, "13:00", { day: next });
    mail = () => new Response("down", { status: 503 });
    await flush(db); await deliver(db);
    expect((await by("visit.confirmed", p)).email).toMatch(/waiting|failed/);
    mail = () => Response.json({ id: `x${Math.random()}` });
    await db.query("update clinic.outbox set status = 'waiting', tries = 0, handed_at = null, created_at = now() - interval '1 day' where visit_id = $1 and status <> 'dropped'", [v]);
    sent = []; await deliver(db, moment(next, "13:30"));
    expect(mails().filter((m) => String(m.subject).includes("نوبت"))).toHaveLength(0);
    expect(await by("visit.confirmed", p)).toMatchObject({ email: "dropped late" });
  });
  it("hears what became of a letter, twice and in any order", async () => {
    const p = await person(), v = await visitOf(p); await flush(db);
    const id = (await one<{ provider_id: string }>(db, "select provider_id from clinic.outbox where visit_id = $1 and kind = 'confirm'", [v]))!.provider_id, say = (type: string, more = {}) => mailEvent(db, { type, data: { email_id: id, ...more } });
    await say("email.delivered"); await say("email.sent"); await say("email.delivered");
    expect((await by("visit.confirmed", p)).email).toBe("reached");
    await say("email.bounced", { bounce: { type: "Permanent" } }); await say("email.delivered"); await say("email.bounced", { bounce: { type: "Permanent" } });
    expect((await by("visit.confirmed", p)).email).toBe("failed bounced");
    // An address that does not exist is not written to again.
    await reschedule(db, desk, v, day, "13:40");
    expect((await by("visit.moved", p)).email).toBe("skipped bounced");
    await mailEvent(db, { type: "email.delivered", data: { email_id: "someone-else" } });
  });
  it("takes a complaint about spam as a no to news", async () => {
    const p = await person({ news: true });
    await notify(db, "news.letter", { to: { patient: p }, key: "s", words: { title: "خبر", letter: { subject: "خبر", body: "متن" } } }, soon()); await flush(db);
    await mailEvent(db, { type: "email.complained", data: { email_id: (await one<{ provider_id: string }>(db, "select o.provider_id from clinic.outbox o join clinic.notice_sends s on s.id = o.id join clinic.notices n on n.id = s.notice_id where n.patient_id = $1", [p]))!.provider_id } });
    expect(await one(db, "select news from clinic.patients where id = $1", [p])).toEqual({ news: false });
  });
  it("writes the summary once, however often the morning's work runs", async () => {
    await visitOf(null, ""); await digest(db); await digest(db);
    expect(await many(db, "select 1 from clinic.outbox where kind = 'digest'")).toHaveLength(2);
  });

  it("sends the rest to a corrected address, and nothing to someone who was erased", async () => {
    const p = await person({ email: "wrong@example.com" }); await visitOf(p); await flush(db); sent = [];
    await db.query("update clinic.patients set email = 'right@example.com' where id = $1", [p]); await flush(db);
    expect(sent.filter((s) => s.url.endsWith("/cancel"))).toHaveLength(1);
    expect(mails()).toMatchObject([{ to: ["right@example.com"], subject: expect.stringContaining("یادآوری") }]);
    expect((await by("visit.remind", p)).email).toBe("waiting handed");

    const gone = await person({ email: "gone@example.com" }); await visitOf(gone, "14:20"); await keepPush(db, { patient: gone }, browser()); sent = [];
    await notify(db, "plan.ready", { to: { patient: gone }, about: "plan:gone", facts: { link: "x" } });
    for (const t of ["visit_events where visit_id in (select id from clinic.visits where patient_id = $1)", "visits where patient_id = $1", "patients where id = $1"]) await db.query(`delete from clinic.${t}`, [gone]).catch(async () => { await db.query("update clinic.visits set patient_id = null where patient_id = $1", [gone]); });
    await db.query("delete from clinic.patients where id = $1", [gone]);
    await deliver(db, soon());
    expect([...mails(), ...rings()].filter((m) => JSON.stringify(m).includes("gone"))).toEqual([]);
    expect(rings()).toEqual([]);
    expect(await many(db, "select 1 from clinic.outbox where email = 'gone@example.com' and status <> 'handed'")).toEqual([]);
  });
  it("asks the doctor when someone wants to be erased", async () => {
    const p = (await one<never>(db, "select id, name, mobile, email, office, news, 'full' as scope from clinic.patients where id = $1", [await person()]))! as Parameters<typeof askErase>[1];
    await askErase(db, p);
    expect((await sends("message.doctor", doctor.id)).length).toBeGreaterThan(0);
  });

  it("sends nothing old from a copy that was put back", async () => {
    await notify(db, "agent.ask", { staff: desk.id, key: "old", facts: { what: "کار" } });
    const copy = JSON.parse(JSON.stringify(await exportAll(db))), two = await embeddedDb(); await applyMigrations(two);
    await restore(two, copy); sent = [];
    await deliver(two, new Date(Date.now() + 864e5)); await deliver(two, new Date(Date.now() + 3 * 864e5));
    expect([mails(), rings()]).toEqual([[], []]);
    expect(await one(two, "select count(*)::int as n from clinic.notice_sends where state in ('waiting', 'held', 'sending') and why is distinct from 'handed'")).toEqual({ n: 0 });
    expect((await keysOf(two)).publicKey).toBe((await keysOf(db)).publicKey);
  }, 60_000);
  it("tells each patient only how things stand after an office computer was away for hours", async () => {
    const rows = [], stamp = new Date().toISOString();
    for (let i = 0; i < 30; i++) {
      const id = crypto.randomUUID(), past = i % 3 === 0;
      rows.push({ t: "visits", k: id, at: stamp, r: { id, code: `H${String(10000 + i)}`, office: "karaj", day: past ? addDays(today(), -1) : i % 3 === 1 ? today() : day, clock: i % 3 === 1 ? "00:01" : "15:00", minutes: 20, name: "نفر", mobile: `0915${String(1000000 + i)}`, email: `burst${i}@example.com`, status: "confirmed", source: "phone", lang: "fa", news: false, created_at: stamp, updated_at: stamp } });
    }
    const from = crypto.randomUUID();
    await apply(db, rows, { from, unseen: "0", veiled: false, skew: 0 }); await apply(db, rows, { from, unseen: "0", veiled: false, skew: 0 });
    await deliver(db);
    const to = mails().filter((m) => String((m.to as string[])[0]).startsWith("burst"));
    // Yesterday's and this morning's visits are over. The rest get their confirmation and one reminder.
    expect(to.filter((m) => !m.scheduled_at)).toHaveLength(10);
    expect(to.filter((m) => m.scheduled_at)).toHaveLength(10);
  });
  it("tells a phone nothing from an office computer or the demo", async () => {
    for (const k of ["CLINIC_HUB", "CLINIC_DEMO"]) {
      process.env[k] = "1"; await notify(db, "agent.ask", { staff: desk.id, key: k, facts: { what: "کار" } }); delete process.env[k];
      const s = await many<{ medium: string; state: string; why: string }>(db, "select s.medium, s.state, s.why from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id where n.key like $1 order by s.place", [`agent.ask ${k}%`]);
      expect(s).toMatchObject([{ medium: "app", state: "sent" }, { medium: "push", why: "unconnected" }, { medium: "email", why: "unconnected" }]);
    }
  });

  it("knows a browser's own address and calls no other", () => {
    const ok = browser();
    expect(readSub(ok)).toEqual(ok);
    for (const endpoint of ["http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://evil.example/fcm.googleapis.com/", "https://fcm.googleapis.com.evil.example/x", "https://user@evil.example/", ""]) expect(readSub({ ...ok, endpoint })).toBeNull();
    expect(readSub({ ...ok, keys: { p256dh: "x", auth: "y" } })).toBeNull();
    expect(readSub(null)).toBeNull();
  });
  it("keeps a browser with one person at a time, and a shared computer only while they are signed in", async () => {
    const sub = browser(), session = await openSession(db, other.id), { sha } = await import("@/lib/staff");
    await keepPush(db, { staff: other.id }, sub, { session: sha(session) });
    expect(await devicesOf(db, { staff: other.id })).toMatchObject([{ shared: true }]);
    await signOut(db, session);
    expect(await devicesOf(db, { staff: other.id })).toEqual([]);
    await keepPush(db, { staff: other.id }, sub); await keepPush(db, { staff: admin.id }, sub);
    expect([await devicesOf(db, { staff: other.id }), (await devicesOf(db, { staff: admin.id })).length]).toEqual([[], 1]);
    // The browser changes its address by itself, and the old one stops counting.
    const next = browser();
    expect(await renewPush(db, sub.endpoint, next)).toBe(true); expect(await renewPush(db, sub.endpoint, browser())).toBe(false);
    const [d] = await devicesOf(db, { staff: admin.id });
    await expect(dropDevice(db, { staff: other.id }, d!.id)).rejects.toThrow();
    for (let i = 0; i < 10; i++) await keepPush(db, { staff: admin.id }, browser());
    expect(await devicesOf(db, { staff: admin.id })).toHaveLength(8);
    await shutOut(db, admin.id);
    expect(await devicesOf(db, { staff: admin.id })).toEqual([]);
  });
  it("calls a device no more once our own key is another, as after a very old copy", async () => {
    const p = await person({ email: null }); await keepPush(db, { patient: p }, browser());
    await db.query("update clinic.pushes set made_with = 'another' where patient_id = $1", [p]);
    await notify(db, "plan.ready", { to: { patient: p }, about: "plan:key", facts: { link: "x" } }); await deliver(db, soon());
    expect(rings()).toEqual([]); expect(await devicesOf(db, { patient: p })).toEqual([]);
  });

  it("takes in a new medium with one small object", async () => {
    const texts: string[] = [];
    addMedium({ id: "sms", name: "پیامک", loud: true, works: () => true, reach: (p) => (p.mobile ? null : "no-mobile"), send: async (_, x) => { texts.push(`${x.person.mobile} ${x.title}، ${x.line}`); return { state: "sent", usd: 0.01 }; } });
    try {
      await db.query("update clinic.settings set value = value || '{\"media\":{\"visit.moved\":[\"app\",\"push\",\"email\",\"sms\"]}}' where key = 'notices'");
      const p = await person(), v = await visitOf(p); await reschedule(db, desk, v, day, "13:00"); await deliver(db, soon());
      expect(texts).toHaveLength(1); expect(texts[0]).toMatch(/^0913\d{7} زمان نوبت شما عوض شد، /);
      expect((await by("visit.moved", p)).sms).toBe("sent");
      expect(await by("visit.confirmed", p)).not.toHaveProperty("sms");
    } finally { media.delete("sms"); await db.query("update clinic.settings set value = value - 'media' where key = 'notices'"); }
  });
  it("forgets after four months, and never what is still ahead", async () => {
    await db.query("update clinic.notices set made_at = now() - interval '130 days' where event = 'visit.remind'");
    const ahead = (await one<{ n: number }>(db, "select count(*)::int as n from clinic.notices where event = 'visit.remind' and until > now()"))!.n;
    await forgetNotices(db);
    expect((await one<{ n: number }>(db, "select count(*)::int as n from clinic.notices where event = 'visit.remind'"))!.n).toBe(ahead);
    await settle(db, "visit:nothing", "over");
  });
});
