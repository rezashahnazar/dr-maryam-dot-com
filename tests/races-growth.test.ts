/**
 * Growth when two things happen at the same moment, on a real Postgres with real connections side by side:
 *   RACE_DATABASE_URL=postgres://postgres@127.0.0.1:55432/dm_growth pnpm vitest run tests/races-growth.test.ts
 * The database inside this process has one connection and cannot show a race, so without an address these are left out.
 */
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { offices } from "@/content/practice";
import { campaignOf, campaignsMorning, openJourney, saveCampaign, startCampaign } from "@/lib/campaigns";
import { addDays, today, weekdayOf } from "@/lib/days";
import { many, one, steady, type Db } from "@/lib/db";
import { offer, PER_TIME } from "@/lib/fill";
import { setStopped } from "@/lib/growth";
import { applyMigrations } from "@/lib/migrate";
import { notify } from "@/lib/notify";
import { offers } from "@/lib/schedule";
import { add, flushSeen } from "@/lib/seen";
import { take } from "@/lib/sooner";
import type { Staff } from "@/lib/staff";
import { createRequest } from "@/lib/visits";

const url = process.env.RACE_DATABASE_URL, day = today(), noon = (n: number) => new Date(`${addDays(day, n)}T12:00:00+03:30`);
describe.skipIf(!url)("growth, two at the same moment", () => {
  let pool: pg.Pool, db: Db, doctor: Staff, n = 0;
  const person = async (days: number[]) => {
    const i = ++n, mobile = `0915${String(1000000 + i)}`, name = "بیمار نمونه", id = (await one<{ id: string }>(db, "insert into clinic.patients (name, mobile, office, email, news, news_at, created_at) values ($1, $2, 'karaj', $3, true, now(), now() - interval '3 years') returning id", [name, mobile, `r${i}@mail.example`]))!.id;
    for (const [j, d] of days.entries()) await db.query("insert into clinic.visits (code, office, day, clock, name, mobile, patient_id, status, source, created_at) values ($1, 'karaj', $2, '18:20', $3, $4, $5, 'done', 'phone', $2::date)", [`R${i}x${j}`, addDays(day, -d), name, mobile, id]);
    return { id, mobile, name };
  };
  const due = [457, 305, 157], alive = "o.status in ('waiting', 'handed')";
  const journey = async (at = noon(0)) => { const id = await openJourney(db, doctor, "due"), c = (await campaignOf(db, id))!; await saveCampaign(db, doctor, id, { subject: c.subject, body: c.body, gift: null, giftDays: null, hold: 0 }); await startCampaign(db, doctor, id, at); return id; };
  beforeAll(async () => {
    process.env.CLINICAL_RECORDS = "on"; process.env.RESEND_API_KEY = "x"; process.env.MAIL_FROM = "a@b.c"; pool = new pg.Pool({ connectionString: url, max: 16 }); db = steady(pool);
    await db.query("drop schema if exists clinic cascade"); const c = await db.connect(); try { await applyMigrations(c); } finally { c.release(); }
    doctor = { id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ('دکتر آزمایشی', '09120000001', 'doctor', '{karaj,tehran}', 'x') returning id"))!.id, name: "دکتر آزمایشی", role: "doctor", offices: ["karaj", "tehran"] };
    for (const d of offices.karaj.days) await db.query("insert into clinic.hours (office, weekday, opens, closes) values ('karaj', $1, '13:00', '20:00')", [d]);
  }, 60_000);
  beforeEach(async () => { await db.query("truncate clinic.campaign_people, clinic.notices, clinic.outbox, clinic.campaigns, clinic.freed, clinic.waitlist, clinic.site_days, clinic.visits, clinic.patients cascade"); });
  afterAll(() => pool?.end());

  it("the morning runs twice: nobody gets two letters", async () => {
    for (let i = 0; i < 12; i++) await person(due);
    await journey(); for (let i = 0; i < 12; i++) await person(due);
    const r = await Promise.all([campaignsMorning(db, noon(0)), campaignsMorning(db, noon(0)), campaignsMorning(db, noon(0))]); expect(r.reduce((a, b) => a + b, 0)).toBe(12);
    expect(await many(db, "select patient_id from clinic.campaign_people group by 1 having count(*) > 1")).toEqual([]);
    const s = await Promise.all([campaignsMorning(db, noon(10)), campaignsMorning(db, noon(10))]); expect(s[0]! + s[1]!).toBe(24); expect(await one(db, "select count(*)::int as n from clinic.outbox")).toEqual({ n: 48 });
  }, 60_000);
  it("they book while their letter is being written: no invitation stays on its way", async () => {
    for (let round = 0; round < 4; round++) {
      const list = await Promise.all(Array.from({ length: 10 }, () => person(due))); if (!round) await journey(new Date(`${day}T08:00:00+03:30`));
      const f = (await offers(db)).karaj.flatMap((d) => (d.times ?? []).map((t) => [d.day, t] as const));
      // Half are brought in this very moment, and all of them are booking.
      await Promise.all([campaignsMorning(db, new Date(`${day}T08:30:00+03:30`)), ...list.map((p, i) => createRequest(db, { office: "karaj", day: f[i * 2]![0], clock: f[i * 2]![1], name: p.name, mobile: p.mobile }, "web"))]);
      expect(await many(db, `select o.id from clinic.outbox o where ${alive} and o.email = any($1)`, [(await many<{ email: string }>(db, "select email from clinic.patients where id = any($1)", [list.map((p) => p.id)])).map((x) => x.email)]), `round ${round}`).toEqual([]);
    }
  }, 60_000);
  it("everything is stopped while letters are being written: none is left behind", async () => {
    for (let round = 0; round < 5; round++) {
      const list = await Promise.all(Array.from({ length: 8 }, () => person([200])));
      await Promise.all([...list.map((p, i) => notify(db, "news.letter", { to: { patient: p.id }, key: `s${round} ${i}`, at: noon(1), words: { title: "خبر", letter: { subject: "خبر", body: "متن" } } })), setStopped(db, doctor, true)]);
      expect(await one(db, `select count(*)::int as n from clinic.outbox o where ${alive}`), `round ${round}`).toEqual({ n: 0 }); await setStopped(db, doctor, false);
    }
  }, 60_000);
  it("two of us offer the same time, and several people take it: each is asked once, and one has it", async () => {
    const f = (await offers(db)).karaj.find((d) => d.day > addDays(day, 1) && d.times!.length > 6)!; let d = 60; while (weekdayOf(addDays(day, -d)) !== weekdayOf(f.day)) d++;
    const list = await Promise.all(Array.from({ length: 6 }, () => person([d, d + 63, d + 126]))), press = (clock: string) => offer(db, doctor, { office: "karaj", day: f.day, picks: list.map((p) => ({ id: p.id, clock })) }).catch(() => null);
    await Promise.all([press("18:20"), press("18:20"), press("18:40")]);
    const told = await many<{ p: string; n: number }>(db, "select patient_id as p, count(*)::int as n from clinic.notices where event = 'visit.offer' group by 1"); expect(told.every((x) => x.n === 1)).toBe(true); expect(told.length).toBeLessThanOrEqual(PER_TIME * 2);
    const w = await many<{ id: string; t: string; clock: string }>(db, "select w.id, w.only_for as t, f.clock from clinic.waitlist w join clinic.freed f on f.id = w.only_for"); expect(w).toHaveLength(told.length);
    const got = (await Promise.all(w.map((x) => take(db, x.id, x.t)))).filter(Boolean); expect(got).toHaveLength(new Set(w.map((x) => x.clock)).size);
    expect(await many(db, "select clock from clinic.visits where day = $1 group by 1 having count(*) > 1", [f.day])).toEqual([]);
  }, 60_000);
  it("many read the site at once: every sum is right", async () => {
    await Promise.all(Array.from({ length: 30 }, async () => { add([{ page: "/", source: "google", step: "view" }, { page: "/book", source: "reel", step: "open" }]); await flushSeen(db); })); await flushSeen(db);
    expect((await many<{ n: number }>(db, "select n from clinic.site_days")).map((x) => x.n)).toEqual([30, 30]);
  }, 60_000);
});
