/** Growth: what the books say about one person, groups, journeys and what ends them, empty times, sources, the count of the site, and the switch that stops it all. */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { campaignKind, journeyIds } from "@/content/campaigns";
import { placeOf } from "@/content/found";
import { offices, type OfficeId } from "@/content/practice";
import { agenda, dropEntry, moveEntry, plan, topics } from "@/lib/agenda";
import { campaignOf, campaignsMorning, journeys, letterOf, newCampaign, opened, openJourney, reach, results, saveCampaign, startCampaign, stopCampaign, timesFor, troubles } from "@/lib/campaigns";
import { addDays, today, weekdayOf } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { fullness, offer, openings, PER_TIME, setDesk } from "@/lib/fill";
import { listOf, monthsNow, setStopped, week } from "@/lib/growth";
import { dropGroup, groupPeople, groups, readGroup, said, saveGroup, toDesk } from "@/lib/groups";
import { applyMigrations } from "@/lib/migrate";
import { notify, practiceOf } from "@/lib/notify";
import { saveLimits } from "@/lib/notice-room";
import { reachable, seenBy, senseBy, senseOf, senses, stretch, turnsIn, usefulFor, why, type Row } from "@/lib/patient-sense";
import { offers } from "@/lib/schedule";
import { add, flushSeen, isBot, pageOf, readHits, tooMany } from "@/lib/seen";
import { cohorts, setFound, sourceRows } from "@/lib/sources";
import { offered, take, wait, waitlist } from "@/lib/sooner";
import type { Staff } from "@/lib/staff";
import { createRequest } from "@/lib/visits";

const day = today(), ago = (n: number) => addDays(day, -n);
const blank: Row = { id: "x", name: "مینا", mobile: "09120000000", office: "karaj", email: true, push: false, news: true, asked: true, seen: [], next: null, missed: 0, came: 0, did: [], dues: [], found: null, came_by: null, link: null, by_friend: false, joined: null, friends: 0, friend_at: null, paid: 0, warning: false, question: false, message: false, debt: false };
const at = (...days: number[]): Row["seen"] => days.map((d) => [ago(d), "karaj", "18:20"]);

describe("what the books say about one person", () => {
  const s = (o: Partial<Row>, rules: { item: string; review_days: number | null; repeat_days: number | null }[] = []) => senseOf({ ...blank, ...o }, day, rules);
  it("finds someone's own rhythm in three turns or more, and says it", () => {
    const x = s({ seen: at(457, 443, 305, 157) });
    // The look two weeks after the first is the same turn.
    expect(turnsIn([ago(457), ago(443), ago(305), ago(157)])).toHaveLength(3);
    expect(x).toMatchObject({ gap: 150, own: true, expected: ago(7), stage: "due", visits: 4 });
    expect(why(x, day)).toBe("معمولاً هر پنج ماه می‌آید؛ هفت روز از وقتش گذشته");
    expect(usefulFor(x, day)).toMatchObject({ act: "book", label: "نوبت" });
    expect(s({ seen: at(300, 150) }).gap, "two turns are no rhythm").toBeNull();
  });
  it("counts each kind of treatment by itself, and leaves out one that was given up", () => {
    const did: Row["did"] = [["botox-face", ago(420)], ["botox-area", ago(300)], ["botox-face", ago(180)], ["botox-face", ago(60)], ["prp-scalp", ago(500)], ["prp-scalp", ago(470)], ["prp-scalp", ago(440)]];
    const x = s({ did, seen: did.map(([, d]) => [d, "karaj", null]) });
    expect(x).toMatchObject({ family: "botox", gap: 120, expected: addDays(day, 60), early: true, stage: "regular" });
  });
  it("falls back to the date the doctor set, then to the clinic's rule, then to nothing", () => {
    expect(s({ seen: at(100), did: [["filler-juvax", ago(100)]], dues: [addDays(day, 3)] })).toMatchObject({ expected: addDays(day, 3), own: false, stage: "due" });
    // They came around the day that was set. Nobody closed it, and still they are not late.
    expect(s({ seen: at(30, 14), dues: [ago(16)] })).toMatchObject({ expected: null, stage: "regular" });
    expect(s({ seen: at(100), did: [["filler-juvax", ago(100)]] }, [{ item: "filler-juvax", review_days: 14, repeat_days: 270 }])).toMatchObject({ gap: 270, own: false, expected: addDays(day, 170), early: true, family: "filler", stage: "once" });
    expect(s({ seen: at(100) })).toMatchObject({ expected: null, stage: "once", early: false });
  });
  it("puts each person at one place, and nobody with a visit ahead is called late", () => {
    expect(s({}).stage).toBe("new"); expect(s({ seen: at(181) }).stage).toBe("away"); expect(s({ seen: at(30) }).stage).toBe("once"); expect(s({ seen: at(90, 60) }).stage).toBe("regular");
    expect(s({ seen: at(200, 140, 80) }).stage).toBe("late"); expect(s({ seen: at(300, 240, 180) }).stage).toBe("away");
    expect(s({ seen: at(300, 240, 180), next: addDays(day, 2) }).stage).toBe("regular"); expect(why(s({ seen: at(181), next: day }), day)).toBe("نوبت دارد");
  });
  it("knows where and when they usually come, only if it is a habit", () => {
    const x = s({ seen: [[ago(200), "tehran", "18:20"], [ago(100), "tehran", "19:00"], [ago(30), "karaj", "14:00"]] });
    expect(x.usual).toMatchObject({ office: "tehran", part: "evening", clock: "19:00" }); expect(x.places.sort()).toEqual(["karaj", "tehran"]);
    expect(s({ seen: at(20) }).usual).toBeNull();
  });
  it("sells nothing while something is open, and shows money and treatments to whoever may see them", () => {
    for (const k of ["warning", "question", "message", "debt"] as const) { const x = s({ seen: at(457, 305, 157), [k]: true }); expect(x.matter).toBe(k); expect(usefulFor(x, day)).toBeNull(); expect(reachable(x)).toBe(false); }
    expect(reachable(s({ news: false }))).toBe(false); expect(reachable(s({ email: false, push: true }))).toBe(false);
    const x = s({ paid: 5, did: [["botox-face", ago(9)]], seen: at(9) }); expect(seenBy(x, "assistant").paid).toBe(0); expect(seenBy(x, "admin")).toMatchObject({ paid: 5, families: [] }); expect(seenBy(x, "doctor").families).toEqual(["botox"]);
  });
  it("asks one thing at the desk when nothing presses", () => {
    expect(usefulFor(s({ seen: at(3) }), day)).toMatchObject({ act: "found" }); expect(usefulFor(s({ seen: at(3), found: "google", news: false, asked: false }), day)).toMatchObject({ act: "news" }); expect(usefulFor(s({ seen: at(3), found: "google" }), day)).toBeNull();
    expect(s({ came_by: "straight" }).source).toBeNull(); expect(s({ came_by: "google", link: "ریل لب" }).source).toBe("reel"); expect(s({ found: "doctor", link: "ریل لب" }).source).toBe("doctor");
    expect([stretch(1), stretch(7), stretch(20), stretch(150)]).toEqual(["یک روز", "هفت روز", "سه هفته", "پنج ماه"]);
  });
});

describe("the room, on a real table", () => {
  let db: Db, doctor: Staff, admin: Staff, desk: Staff, k = 0;
  const L = "ابپتجدرسشعفقکگلمنوهی";
  type P = { days?: number[]; clock?: string; office?: OfficeId; email?: boolean; news?: boolean; found?: string };
  const person = async (o: P = {}) => {
    const i = ++k, office = o.office ?? "karaj", name = `بیمار ${L[i % 20]}${L[Math.floor(i / 20) % 20]}ا`, mobile = `0913${String(1000000 + i)}`;
    const id = (await one<{ id: string }>(db, "insert into clinic.patients (name, mobile, office, email, news, news_at, found, created_at) values ($1, $2, $3, $4, $5, case when $5 then now() end, $6, now() - interval '3 years') returning id", [name, mobile, office, o.email === false ? null : `q${i}@mail.example`, o.news !== false, o.found ?? null]))!.id;
    for (const [j, d] of (o.days ?? []).entries()) await db.query("insert into clinic.visits (code, office, day, clock, name, mobile, patient_id, status, source, created_at) values ($1, $2, $3, $4, $5, $6, $7, 'done', 'phone', $3::date)", [`V${i}x${j}`, office, ago(d), o.clock ?? "18:20", name, mobile, id]);
    return id;
  };
  const book = async (patient: string | null, mobile: string, status = "confirmed", from = 5) => { let d = addDays(day, from); while (!offices.karaj.days.includes(weekdayOf(d))) d = addDays(d, 1); return (await one<{ id: string }>(db, "insert into clinic.visits (code, office, day, clock, name, mobile, patient_id, status, source) values ($1, 'karaj', $2, '15:00', $5, $3, $4, $6, 'phone') returning id", [`N${++k}`, d, mobile, patient, `نام تازه ${L[k % 20]}`, status]))!.id; };
  const letters = (patient: string) => many<{ subject: string; status: string; body: string }>(db, "select o.subject, o.status, o.body from clinic.outbox o join clinic.notice_sends s on s.id = o.id join clinic.notices n on n.id = s.notice_id where n.patient_id = $1 order by n.made_at", [patient]);
  const mine = (id: string) => one<{ step: number; next_at: string | null; over_why: string | null; arm: string; pass: number }>(db, "select step, next_at, over_why, arm, pass from clinic.campaign_people where patient_id = $1 order by at desc limit 1", [id]);
  /** Noon in Tehran, so many days from now. */
  const noon = (n: number) => new Date(`${addDays(day, n)}T12:00:00+03:30`);
  const on = async (kind: string, hold = 0) => { const id = await openJourney(db, admin, kind), c = (await campaignOf(db, id))!; await saveCampaign(db, admin, id, { subject: c.subject, body: c.body, gift: null, giftDays: null, hold }); await startCampaign(db, doctor, id, noon(0)); return id; };

  beforeAll(async () => {
    process.env.CLINICAL_RECORDS = "on"; process.env.RESEND_API_KEY = "x"; process.env.MAIL_FROM = "a@b.c";
    db = await embeddedDb(); await applyMigrations(db);
    const team = async (name: string, mobile: string, role: Staff["role"], where: OfficeId[] = ["karaj", "tehran"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ($1, $2, $3, $4, 'x') returning id", [name, mobile, role, where]))!.id, name, role, offices: where });
    doctor = await team("دکتر آزمایشی", "09120000001", "doctor"); admin = await team("مدیر آزمایشی", "09120000004", "admin"); desk = await team("دستیار آزمایشی", "09120000002", "assistant", ["karaj"]);
    for (const o of ["karaj", "tehran"] as const) for (const d of offices[o].days) await db.query("insert into clinic.hours (office, weekday, opens, closes) values ($1, $2, '13:00', '20:00')", [o, d]);
    await db.query("insert into clinic.settings (key, value) values ('online', '{\"on\":true}')");
  }, 60_000);
  beforeEach(async () => { for (const t of ["agenda", "segments", "campaign_people", "notices", "outbox", "campaigns", "freed", "waitlist", "site_days", "messages", "checkins", "visits", "returns", "links"]) await db.query(`delete from clinic.${t}`); await db.query("delete from clinic.audit where patient_id is not null"); await db.query("delete from clinic.patients"); });

  describe("groups", () => {
    it("names them, counts them, and compares with a month ago", async () => {
      await person({ days: [457, 305, 157] }); await person({ days: [200, 140, 80] }); await person({ days: [40] }); await person({ days: [400], email: false }); await person({ days: [184] });
      const g = await groups(db, doctor), n = (id: string) => g.find((x) => x.id === id)!;
      expect(g.filter((x) => !x.own)).toHaveLength(10);
      expect([n("due").n, n("late").n, n("once").n, n("away").n]).toEqual([1, 1, 1, 2]); expect(n("away").letters).toBe(1);
      // Four weeks ago the last one had been away for less than half a year.
      expect(n("away").change).toBe(1); expect(n("once").change).toBe(0);
      expect((await groupPeople(db, doctor, "late")).people.map((x) => x.stage)).toEqual(["late"]);
      await expect(groups(db, desk)).rejects.toThrow("پزشک و مدیر");
    });
    it("keeps her own conditions, and a treatment stays with the doctor", async () => {
      expect(() => readGroup({})).toThrow("یک شرط"); expect(() => readGroup({ from: "6", to: "3" })).toThrow();
      expect(readGroup({ office: "mars", family: "nothing", weekday: "Sat", member: "maybe" })).toEqual({ weekday: "Sat" });
      await person({ days: [40, 33], office: "tehran" }); await person({ days: [10] });
      const id = await saveGroup(db, admin, null, "تهرانی‌ها", readGroup({ office: "tehran", to: "3" }));
      expect((await groupPeople(db, admin, id)).people).toHaveLength(1); expect(said({ office: "tehran", to: 3 })).toBe("به مطب تهران آمده‌اند، در ۳ ماه گذشته آمده‌اند");
      const bo = await saveGroup(db, doctor, null, "بوتاکسی‌ها", readGroup({ family: "botox" }));
      await expect(saveGroup(db, admin, null, "فیلری‌ها", { family: "filler" })).rejects.toThrow("پزشک"); await expect(groupPeople(db, admin, bo)).rejects.toThrow("نیست");
      expect((await groups(db, admin)).some((x) => x.id === bo)).toBe(false); expect((await groups(db, doctor)).some((x) => x.id === bo)).toBe(true);
      await dropGroup(db, doctor, bo); await expect(groupPeople(db, doctor, bo)).rejects.toThrow();
    });
    it("hands a group to the desk as calls, once, without saying what it was made from", async () => {
      const a = await person({ days: [200, 140, 80] }), b = await person({ days: [210, 150, 90] }); await db.query("insert into clinic.returns (patient_id, office, kind, due) values ($1, 'karaj', 'call', $2)", [a, day]);
      expect(await toDesk(db, admin, "late")).toBe(1); await expect(toDesk(db, admin, "late")).rejects.toThrow("فهرست تماس");
      expect(await one(db, "select kind, note from clinic.returns where patient_id = $1", [b])).toEqual({ kind: "call", note: "تماس برای نوبت بعدی: دیر کرده‌اند" });
      await expect(toDesk(db, desk, "late")).rejects.toThrow();
    });
    it("writes to exactly one group", async () => {
      const a = await person({ days: [200, 140, 80] }); await person({ days: [40] }); await person({ days: [210, 150, 90], news: false });
      const id = await newCampaign(db, doctor, "group", { group: "late" }), c = (await campaignOf(db, id))!;
      expect(c).toMatchObject({ name: "دیر کرده‌اند", standing: false }); expect(await reach(db, c)).toMatchObject({ all: 2, fit: 1, silent: 1 });
      await saveCampaign(db, doctor, id, { subject: c.subject, body: c.body, gift: null, giftDays: null, hold: 0 }); expect(await startCampaign(db, doctor, id)).toBe(1); expect(await letters(a)).toHaveLength(1);
      await expect(newCampaign(db, doctor, "group", { group: "nobody" })).rejects.toThrow();
    });
  });

  describe("journeys", () => {
    it("are off until the doctor switches each one on, and their words pass the same rules", async () => {
      await person({ days: [1] }); expect(await campaignsMorning(db, noon(0))).toBe(0);
      for (const id of journeyIds) { const x = campaignKind(id)!; expect(x.standing).toBe(true); expect(troubles({ kind: id, subject: x.subject, body: x.body, steps: x.steps }), id).toEqual([]); }
      const id = await openJourney(db, admin, "welcome"); expect(await openJourney(db, doctor, "welcome"), "one row for each").toBe(id);
      await expect(startCampaign(db, admin, id)).rejects.toThrow("پزشک"); await expect(openJourney(db, desk, "welcome")).rejects.toThrow(); await expect(openJourney(db, doctor, "season")).rejects.toThrow();
      expect(troubles({ kind: "friend", subject: "ممنون از شما", body: "دوستتان دیروز به مطب آمد. از معرفی شما ممنونیم." })[0]).toContain("حرف خودش");
    });
    it("welcomes someone the day after the first visit, and leads to their own page", async () => {
      const a = await person({ days: [1] }); await person({ days: [1, 60] }); await person({ days: [9] });
      await on("welcome"); expect((await letters(a))[0]!.subject).toBe("از دیدنتان خوشحال شدیم");
      const key = (await one<{ key: string }>(db, "select key from clinic.campaign_people"))!.key; expect(await opened(db, key)).toBe("/me");
      expect(await many(db, "select 1 from clinic.campaign_people")).toHaveLength(1);
    });
    it("writes at their own time with times that suit them, then once more, and may start again months later", async () => {
      const a = await person({ days: [457, 305, 157], clock: "18:20" }), id = await on("due");
      const [l] = await letters(a); expect(l!.body).toContain("این وقت‌ها الان خالی است"); expect(l!.body.match(/\?t=20\d\d-\d\d-\d\d\.\d{4}\.karaj/g)!.length).toBeGreaterThanOrEqual(2);
      expect(await opened(db, (await one<{ key: string }>(db, "select key from clinic.campaign_people"))!.key, `${addDays(day, 3)}.1820.karaj`)).toBe(`/book?office=karaj&day=${addDays(day, 3)}&clock=18:20`);
      expect(await opened(db, (await one<{ key: string }>(db, "select key from clinic.campaign_people"))!.key, "2026-01-01.9999.mars")).toBe("/book");
      expect(await mine(a)).toMatchObject({ step: 1, next_at: addDays(day, 10) }); expect(await campaignsMorning(db, noon(9))).toBe(0); expect(await campaignsMorning(db, noon(10))).toBe(1); expect(await campaignsMorning(db, noon(10))).toBe(0);
      expect(await mine(a)).toMatchObject({ step: 2, next_at: null }); expect((await letters(a)).map((x) => x.subject)).toEqual(["وقت مراجعه‌ی دوباره", "هنوز وقت هست"]);
      // Another turn, four months on.
      await db.query("update clinic.campaign_people set at = at - interval '140 days', last_at = last_at - interval '140 days'"); await db.query("delete from clinic.notices"); await db.query("delete from clinic.outbox");
      expect(await campaignsMorning(db, noon(0))).toBe(1); expect(await mine(a)).toMatchObject({ pass: 2, step: 1 }); expect((await results(db, id))[0]!.sent).toBe(2);
    });
    it("ends the moment they book, however the visit came, and takes back the letter that waits", async () => {
      const early = new Date(`${day}T08:30:00+03:30`), go = async () => { const p = await person({ days: [457, 305, 157] }); return p; };
      const [a, b, c, d, e] = [await go(), await go(), await go(), await go(), await go()] as [string, string, string, string, string], id = await openJourney(db, doctor, "due"), x = (await campaignOf(db, id))!;
      await saveCampaign(db, doctor, id, { subject: x.subject, body: x.body, gift: null, giftDays: null, hold: 0 }); expect(await startCampaign(db, doctor, id, early)).toBe(5);
      const number = async (p: string) => (await one<{ m: string }>(db, "select mobile as m from clinic.patients where id = $1", [p]))!.m;
      await book(a, await number(a)); await book(null, await number(b)); await db.query("insert into clinic.messages (channel, who, body, patient_id) values ('email', 'x', 'سلام', $1)", [c]); await db.query("insert into clinic.checkins (patient_id, feeling, signs) values ($1, 'warning', '{pain}')", [d]); await db.query("update clinic.patients set news = false where id = $1", [e]);
      for (const [p, why_] of [[a, "booked"], [b, "booked"], [c, "answered"], [d, "answered"], [e, "no-consent"]] as const) { expect(await mine(p), why_).toMatchObject({ next_at: null, over_why: why_ }); expect((await letters(p))[0]!.status, why_).toBe("dropped"); }
      expect(await campaignsMorning(db, noon(10))).toBe(0);
    });
    it("looks again before the next letter: an open bill, a visit since, an address that is gone", async () => {
      const [a, b, c] = [await person({ days: [457, 305, 157] }), await person({ days: [457, 305, 157] }), await person({ days: [457, 305, 157] })]; await on("due");
      await db.query("insert into clinic.charges (patient_id, office, day, label, toman) values ($1, 'karaj', $2, 'x', 1000000)", [a, day]); await db.query("insert into clinic.audit (action, patient_id) values ('money.asked', $1)", [a]);
      await db.query("update clinic.patients set email = null where id = $1", [c]);
      expect(await campaignsMorning(db, noon(10))).toBe(1); expect((await mine(a))!.over_why).toBe("matter"); expect((await mine(b))!.step).toBe(2); expect((await mine(c))!.over_why).toBe("no-address");
      await db.query("alter table clinic.charges disable trigger user"); await db.query("delete from clinic.charges"); await db.query("alter table clinic.charges enable trigger user");
    });
    it("shares one ceiling with campaigns, offers and the club, and gives up on a letter after a week", async () => {
      const a = await person({ days: [457, 305, 157] }); await on("due");
      for (let i = 0; i < 3; i++) await notify(db, "news.letter", { to: { patient: a }, key: `other ${i}`, words: { title: "خبر", letter: { subject: "خبر", body: "متن" } } }, noon(5));
      expect(await campaignsMorning(db, noon(10))).toBe(0); expect(await mine(a)).toMatchObject({ step: 1, over_why: null }); expect(await campaignsMorning(db, noon(17))).toBe(0); expect((await mine(a))!.over_why).toBe("ceiling");
    });
    it("holds one in ten back, another time perhaps someone else, and never two letters from two journeys within three weeks", async () => {
      for (let i = 0; i < 30; i++) await person({ days: [40] });
      await on("second", 50); const r = (await results(db))[0]!; expect(r.sent + r.held).toBe(30); expect(r.held).toBeGreaterThan(5);
      const w = await newCampaign(db, doctor, "season", { season: "winter" }), c = (await campaignOf(db, w))!; expect((await reach(db, c)).recent).toBe(r.sent);
    });
    it("changes while it runs only by the doctor's hand, and keeps its history when it is switched off and on", async () => {
      const id = await on("second"), c = (await campaignOf(db, id))!, e = { subject: "حالتان چطور است", body: "یک ماه از اولین ویزیت شما گذشت. اگر سؤالی دارید بپرسید.", gift: null, giftDays: null, hold: 10 };
      await expect(saveCampaign(db, admin, id, e)).rejects.toThrow("پزشک"); await expect(saveCampaign(db, doctor, id, { ...e, body: "وقت تکرار بوتاکس شما رسیده است، بیایید." })).rejects.toThrow("بوتاکس"); await saveCampaign(db, doctor, id, e);
      await expect(saveCampaign(db, doctor, id, { ...e, steps: [1, 2, 3].map((x) => ({ after: x * 5, subject: "عنوان", body: "متن کافی برای یک ایمیل کوتاه" })) })).rejects.toThrow("سه ایمیل"); await expect(saveCampaign(db, doctor, id, { ...e, steps: [{ after: 1, subject: "عنوان", body: "متن کافی برای یک ایمیل کوتاه" }] })).rejects.toThrow("۳ و ۶۰");
      await stopCampaign(db, admin, id); expect((await journeys(db)).find((j) => j.kind === "second")!.row!.state).toBe("stopped"); expect(await openJourney(db, doctor, "second")).toBe(id); await startCampaign(db, doctor, id); expect(c.standing).toBe(true);
    });
    it("carries on what ran as a campaign before, with the letters it had sent", async () => {
      const a = await person({ days: [200] }), old = (await one<{ id: string }>(db, "insert into clinic.campaigns (kind, name, subject, body, standing, state, signed_by, signed_at, hold) values ('lapsed', 'مدتی نیامده‌اند', 'مدتی است شما را ندیده‌ایم', 'مدتی است شما را در مطب ندیده‌ایم. اگر سؤالی دارید بپرسید.', true, 'on', $1, now() - interval '90 days', 0) returning id", [doctor.id]))!.id;
      const was = await person({ days: [300] }); await db.query("insert into clinic.campaign_people (campaign_id, patient_id, arm, key, at) values ($1, $2, 'sent', 'abcdefghjk', now() - interval '60 days')", [old, was]);
      const j = (await journeys(db)).find((x) => x.kind === "lapsed")!; expect(j.row!.id).toBe(old); expect(j.result.sent).toBe(1);
      expect(await campaignsMorning(db, noon(0)), "goes on by itself, and not twice to the same person").toBe(1); expect(await letters(a)).toHaveLength(1); expect(await letters(was)).toHaveLength(0);
    });
  });

  describe("empty times", () => {
    const open = async () => { const f = (await offers(db)).karaj.find((d) => d.day > addDays(day, 1) && d.times!.length > 6)!; return f; };
    /** Three turns on that weekday, the last long enough ago that their time is now. */
    const usual = async (wd: string, o: P = {}) => { let d = 60; while (weekdayOf(ago(d)) !== weekdayOf(wd)) d++; return person({ days: [d, d + 63, d + 126], clock: "18:20", ...o }); };
    it("finds a quiet day and who usually comes then, and offers each a time", async () => {
      const f = await open(), a = await usual(f.day), b = await usual(f.day, { news: false }), warned = await usual(f.day); await usual(f.day, { office: "tehran" });
      await db.query("insert into clinic.checkins (patient_id, feeling, signs) values ($1, 'warning', '{pain}')", [warned]); const busy = await usual(f.day); await book(busy, "09130000999", "confirmed", 6);
      expect((await fullness(db, ["karaj"])).find((x) => x.day === f.day)!.full).toBeLessThan(33);
      const o = (await openings(db, doctor)).find((x) => x.day === f.day)!; expect(o.clock).toBeNull(); expect(o.people.map((p) => [p.id, p.by]).sort()).toEqual([[a, "letter"], [b, "phone"]].sort());
      expect(o.people[0]!.why).toMatch(/ها غروب می‌آید؛/); expect(new Set(o.people.map((p) => p.clock)).size).toBe(2); const names = (await openings(db, doctor)).flatMap((x) => x.people.map((p) => p.id)); expect(new Set(names).size, "nobody is named for two times").toBe(names.length);
      const got = await offer(db, doctor, { office: "karaj", day: f.day, picks: o.people.map((p) => ({ id: p.id, clock: p.clock })) }); expect(got.sent).toBe(1); expect(got.missed).toHaveLength(1);
      expect((await letters(a))[0]!.body).toContain("/sooner/"); expect((await openings(db, doctor)).find((x) => x.day === f.day)!.sent).toBe(1);
      expect((await waitlist(db, doctor)), "nobody is put on the list of those who asked").toHaveLength(0);
      expect((await offer(db, doctor, { office: "karaj", day: f.day, picks: [{ id: a, clock: "18:00" }] })).missed, "and not again for two weeks").toHaveLength(1);
    });
    it("gives it to the first who takes it, and the others learn it only when they press", async () => {
      const f = await open(), list = [await usual(f.day), await usual(f.day), await usual(f.day), await usual(f.day)], clock = "18:20";
      const r = await offer(db, doctor, { office: "karaj", day: f.day, picks: list.map((id) => ({ id, clock })) }); expect(r.sent, "never more for one time").toBe(PER_TIME);
      const w = await many<{ id: string; t: string; p: string }>(db, "select id, only_for as t, patient_id as p from clinic.waitlist order by created_at"); expect(w).toHaveLength(PER_TIME);
      expect((await offered(db, w[0]!.id, w[0]!.t))!.free).toBe(true); const made = await take(db, w[0]!.id, w[0]!.t); expect(made).toBeTruthy();
      expect(await one(db, "select patient_id, clock, found from clinic.visits where id = $1", [made])).toEqual({ patient_id: w[0]!.p, clock, found: "letter" });
      expect((await offered(db, w[1]!.id, w[1]!.t))!.free).toBe(false); expect(await take(db, w[1]!.id, w[1]!.t)).toBeNull();
      expect(await offered(db, w[1]!.id, "00000000-0000-4000-8000-000000000000")).toBeNull();
      // Their letters are not chased with another one, and the one still waiting is taken back.
      expect((await many(db, "select 1 from clinic.notices where event = 'visit.offer'"))).toHaveLength(PER_TIME);
    });
    it("asks those who are waiting first, and is the doctor's to send unless she hands it on", async () => {
      const f = await open(), p = await person({ days: [30] }), m = (await one<{ name: string; mobile: string }>(db, "select name, mobile from clinic.patients where id = $1", [p]))!, v = await book(p, m.mobile, "confirmed", 20);
      await wait(db, { office: "karaj", name: m.name, mobile: m.mobile, email: "w@mail.example", visit: v, patient: p }); await usual(f.day);
      const o = (await openings(db, desk)).find((x) => x.people.some((y) => y.wait))!, first = o.people.find((x) => x.id === p)!; expect(first).toMatchObject({ id: p, by: "letter" }); expect(o.day <= f.day).toBe(true);
      const pick = { office: "karaj", day: o.day, picks: [{ id: p, clock: first.clock }] }; await expect(offer(db, desk, pick)).rejects.toThrow("پزشک"); await expect(setDesk(db, desk, true)).rejects.toThrow(); await setDesk(db, doctor, true);
      expect((await offer(db, desk, pick)).sent).toBe(1); expect((await letters(p)).at(-1)!.subject).toContain("زودتر"); await expect(offer(db, desk, { ...pick, office: "tehran" })).rejects.toThrow("دسترسی");
      await expect(offer(db, desk, { ...pick, picks: [{ id: p, clock: "03:00" }] })).rejects.toThrow("خالی نیست"); await expect(offer(db, desk, { ...pick, day: ago(1) })).rejects.toThrow("گذشته"); await setDesk(db, doctor, false);
    });
  });

  it("follows a source from the site to the second visit, and a friend is never named by it", async () => {
    await db.query("insert into clinic.links (slug, title, channel) values ('lip', 'ریل لب', 'instagram')");
    const f = (await offers(db)).karaj.at(-1)!, ask = (name: string, mobile: string, more: object, i: number) => createRequest(db, { office: "karaj", day: f.day, clock: f.times![i * 2]!, name, mobile }, "web", new Date(), more);
    await ask("نسترن پارسا", "09121110001", { found: "google" }, 0); await ask("هانیه کاویان", "09121110002", { found: "instagram", link: "lip" }, 1); await ask("رویا دادگر", "09121110003", {}, 2);
    expect((await many(db, "select found from clinic.visits order by mobile")).map((x) => (x as { found: string }).found)).toEqual(["google", "reel", null]);
    const a = await person({ days: [2, 40], found: "google" }), b = await person({ days: [9] });
    await setFound(db, doctor, b, "friend"); await expect(setFound(db, doctor, b, "reel")).rejects.toThrow("گزینه"); const c = await person({ office: "tehran" }); await expect(setFound(db, desk, c, "google")).rejects.toThrow("پیدا نشد");
    add([{ page: "/", source: "google", step: "visit" }, { page: "/", source: "straight", step: "visit" }]); await flushSeen(db);
    const rows = await sourceRows(db, { from: ago(60), to: day }), g = rows.find((x) => x.id === "google")!;
    expect(g).toMatchObject({ seen: 1, asked: 1, came: 1, again: 1, people: [a] }); expect(rows.find((x) => x.id === "friend")!.came).toBe(1); expect(rows.at(-1)).toMatchObject({ id: "unknown", seen: 1, asked: 1 });
    expect((await listOf(db, doctor, `source.google.${ago(60)}.${day}`)).people.map((x) => x.id)).toEqual([a]); await expect(listOf(db, desk, "due")).rejects.toThrow();
  });
  it("counts months of first visits, and says nothing of a month whose time is not over", async () => {
    await person({ days: [400, 390, 340] }); await person({ days: [400] });
    const list = await cohorts(db, 14), full = list.find((x) => x.n)!; expect(full.n).toBe(2); expect(full.back.map((b) => b.n)).toEqual([1, 1, 1].map((_, i) => (full.back[i]!.n === null ? null : 1)));
    expect(list.at(-1)!.back.map((b) => b.n)).toEqual([null, null, null]); expect((await monthsNow(db)).fresh).toBe(0);
  });

  it("counts the site without anything about anyone", async () => {
    expect(readHits({ from: "google", hits: [["view", "/treatments/botox?x=1"], ["view", "/en/treatments/botox/"], ["ask", "/treatments/filler"], ["view", "/clinic/patients/1"], ["steal", "/"], ["view", "/me"]], name: "x" })).toEqual([{ page: "/treatments/botox", source: "google", step: "view" }, { page: "/treatments/botox", source: "google", step: "view" }, { page: "/treatments/filler", source: "google", step: "ask" }]);
    for (const bad of [null, 5, { from: "me@mail.example", hits: [["view", "/"]] }, { from: "google" }, { from: "google", hits: "x" }]) expect(readHits(bad)).toEqual([]);
    expect(pageOf("/treatments/none")).toBeNull(); expect(pageOf("/offices/tehran")).toBe("/offices/tehran");
    expect(isBot("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)")).toBe(true); expect(isBot(null)).toBe(true); expect(isBot("TelegramBot (like TwitterBot)")).toBe(true); expect(isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1")).toBe(false);
    expect([placeOf("l.instagram.com", "www.dr-maryam.com"), placeOf("www.google.com", "x.y"), placeOf("", "x.y"), placeOf("dr-maryam.com", "www.dr-maryam.com"), placeOf("t.me", "x.y"), placeOf("some.blog", "x.y"), placeOf("notgoogle.com", "x.y")]).toEqual(["instagram", "google", "straight", null, "messenger", "site", "site"]);
    expect(add([{ page: "/", source: "google", step: "view" }])).toBe(true); expect(add([{ page: "/", source: "google", step: "view" }, { page: "/read/no-such-page", source: "google", step: "view" }])).toBe(false); await flushSeen(db); await flushSeen(db);
    expect(await many(db, "select page, source, step, n from clinic.site_days")).toEqual([{ page: "/", source: "google", step: "view", n: 2 }]);
    expect((await many<{ c: string }>(db, "select column_name as c from information_schema.columns where table_schema = 'clinic' and table_name = 'site_days'")).map((x) => x.c).sort()).toEqual(["day", "n", "page", "source", "step"]);
    let n = 0; while (!tooMany("k", 1)) n++; expect(n).toBe(90); expect(tooMany("k", 700_000)).toBe(false);
  });

  it("plans the month, and takes ideas from what several people ask, in nobody's words", async () => {
    const id = await plan(db, admin, { day: addDays(day, 3), kind: "reel", title: "مراقبت بعد از فیلر", topic: "filler" }); await moveEntry(db, doctor, id, addDays(day, 5)); expect(await agenda(db, day, addDays(day, 9))).toMatchObject([{ id, day: addDays(day, 5), done: false, fixed: false }]);
    await expect(plan(db, desk, { day, kind: "reel", title: "چیزی" })).rejects.toThrow(); await expect(plan(db, doctor, { day, kind: "tv", title: "چیزی" })).rejects.toThrow("نوع"); await expect(moveEntry(db, doctor, id, "x")).rejects.toThrow("روز"); await expect(moveEntry(db, doctor, "nope", day)).rejects.toThrow("تقویم");
    const say = (who: string, body: string) => db.query("insert into clinic.messages (channel, thread, who, body) values ('instagram', $1, $1, $2)", [who, body]);
    for (let i = 0; i < 9; i++) await say("one", "بوتاکس چند ماه می‌ماند؟"); expect(await topics(db), "one person asking nine times is one person").toEqual([]);
    for (const w of ["a", "b", "c"]) await say(w, "برای فیلر لب وقت می‌خواستم"); add([{ page: "/treatments/filler", source: "google", step: "ask" }]); await flushSeen(db);
    const t = await topics(db); expect(t).toMatchObject([{ slug: "filler", wrote: 3, asked: 1, planned: true }]); expect(JSON.stringify(t)).not.toContain("وقت می‌خواستم");
    await dropEntry(db, doctor, id); expect(await agenda(db, day, addDays(day, 9))).toEqual([]);
  });

  it("stops every letter with news at once, takes back what waits, and nothing that is not news", async () => {
    const a = await person({ days: [457, 305, 157] }), id = await openJourney(db, doctor, "due"), x = (await campaignOf(db, id))!; await saveCampaign(db, doctor, id, { subject: x.subject, body: x.body, gift: null, giftDays: null, hold: 0 });
    await startCampaign(db, doctor, id, new Date(`${day}T08:30:00+03:30`)); await notify(db, "care.how", { to: { patient: a }, facts: { link: "https://x/y", signs: "درد", phones: "۱" }, at: noon(1), key: "care" });
    await expect(setStopped(db, desk, true)).rejects.toThrow(); expect(await setStopped(db, admin, true)).toBe(1);
    expect((await letters(a)).map((l) => l.status).sort()).toEqual(["dropped", "waiting"]); expect(await many(db, "select 1 from clinic.campaign_people"), "as if they had never been chosen").toHaveLength(0);
    expect(await campaignsMorning(db, noon(0))).toBe(0); await expect(startCampaign(db, doctor, await newCampaign(db, doctor, "season", {}))).rejects.toThrow("متوقف"); expect((await notify(db, "club.ending", { to: { patient: a }, facts: { toman: "۱", day: "۲", link: "https://x/y" }, key: "c" })).went).toBe(0);
    // The limits can be changed meanwhile without letting anything go.
    const p = await practiceOf(db); await saveLimits(db, doctor, { quiet: p.quiet, news: { from: "11:00", to: "19:00", max: 3, days: 30 }, climb: 10 }); expect((await practiceOf(db)).news).toMatchObject({ off: true, max: 3 });
    await setStopped(db, admin, false); await saveLimits(db, doctor, { quiet: p.quiet, news: { from: "10:00", to: "20:00", max: 4, days: 30 }, climb: 10 }); expect(await campaignsMorning(db, noon(0)), "and is found again").toBe(1);
  });
  it("names at most three things for the week, each with someone behind it", async () => {
    expect(await week(db, doctor, { all: [], open: [], journeys: await journeys(db) }), "an empty practice is told nothing").toEqual([]);
    for (let i = 0; i < 4; i++) { await person({ days: [457, 305, 157] }); await person({ days: [40] }); await person({ days: [200, 140, 80], email: false }); }
    const all = await senses(db), t = await week(db, doctor, { all, open: await openings(db, doctor, new Date(), all), journeys: await journeys(db) }); expect(t).toHaveLength(3); expect(t.map((x) => x.key)).toEqual(expect.arrayContaining(["call-late"]));
    for (const x of t) expect(x.href).toMatch(/^\/clinic\/growth\?view=/);
  });
  it("offers up to three times, on more than one day, and none that is gone", () => {
    const d = (n: number) => addDays(day, n), free = { karaj: [{ day: d(2), times: ["13:00", "18:00", "18:20", "19:00"] }, { day: d(4), times: ["18:20"] }, { day: d(6), times: null }], tehran: [] };
    const t = timesFor(free, { usual: { office: "karaj", weekday: null, part: "evening", clock: "18:20" }, office: "karaj", expected: d(3) }, day); expect(t).toHaveLength(3); expect(new Set(t.map((x) => x.day)).size).toBe(2); expect(t.every((x) => free.karaj.find((y) => y.day === x.day)!.times!.includes(x.clock))).toBe(true);
    expect(timesFor(free, { usual: { office: "tehran", weekday: null, part: null, clock: null }, office: "tehran", expected: null }, day)).toEqual([]);
    expect(letterOf({ kind: "due", body: "متن", gift: null, gift_days: null }, { name: "مینا", link: "https://x/g/1", stop: "https://x/n/2", times: [{ name: "شنبه", link: "https://x/g/1?t=1" }] })).toContain("شنبه: https://x/g/1?t=1\n\nوقت‌های دیگر: https://x/g/1");
  });
  it("answers for one person as for everyone", async () => { const a = await person({ days: [457, 305, 157] }); expect(await senseBy(db, a)).toEqual((await senses(db)).find((x) => x.id === a)); });
});
