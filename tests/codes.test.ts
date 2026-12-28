/** Email for everyone who works here: proving it, entering with a code, and a new password. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { askEmail, askReset, masked, newPassword, passCode, sendAgain, sendCode, stepOf, trusted } from "@/lib/codes";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { html } from "@/lib/mail";
import { applyMigrations } from "@/lib/migrate";
import { Refused } from "@/lib/refused";
import { fromBot } from "@/lib/inbound";
import { closeMessage, messages } from "@/lib/inbox";
import { onlineOn, setOnline } from "@/lib/schedule";
import { endInvite, everyOfficeStaffed, everyoneByEmail, firstAccount, invite, inviteAgain, invited, invites, join, knownBy, members, reinvite, secret, setActive, setAlerts, setOffices, signIn, staffOf, type Staff } from "@/lib/staff";

const refused = (p: Promise<unknown>) => expect(p).rejects.toBeInstanceOf(Refused);
type Mail = { to: string[]; subject: string; text: string };
let sent: Mail[] = [], down = false;
const code = () => /(\d{6})/.exec(sent.at(-1)!.subject)![1]!, other = (c: string) => String((Number(c) + 1) % 1_000_000).padStart(6, "0");
beforeEach(() => {
  sent = []; down = false;
  Object.assign(process.env, { RESEND_API_KEY: "k", MAIL_FROM: "clinic@example.com", CLINIC_SETUP_KEY: "only-for-this-test" });
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => { if (down) return new Response("{}", { status: 500 }); sent.push(JSON.parse(init.body as string)); return Response.json({ id: "e" }); });
});
afterEach(() => { vi.unstubAllGlobals(); for (const k of ["RESEND_API_KEY", "MAIL_FROM", "CLINIC_SETUP_KEY"]) delete process.env[k]; });

describe("email and codes", () => {
  let db: Db, doctor: Staff, desk: string;
  const PW = "a long password", as = async (session: string) => (await staffOf(db, session))!, forget = () => db.query("delete from clinic.attempts");
  beforeAll(async () => { db = await embeddedDb(); await applyMigrations(db); }, 60_000);
  beforeEach(forget);

  it("proves the first account's address before it counts", async () => {
    doctor = await as(await firstAccount(db, "only-for-this-test", { name: "دکتر آزمایشی", mobile: "09120000001", email: "typo@example.com", role: "doctor", offices: [] }, PW));
    expect([doctor.email, doctor.verified, await everyoneByEmail(db), await everyOfficeStaffed(db, true), await everyOfficeStaffed(db)]).toEqual(["typo@example.com", false, false, false, true]);
    const t = await askEmail(db, doctor, "doctor@example.com");
    expect(sent.at(-1)!.to).toEqual(["doctor@example.com"]);
    expect(sent.at(-1)!.text).toContain(code());
    await refused(passCode(db, t, other(code()), doctor.id));
    const p = await passCode(db, t, code().replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]!), doctor.id);
    expect(p).toMatchObject({ kind: "email", first: true });
    expect(p).not.toHaveProperty("session");
    expect(await one(db, "select email, email_ok is not null as ok from clinic.staff where id = $1", [doctor.id])).toEqual({ email: "doctor@example.com", ok: true });
    expect([await everyoneByEmail(db), await everyOfficeStaffed(db, true)]).toEqual([true, true]);
  });
  it("takes a code once, from the browser that asked, and only five guesses", async () => {
    const t = await sendCode(db, doctor.id, "enter", "doctor@example.com"), c = code();
    await refused(passCode(db, secret(), c));
    const p = await passCode(db, t, c);
    if (p.kind === "reset") throw new Error("wrong kind");
    expect((await as(p.session!)).id).toBe(doctor.id);
    expect([await trusted(db, doctor.id, p.device), await trusted(db, "00000000-0000-4000-8000-000000000000", p.device), await trusted(db, doctor.id, "x"), await trusted(db, doctor.id, undefined)]).toEqual([true, false, false, false]);
    await refused(passCode(db, t, c));
    const u = await sendCode(db, doctor.id, "enter", "doctor@example.com"), d = code();
    for (let i = 0; i < 5; i++) await refused(passCode(db, u, other(d)));
    await refused(passCode(db, u, d));
    expect(await many(db, "select 1 from clinic.codes where code_hash like '%' || $1 || '%'", [d])).toHaveLength(0);
  });
  it("replaces a code that did not arrive, after a moment, and lets old ones die", async () => {
    const t = await sendCode(db, doctor.id, "enter", "doctor@example.com"), first = code();
    await refused(sendAgain(db, t));
    await db.query("update clinic.codes set sent_at = now() - interval '1 minute'");
    await sendAgain(db, t);
    const next = code();
    if (next !== first) await refused(passCode(db, t, first));
    expect(await passCode(db, t, next)).toMatchObject({ kind: "enter" });
    const u = await sendCode(db, doctor.id, "enter", "doctor@example.com");
    await db.query("update clinic.codes set until = now() - interval '1 second'");
    expect(await stepOf(db, u)).toBeUndefined();
    await refused(passCode(db, u, code()));
  });
  it("sends few codes, and says so when none could be sent", async () => {
    for (let i = 0; i < 8; i++) await sendCode(db, doctor.id, "enter", "doctor@example.com");
    await refused(sendCode(db, doctor.id, "enter", "doctor@example.com"));
    await forget(); await db.query("delete from clinic.codes");
    down = true;
    await refused(sendCode(db, doctor.id, "enter", "doctor@example.com"));
    expect(await many(db, "select 1 from clinic.codes")).toHaveLength(0);
  });
  it("invites by email, and a link alone proves no address", async () => {
    await refused(invite(db, doctor, { email: "doctor@example.com", role: "assistant", offices: ["karaj"] }));
    const { token } = await invite(db, doctor, { email: "desk@example.com", role: "assistant", offices: ["karaj"] });
    let s = await as(await join(db, token, PW, { name: "دستیار کرج", mobile: "09120000002" }));
    desk = s.id;
    expect([s.email, s.verified]).toEqual(["desk@example.com", false]);
    await refused(askEmail(db, s, "doctor@example.com"));
    await passCode(db, await askEmail(db, s, "desk@example.com"), code(), s.id);
    s = (await one<Staff>(db, "select id, email_ok is not null as verified from clinic.staff where id = $1", [desk]))!;
    expect(s.verified).toBe(true);
    const again = await reinvite(db, doctor, desk);
    expect(again).toMatchObject({ email: "desk@example.com", role: "assistant" });
    expect((await as(await join(db, again.token, PW))).verified).toBe(false);
    const me = (await one<Staff>(db, "select id, name, role, offices from clinic.staff where id = $1", [desk]))!;
    await passCode(db, await askEmail(db, me, "desk@example.com"), code(), desk);
  });
  it("knows people by email or mobile, and tells nobody apart from strangers", async () => {
    expect((await knownBy(db, "desk@example.com", PW))?.id).toBe(desk);
    expect((await knownBy(db, "09120000002", PW))?.id).toBe(desk);
    expect([await knownBy(db, "desk@example.com", "wrong password"), await knownBy(db, "nobody@example.com", PW), await knownBy(db, null, PW), await signIn(db, "nobody@example.com", PW)]).toEqual([null, null, null, null]);
  });
  it("changes a password with a code, and signs every other browser out", async () => {
    const before = await signIn(db, "desk@example.com", PW), t = secret();
    await askReset(db, "nobody@example.com", secret());
    expect(sent).toHaveLength(0);
    await askReset(db, "desk@example.com", t);
    expect(sent.at(-1)!.to).toEqual(["desk@example.com"]);
    await refused(newPassword(db, t, "another password"));
    expect(await passCode(db, t, code())).toEqual({ kind: "reset" });
    await refused(newPassword(db, t, "short"));
    await refused(newPassword(db, secret(), "another password"));
    const p = await newPassword(db, t, "another password");
    expect([(await as(p.session)).id, await staffOf(db, before!), await signIn(db, "desk@example.com", PW), Boolean(await signIn(db, "desk@example.com", "another password"))]).toEqual([desk, undefined, null, true]);
    expect(sent.at(-1)!.subject).toBe("رمز شما عوض شد");
    await refused(newPassword(db, t, "one more password"));
  });
  it("moves to a new address only for the person signed in, and tells the old one", async () => {
    const me = (await one<Staff>(db, "select id, name, role, offices, email from clinic.staff where id = $1", [desk]))!;
    let t = await askEmail(db, me, "new@example.com");
    await refused(passCode(db, t, code(), doctor.id));
    t = await askEmail(db, me, "new@example.com");
    await passCode(db, t, code(), desk);
    expect(sent.at(-1)!.to).toEqual(["desk@example.com"]);
    const e = await sendCode(db, desk, "enter", "desk@example.com");
    await refused(passCode(db, e, code()));
  });
  it("lets nobody in after an account is closed", async () => {
    const t = await sendCode(db, desk, "enter", "new@example.com"), c = code();
    await setActive(db, doctor, desk, false);
    await refused(passCode(db, t, c));
    await askReset(db, "new@example.com", secret());
    expect(sent).toHaveLength(1);
  });
  it("hides most of an address", () => expect([masked("reza@example.com"), masked("ab@x.ir")]).toEqual(["r•••a@example.com", "a•••@x.ir"]));
});

it("writes the direction on every part of a letter, because mail programs drop it from the page", () => {
  const h = html("کد", "سلام\n\n123456\n\nدیدن:\nhttps://www.dr-maryam.com/clinic");
  expect(h.match(/<(?:p|div|body)\b[^>]*>/g)!.every((x) => x.includes('dir="rtl"'))).toBe(true);
  expect(h).toContain('<span dir="ltr" style="letter-spacing:6px">123456</span>');
  // One named link is what the letter is for, so it is a button. With two, both stay plain links.
  expect(h).toMatch(/<a href="https:\/\/www\.dr-maryam\.com\/clinic" style="display:inline-block[^"]*background:#651d32[^"]*">دیدن<\/a>/);
  expect(html("x", "نقشه:\nhttps://a.example/1\n\nلغو:\nhttps://a.example/2")).not.toContain("inline-block");
});

describe("a team that shares offices", () => {
  let db: Db, doctor: Staff, admin: Staff;
  const PW = "a long password", as = async (session: string) => (await staffOf(db, session))!;
  const enter = async (by: Staff, role: Staff["role"], where: Staff["offices"], n: number) => as(await join(db, (await invite(db, by, { email: `p${n}@example.com`, role, offices: where })).token, PW, { name: `همکار شماره ${n}`, mobile: `0912000010${n}` }));
  const row = async (id: string) => (await members(db)).find((m) => m.id === id)!;
  beforeAll(async () => {
    process.env.CLINIC_SETUP_KEY = "only-for-this-test";
    db = await embeddedDb(); await applyMigrations(db);
    admin = await as(await firstAccount(db, "only-for-this-test", { name: "مدیر آزمایشی", mobile: "09120000100", email: "admin@example.com", role: "admin", offices: [] }, PW));
    doctor = await enter(admin, "doctor", [], 1);
  }, 60_000);

  it("takes several assistants for one office, and one for both", async () => {
    const a = await enter(admin, "assistant", ["karaj"], 2), b = await enter(doctor, "assistant", ["karaj", "tehran"], 3);
    expect([a.offices, b.offices]).toEqual([["karaj"], ["karaj", "tehran"]]);
    expect([(await row(a.id)).alerts, (await row(b.id)).alerts, (await row(doctor.id)).alerts, (await row(admin.id)).alerts]).toEqual([["karaj"], ["karaj", "tehran"], ["doctor"], []]);
    await refused(invite(db, a, { email: "x@example.com", role: "assistant", offices: ["karaj"] }));
    await refused(invite(db, admin, { email: "x@example.com", role: "assistant", offices: [] }));
  });
  it("moves an assistant between offices, and the news with her", async () => {
    const a = (await members(db)).find((m) => m.email === "p2@example.com")!;
    await setOffices(db, doctor, a.id, ["karaj", "tehran"]);
    expect(await row(a.id)).toMatchObject({ offices: ["karaj", "tehran"], alerts: ["karaj", "tehran"] });
    await setAlerts(db, admin, { [a.id]: ["tehran"] });
    await setOffices(db, admin, a.id, ["karaj"]);
    expect(await row(a.id)).toMatchObject({ offices: ["karaj"], alerts: [] });
    await setAlerts(db, admin, { [a.id]: ["karaj", "tehran", "doctor", "nonsense"] });
    expect((await row(a.id)).alerts).toEqual(["karaj", "doctor"]);
    await refused(setOffices(db, a, a.id, ["tehran"]));
    await refused(setOffices(db, admin, doctor.id, ["tehran"]));
    await refused(setAlerts(db, a, { [a.id]: [] }));
  });
  it("keeps one open invitation for each address, which can be sent again or taken back", async () => {
    const first = await invite(db, doctor, { email: "late@example.com", role: "assistant", offices: ["karaj"] }), next = await inviteAgain(db, admin, first.id), me = { name: "دیر آمده", mobile: "09120000108" };
    expect(await invites(db)).toHaveLength(1);
    expect(await invited(db, first.token)).toBeUndefined();
    expect(await invited(db, next.token)).toMatchObject({ kind: "new", email: "late@example.com", offices: ["karaj"] });
    await endInvite(db, doctor, first.id);
    await refused(join(db, next.token, PW, me));
    const { token } = await invite(db, doctor, { email: "late@example.com", role: "assistant", offices: ["tehran"] });
    await refused(join(db, token, PW, { ...me, mobile: "09120000102" }));
    expect((await as(await join(db, token, PW, me))).offices).toEqual(["tehran"]);
    await refused(invite(db, doctor, { email: "late@example.com", role: "assistant", offices: ["karaj"] }));
  });
  it("lets someone who left come back to the same record", async () => {
    const old = (await members(db)).find((m) => m.email === "p3@example.com")!;
    await setActive(db, doctor, old.id, false);
    const { token } = await invite(db, doctor, { email: "p3@example.com", role: "assistant", offices: ["tehran"] });
    expect((await as(await join(db, token, PW, { name: "همکار شماره ۳", mobile: old.mobile }))).id).toBe(old.id);
  });
  it("sends one answer when two people answer at once", async () => {
    Object.assign(process.env, { TELEGRAM_BOT_TOKEN: "t", CLINICAL_RECORDS: "on" });
    await fromBot(db, "telegram", { message: { message_id: 1, chat: { id: 5, type: "private" }, from: { first_name: "مینا" }, text: "سلام، وقت خالی دارید؟" } });
    const [m] = await messages(db, doctor, "open"), b = (await members(db)).find((x) => x.email === "p2@example.com")!;
    sent = [];
    const both = await Promise.allSettled([closeMessage(db, doctor, m!.id, "بله، شنبه."), closeMessage(db, b, m!.id, "بله، یکشنبه.")]);
    expect(both.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(sent).toHaveLength(1);
    delete process.env.TELEGRAM_BOT_TOKEN;
  });
  it("opens booking only when someone here says so", async () => {
    expect(await onlineOn(db)).toBe(false);
    await refused(setOnline(db, (await members(db)).find((m) => m.role === "assistant")!, true));
    await setOnline(db, admin, true);
    expect(await onlineOn(db)).toBe(true);
    await setOnline(db, doctor, false);
    expect(await onlineOn(db)).toBe(false);
  });
});
