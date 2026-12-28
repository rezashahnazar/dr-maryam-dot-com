/** The doctor's first days: what is asked, in which order, and what each answer really does. */
import { beforeAll, describe, expect, it } from "vitest";
import { offices } from "@/content/practice";
import { questions } from "@/content/start";
import { attention } from "@/lib/attention";
import { clubRules } from "@/lib/club";
import { many, one, type Db } from "@/lib/db";
import { after, checkDays, decide, decisions, handled, nowOf, stepsFor } from "@/lib/decide";
import { embeddedDb } from "@/lib/embedded";
import { factsOf, saveFacts } from "@/lib/facts";
import { nextFor, noteShown, shownTo } from "@/lib/guides";
import { inviteLetter } from "@/lib/letters";
import { applyMigrations } from "@/lib/migrate";
import { Refused } from "@/lib/refused";
import { onlineOn, saveHours } from "@/lib/schedule";
import { invite, invited, join, lapsed, renew, staffOf, type Staff } from "@/lib/staff";

const refused = (p: Promise<unknown>) => expect(p).rejects.toBeInstanceOf(Refused);
describe("the first days", () => {
  let db: Db, doctor: Staff, desk: Staff, admin: Staff;
  beforeAll(async () => {
    process.env.CLINICAL_RECORDS = "on"; process.env.OPENROUTER_API_KEY = "test";
    db = await embeddedDb(); await applyMigrations(db);
    const add = async (name: string, mobile: string, role: Staff["role"], where: Staff["offices"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password, email, email_ok) values ($1, $2, $3, $4, 'x', $5, now()) returning id", [name, mobile, role, where, `${role}@example.com`]))!.id, name, mobile, role, offices: where } as Staff);
    doctor = await add("دکتر آزمایشی", "09120000001", "doctor", ["karaj", "tehran"]); admin = await add("مدیر آزمایشی", "09120000004", "admin", ["karaj", "tehran"]);
    desk = { ...doctor, role: "assistant" };
  }, 60_000);
  const next = async () => nowOf(await stepsFor(db, doctor))?.next.id;

  it("asks one thing at a time, and nothing of an assistant", async () => {
    expect(await stepsFor(db, desk)).toEqual([]);
    expect(await next()).toBe("team");
    expect(after(await stepsFor(db, doctor), "team")?.id).toBe("hours");
    expect(new Set(questions.map((x) => x.id)).size).toBe(questions.length);
  });
  it("counts what is really there, not only what was pressed", async () => {
    await invite(db, doctor, { email: "desk@example.com", role: "assistant", offices: ["karaj"] });
    expect(await next()).toBe("hours");
    await saveHours(db, doctor, (["karaj", "tehran"] as const).flatMap((office) => offices[office].days.map((weekday) => ({ office, weekday, opens: "13:00", closes: "20:00" }))), { minutes: 20, hoursBefore: 3 });
    expect(await next()).toBe("prices");
  });
  it("moves to what patients meet when the beginning is done, and never counts what can wait", async () => {
    for (const x of ["prices", "facts", "phone"]) await decide(db, doctor, x, "yes");
    expect(nowOf(await stepsFor(db, doctor))).toMatchObject({ stage: "patients", done: 0, of: 5 });
    for (const x of ["signs", "intake", "care"]) await decide(db, doctor, x, "yes");
    await decide(db, doctor, "checks", "no");
    await decide(db, doctor, "online", "no");
    expect(nowOf(await stepsFor(db, doctor))).toBeNull();
    expect((await nextFor(db, doctor, {})).next).toBeNull();
  });
  it("does what the answer says, in the same breath", async () => {
    await decide(db, doctor, "online", "yes"); expect(await onlineOn(db)).toBe(true);
    await decide(db, doctor, "online", "no"); expect(await onlineOn(db)).toBe(false);
    await decide(db, doctor, "club", "yes"); expect((await clubRules(db)).on).toBe(true);
    await decide(db, doctor, "checks", "yes", { days: "۲ و ۱۴" }); expect(await checkDays(db)).toEqual([2, 14]);
    await refused(decide(db, doctor, "checks", "yes", { days: "چند روز" }));
    await decide(db, doctor, "checks", "no"); expect(await checkDays(db)).toEqual([]);
  });
  it("leaves medical questions to the doctor", async () => {
    for (const x of questions.filter((v) => v.medical)) await refused(decide(db, admin, x.id, "yes"));
    await decide(db, admin, "hours", "yes");
    await refused(decide(db, desk, "hours", "yes")); await refused(decide(db, doctor, "nonsense", "yes")); await refused(decide(db, doctor, "signs", "maybe"));
  });
  it("carries a note to the administrator, and comes back to her once it is done", async () => {
    Object.assign(process.env, { RESEND_API_KEY: "test", MAIL_FROM: "clinic@example.com" });
    await refused(decide(db, doctor, "signs", "note", { note: " " }));
    await decide(db, doctor, "signs", "note", { note: "سردرد شدید را هم اضافه کنید" });
    expect((await one<{ email: string; body: string }>(db, "select email, body from clinic.outbox order by created_at desc limit 1"))).toMatchObject({ email: "admin@example.com", body: expect.stringContaining("سردرد شدید") });
    expect((await attention(db, admin)).map((x) => x.key)).toContain("notesigns");
    expect(nowOf(await stepsFor(db, doctor))).toBeNull();
    await refused(handled(db, doctor, "signs")); await handled(db, admin, "signs");
    expect((await attention(db, admin)).map((x) => x.key)).not.toContain("notesigns");
    expect((await nextFor(db, doctor, {})).next).toMatchObject({ again: true, href: "/clinic/start?q=signs" });
    await decide(db, doctor, "signs", "yes");
    expect((await decisions(db)).find((d) => d.topic === "signs")).toMatchObject({ choice: "yes", note: null, handled_at: null });
    delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM;
  });
  it("can be put off for a day", async () => {
    await noteShown(db, doctor, { rest: true });
    expect((await nextFor(db, doctor, await shownTo(db, doctor))).rest).toBe(true);
    expect((await nextFor(db, doctor, { rest: "2020-01-01" })).rest).toBe(false);
  });
  it("keeps the facts only she knows, and refuses what cannot be one", async () => {
    await saveFacts(db, doctor, { karaj: "۸۰۳", tehran: "", visit: "۵۰۰٬۰۰۰", council: "۱۲۳۴۵۶", english: true });
    expect(await factsOf(db)).toEqual({ unit: { karaj: "803" }, visit: 500_000, council: "123456", english: true });
    await refused(saveFacts(db, doctor, { karaj: "طبقه هشت", tehran: "", visit: "", council: "", english: false }));
    await refused(saveFacts(db, desk, { karaj: "", tehran: "", visit: "", council: "", english: false }));
    await saveFacts(db, doctor, { karaj: "", tehran: "", visit: "", council: "", english: false });
    expect(await factsOf(db)).toEqual({ unit: {}, visit: null, council: null, english: false });
  });
  it("gives a lapsed invitation a new link, once, and only to the invited address", async () => {
    const { token } = await invite(db, doctor, { email: "late@example.com", role: "assistant", offices: ["tehran"] });
    expect(await renew(db, token)).toBeUndefined();
    expect((await one<{ d: number }>(db, "select extract(epoch from until - now())::int / 86400 as d from clinic.invites where email = 'late@example.com'"))!.d).toBeGreaterThanOrEqual(6);
    await db.query("update clinic.invites set until = now() - interval '1 minute' where email = 'late@example.com'");
    expect(await invited(db, token)).toBeUndefined(); expect((await lapsed(db, token))?.email).toBe("late@example.com");
    const fresh = await renew(db, token);
    expect(fresh).toMatchObject({ email: "late@example.com", role: "assistant", offices: ["tehran"] });
    expect(await renew(db, token)).toBeUndefined(); expect(await lapsed(db, "x".repeat(43))).toBeUndefined();
    const s = await staffOf(db, await join(db, fresh!.token, "a-long-password", { name: "دستیار تهران", mobile: "09120000009" }));
    expect(s).toMatchObject({ email: "late@example.com", verified: false });
    expect(await many(db, "select 1 from clinic.invites where email = 'late@example.com'")).toEqual([]);
  });
  it("says in the invitation what it is, who sent it and what will be asked", () => {
    const [subject, body] = inviteLetter({ role: "doctor", offices: ["karaj", "tehran"], link: "https://www.dr-maryam.com/clinic/join/x", by: "رضا شاهنظر" });
    expect(subject).toBe("برنامه‌ی مطب شما آماده است"); expect(body).toContain("رضا شاهنظر"); expect(body).toContain("\nhttps://www.dr-maryam.com/clinic/join/x\n"); expect(body).toContain("یک هفته");
  });
});
