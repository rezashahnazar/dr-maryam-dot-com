/** Campaigns: who may be written to, what may be said, what is held back, and what is counted afterwards. */
import { beforeAll, describe, expect, it } from "vitest";
import { campaignKinds, seasons } from "@/content/campaigns";
import { offices } from "@/content/practice";
import { clubRules, join, memberOf, saveRules } from "@/lib/club";
import { campaignOf, campaignsMorning, ideas, letterOf, lift, newCampaign, opened, polite, quietDay, reach, results, saveCampaign, startCampaign, stopCampaign, stopNews, troubles } from "@/lib/campaigns";
import { addDays, nextOpen, today, weekdayOf } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { applyMigrations } from "@/lib/migrate";
import { setNews } from "@/lib/news";
import { addPatient } from "@/lib/patients";
import type { Staff } from "@/lib/staff";

const day = today();
describe("campaigns", () => {
  let db: Db, doctor: Staff, admin: Staff, desk: Staff, n = 0;
  const letters = () => many<{ email: string; subject: string; body: string; status: string; send_at: Date }>(db, "select email, subject, body, status, send_at from clinic.outbox where kind = 'campaign' order by email");
  /** Someone last seen some days ago, with an email and a yes unless told otherwise. */
  const person = async (ago: number, o: { email?: boolean; news?: boolean; visits?: number } = {}) => {
    const k = ++n, id = await addPatient(db, doctor, "karaj", { name: `بیمار ${"آبپتجدرسشعفقکگلمنوهی"[k % 20]}${"آبپتجدرسشعفقکگلمنوهی"[Math.floor(k / 20)]}م`, mobile: `0912${String(1000000 + k)}`, birth_year: null });
    if (o.email !== false) await db.query("update clinic.patients set email = $2 where id = $1", [id, `p${k}@mail.example`]);
    if (o.news !== false) await setNews(db, id, true);
    for (let i = 0; i < (o.visits ?? 2); i++) await db.query("insert into clinic.visits (code, office, day, clock, name, mobile, patient_id, status, source, created_at) values ($1, 'karaj', $2, '15:00', 'x y', '09120000000', $3, 'done', 'phone', $2::date - interval '2 days')", [`${"ABCDEFGHJKLMNPQRSTUVWXYZ"[k % 24]}${String(10000 + k * 7 + i)}`, addDays(day, -ago - i * 20), id]);
    return id;
  };
  beforeAll(async () => {
    process.env.CLINICAL_RECORDS = "on"; process.env.RESEND_API_KEY = "x"; process.env.MAIL_FROM = "a@b.c";
    db = await embeddedDb(); await applyMigrations(db);
    const add = async (name: string, mobile: string, role: Staff["role"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ($1, $2, $3, '{karaj,tehran}', 'x') returning id", [name, mobile, role]))!.id, name, role, offices: ["karaj", "tehran"] });
    doctor = await add("دکتر آزمایشی", "09120000001", "doctor"); admin = await add("مدیر آزمایشی", "09120000004", "admin"); desk = await add("دستیار آزمایشی", "09120000002", "assistant");
  }, 60_000);

  it("writes only to people who said yes, have an email, and are not in trouble", async () => {
    const yes = await person(200), silent = await person(200, { news: false }), blank = await person(200, { email: false }), hurt = await person(200), booked = await person(200), fresh = await person(20);
    await db.query("insert into clinic.checkins (patient_id, feeling, signs) values ($1, 'warning', '{pain}')", [hurt]);
    await db.query("insert into clinic.visits (code, office, day, name, mobile, patient_id, status, source) values ('ZZZZZ1', 'karaj', $1, 'x y', '09120000000', $2, 'confirmed', 'phone')", [nextOpen("karaj", addDays(day, 1)), booked]);
    const id = await newCampaign(db, admin, "lapsed", {}); await saveCampaign(db, admin, id, { subject: "مدتی است شما را ندیده‌ایم", body: "مدتی است شما را در مطب ندیده‌ایم.\n\nاگر سؤالی دارید جواب بدهید.", gift: null, giftDays: null, hold: 0 });
    const c = (await campaignOf(db, id))!;
    expect(await reach(db, c)).toMatchObject({ all: 4, fit: 1, held: 0, silent: 1, noEmail: 1 });
    await expect(startCampaign(db, admin, id), "only the doctor signs").rejects.toThrow();
    await expect(newCampaign(db, desk, "due", {})).rejects.toThrow("پزشک و مدیر");
    expect(await startCampaign(db, doctor, id)).toBe(1);
    const [l] = await letters();
    expect(l!.body).toContain("/g/"); expect(l!.body).toMatch(/\/n\/[0-9a-f-]{36}$/); expect(l!.body.startsWith("سلام بیمار")).toBe(true);
    expect([yes, silent, blank, fresh].length).toBe(4);
    expect(await campaignsMorning(db), "the next morning writes to nobody twice").toBe(0);
    await person(300); expect(await campaignsMorning(db), "but finds whoever is new").toBe(1);
    await expect(startCampaign(db, doctor, await newCampaign(db, doctor, "lapsed", {}))).rejects.toThrow("روشن است");
    await stopCampaign(db, doctor, id); expect((await letters()).every((x) => x.status === "dropped")).toBe(true);
    await person(300); expect(await campaignsMorning(db)).toBe(0);
  });
  it("leaves people alone for three weeks after any of these", async () => {
    const id = await newCampaign(db, doctor, "season", { season: "winter" }), r = await reach(db, (await campaignOf(db, id))!);
    expect(r.recent).toBe(2); expect(r.fit).toBeGreaterThan(0);
  });
  it("will not say what anyone was treated for, nor boast, nor promise", () => {
    const say = (kind: "due" | "season", body: string) => troubles({ kind, subject: "عنوان نمونه", body: `${body} این جمله برای پر شدن متن است.` });
    expect(say("due", "وقت تکرار بوتاکس شما رسیده است.")[0]).toContain("بوتاکس"); expect(say("due", "وقت تزریق بعدی رسیده است.")).toHaveLength(1);
    expect(say("season", "بعد از لیزر آفتاب نگیرید.")).toEqual([]);
    expect(say("season", "بهترین مطب کرج")[0]).toContain("اغراق"); expect(say("season", "نتیجه تضمین می‌شود.")).toHaveLength(1); expect(say("season", "ببینید: https://x.ir")).toHaveLength(1);
    for (const k of campaignKinds.filter((x) => x.body)) expect(troubles({ kind: k.id, subject: k.subject, body: k.body }), k.id).toEqual([]);
    for (const x of seasons) expect(troubles({ kind: "season", subject: x.subject, body: x.body }), x.id).toEqual([]);
    expect(new Set(seasons.flatMap((x) => x.months)).size).toBe(12);
  });
  it("gives the credit it promises, once, and only to members", async () => {
    await saveRules(db, doctor, { ...(await clubRules(db)), on: true });
    const a = await person(40, { visits: 1 }), b = await person(41, { visits: 1 }); await join(db, doctor, a, { news: true });
    const id = await newCampaign(db, doctor, "second", {});
    await expect(saveCampaign(db, doctor, id, { subject: "سلام دوباره", body: "حدود یک ماه از اولین ویزیت شما می‌گذرد.", gift: 200_000, giftDays: 1, hold: 0 })).rejects.toThrow("مهلت");
    await saveCampaign(db, doctor, id, { subject: "سلام دوباره", body: "حدود یک ماه از اولین ویزیت شما می‌گذرد.", gift: 200_000, giftDays: 30, hold: 0 });
    expect(await startCampaign(db, doctor, id)).toBe(1); await campaignsMorning(db);
    expect((await memberOf(db, a))!.ready).toBe(200_000); expect(b).toBeTruthy();
    expect((await letters()).find((x) => x.subject === "سلام دوباره")!.body).toContain("۲۰۰٬۰۰۰ تومان اعتبار تا");
  });
  it("holds some back by chance, and counts what came of both", async () => {
    for (let i = 0; i < 40; i++) await person(90);
    const id = await newCampaign(db, doctor, "season", { season: "spring" }); await saveCampaign(db, doctor, id, { subject: "آفتاب بهار", body: "آفتاب بهار را دست‌کم نگیرید و هر روز صبح ضدآفتاب بزنید.", gift: null, giftDays: null, hold: 50 });
    const sent = await startCampaign(db, doctor, id), r0 = (await results(db, id))[0]!;
    expect(r0.sent).toBe(sent); expect(r0.held).toBeGreaterThan(8); expect(r0).toMatchObject({ came: 0, heldCame: 0, opened: 0 });
    const got = await many<{ p: string; key: string }>(db, "select patient_id as p, key from clinic.campaign_people where campaign_id = $1 and arm = 'sent' order by key limit 6", [id]);
    for (const [i, g] of got.entries()) {
      await db.query("insert into clinic.visits (code, office, day, name, mobile, patient_id, status, source) values ($1, 'karaj', $2, 'x y', '09120000000', $3, 'done', 'web')", [`YYYY${10 + i}`, day, g.p]);
      await db.query("insert into clinic.payments (patient_id, office, day, method, toman, staff_id) values ($1, 'karaj', $2, 'pos', 1000000, $3), ($1, 'karaj', $2, 'credit', 500000, $3)", [g.p, day, doctor.id]);
    }
    expect(await opened(db, got[0]!.key)).toBe("/book"); expect(await opened(db, got[0]!.key)).toBe("/book"); expect(await opened(db, "nothing")).toBe("/book");
    const r = (await results(db, id))[0]!;
    expect(r).toMatchObject({ came: 6, booked: 6, opened: 1, income: 6_000_000 });
    expect(lift({ ...r, sent: 100, came: 30, held: 10, heldCame: 1 })).toBe(20); expect(lift({ ...r, sent: 10, held: 1 })).toBeNull();
  });
  it("stops for good when someone asks, and takes back what has not left", async () => {
    const p = await person(95), key = (await one<{ k: string }>(db, "select news_key as k from clinic.patients where id = $1", [p]))!.k;
    const id = await newCampaign(db, doctor, "season", { season: "summer" }); await saveCampaign(db, doctor, id, { subject: "تابستان", body: "ضدآفتاب را هر دو ساعت تکرار کنید و سایه را انتخاب کنید.", gift: null, giftDays: null, hold: 0 }); await startCampaign(db, doctor, id);
    expect(await stopNews(db, "not-a-key")).toBe(false); expect(await stopNews(db, key)).toBe(true);
    expect((await one(db, "select news from clinic.patients where id = $1", [p]))).toEqual({ news: false });
    expect((await one(db, "select status from clinic.outbox where email = (select email from clinic.patients where id = $1)", [p]))).toEqual({ status: "dropped" });
    expect((await results(db, id))[0]!.left).toBe(1);
  });
  it("suggests what the books show, and nothing twice", async () => {
    for (const d of offices.karaj.days) await db.query("insert into clinic.hours (office, weekday, opens, closes) values ('karaj', $1, '13:00', '20:00')", [d]);
    const q = (await quietDay(db))!; expect(offices[q.office].days).toContain(weekdayOf(q.day)); expect(q.full).toBeLessThan(35);
    const first = await ideas(db); expect(first.map((x) => x.kind)).toContain("quiet");
    const id = await newCampaign(db, doctor, "quiet", q); expect((await campaignOf(db, id))!.body).not.toContain("{");
    expect((await ideas(db)).some((x) => x.kind === "quiet" && x.about.day === q.day && x.about.office === q.office)).toBe(false);
    await expect(newCampaign(db, doctor, "quiet", { office: "karaj", day: "2020-01-01" })).rejects.toThrow("روز و مطب");
    await expect(newCampaign(db, doctor, "read", {})).rejects.toThrow("منتشر");
  });
  it("sends in daylight", () => {
    const at = (iso: string) => polite(new Date(iso)).toISOString();
    expect(at("2026-12-27T02:00:00Z")).toBe("2026-12-27T06:30:00.000Z"); expect(at("2026-12-27T09:00:00Z")).toBe("2026-12-27T09:00:00.000Z"); expect(at("2026-12-27T19:00:00Z")).toBe("2026-12-28T06:30:00.000Z");
    expect(letterOf({ kind: "read", body: "متن", gift: null, gift_days: null }, { name: "مینا", link: "https://x/g/1", stop: "https://x/n/2" })).toContain("خواندن در سایت: https://x/g/1");
  });
});
