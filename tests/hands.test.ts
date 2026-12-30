/** What people lose, or do twice, when something breaks between their hand and the book: presses, sign-ins, entries made offline, pictures, copies. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { offices } from "@/content/practice";
import { trouble } from "@/content/trouble";
import { exportText, importAll, tables, type Backup } from "@/lib/backup";
import { WHOLE } from "@/client/vault";
import { addDays, today, weekdayOf } from "@/lib/days";
import { DbError, many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { publish, SHAPE } from "@/lib/gallery";
import { normalMobile, readEmail, tidyName, validName } from "@/lib/input";
import { applyMigrations } from "@/lib/migrate";
import { dayOf, sync, type Op } from "@/lib/offline";
import { once } from "@/lib/once";
import { addPatient, findPatients, setConsent } from "@/lib/patients";
import { addPhoto, photosOf, readPhoto } from "@/lib/photos";
import { markOf, stillSame } from "@/lib/same";
import { saveHours, setOnline } from "@/lib/schedule";
import { addressOf, allow, giveBack, hashPassword, openSession, visitorKey, type Staff } from "@/lib/staff";
import { saidOf } from "@/lib/trouble";

const jar = new Map<string, string>(), heads = new Headers(), later: (() => unknown)[] = [];
class Gone extends Error { digest = "NEXT_REDIRECT;x"; constructor(readonly to: string) { super("NEXT_REDIRECT"); } }
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k)! } : undefined), set: (k: string, v: string, o?: { maxAge?: number }) => { if (o?.maxAge === 0) jar.delete(k); else jar.set(k, v); } }), headers: async () => heads }));
vi.mock("next/cache", async (real) => ({ ...(await real<object>()), revalidatePath: () => {} }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: (f: () => unknown) => { later.push(f); } }));
vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), redirect: (to: string) => { throw new Gone(to); }, unstable_rethrow: (e: unknown) => { if (e instanceof Gone) throw e; } }));

const shared = globalThis as unknown as { clinicDb?: Db }, SECRET = "a long password";
let db: Db & { close(): Promise<void> }, doctor: Staff, desk: Staff, logged: string[] = [];
/** The database as the app sees it, which can be told to fail on some questions. */
let trip: ((text: string) => Error | null) | null = null;
const wire = (d: Db): Db => { const ask = (q: Db["query"]): Db["query"] => async (t, v) => { const e = trip?.(t); if (e) throw e; return q(t, v); }; return { query: ask(d.query), connect: async () => { const e = trip?.("connect"); if (e) throw e; const c = await d.connect(); return { query: ask(c.query) as Db["query"], release: c.release }; } }; };
const add = async (name: string, mobile: string, role: Staff["role"], where: Staff["offices"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password, email, email_ok) values ($1, $2, $3, $4, $5, $6, now()) returning id", [name, mobile, role, where, await hashPassword(SECRET), `${mobile}@x.example`]))!.id, name, role, offices: where });
beforeAll(async () => {
  process.env.CLINICAL_RECORDS = "on"; process.env.DATABASE_URL = "x"; for (const k of ["RESEND_API_KEY", "MAIL_FROM", "CLINIC_DEMO"]) delete process.env[k];
  db = await embeddedDb(); await applyMigrations(db); shared.clinicDb = wire(db);
  doctor = await add("دکتر آزمایشی", "09120000001", "doctor", ["karaj", "tehran"]); desk = await add("دستیار کرج", "09120000002", "assistant", ["karaj"]);
}, 60_000);
beforeEach(() => { trip = null; jar.clear(); later.length = 0; logged = []; heads.set("x-real-ip", "5.120.0.1"); vi.spyOn(console, "error").mockImplementation((...x) => { logged.push(x.join(" ")); }); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
afterAll(async () => { shared.clinicDb = undefined; await db.close(); });
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const enter = async (s: Staff) => { jar.set("clinic", await openSession(db, s.id)); };
const PLAIN = /^[^A-Za-z{}<>]+$/;

describe("one press", () => {
  const key = () => crypto.randomUUID();
  it("is done once, and its answer is given to whoever asks again", async () => {
    let n = 0; const k = key(), work = async () => { n++; await new Promise((r) => setTimeout(r, 20)); return { ok: `شد ${n}` }; };
    const all = await Promise.all([once(db, doctor.id, k, work), once(db, doctor.id, k, work), once(db, doctor.id, k, work)]);
    expect(n).toBe(1); expect(new Set(all.map((x) => x.ok)).size).toBe(1);
  });
  it("stays done when only the note about it could not be written", async () => {
    let n = 0; const k = key(); trip = (t) => (/^update clinic\.once/.test(t) ? new DbError("cut") : null);
    expect(await once(shared.clinicDb!, doctor.id, k, async () => { n++; return { ok: "شد" }; })).toEqual({ ok: "شد" }); expect(n).toBe(1); trip = null;
    expect(await one(db, "select 1 from clinic.once where key = $1", [k])).toBeTruthy();
  });
  it("may be tried again when nothing was done, and is not when nobody knows", async () => {
    const a = key(), b = key();
    await expect(once(db, doctor.id, a, async () => { throw new DbError("away"); })).rejects.toBeTruthy(); expect(await once(db, doctor.id, a, async () => ({ ok: "شد" }))).toEqual({ ok: "شد" });
    await expect(once(db, doctor.id, b, async () => { throw new DbError("cut"); })).rejects.toBeTruthy(); await db.query("update clinic.once set at = now() - interval '3 minutes' where key = $1", [b]);
    await expect(once(db, doctor.id, b, async () => ({ ok: "دوباره" }))).rejects.toThrow("معلوم نیست");
  });
});

describe("an action", () => {
  it("of someone who was signed out in the middle does nothing, keeps them on the page and shows the door", async () => {
    const { patientNew } = await import("@/app/clinic/actions"), f = form({ name: "نمونه نمونه‌ای", mobile: "09121110001", office: "karaj", once: crypto.randomUUID() });
    expect(await patientNew({}, f)).toMatchObject({ out: "/clinic/login", error: expect.stringContaining("وارد شوید") });
    expect(await one(db, "select 1 from clinic.patients where mobile = '09121110001'")).toBeUndefined();
    await enter(doctor); expect(await patientNew({}, f)).toMatchObject({ ok: expect.any(String) });
    // An account closed while its form was open is the same as signed out.
    await enter(desk); await db.query("update clinic.staff set active = false where id = $1", [desk.id]); expect(await patientNew({}, f)).toMatchObject({ out: "/clinic/login" }); await db.query("update clinic.staff set active = true where id = $1", [desk.id]);
  });
  it("says in plain words what the database did not do, and never more", async () => {
    const { patientNew } = await import("@/app/clinic/actions"); await enter(doctor);
    trip = (t) => (/insert into clinic\.patients/.test(t) ? new DbError("away") : null);
    const s = await patientNew({}, form({ name: "نمونه دوم", mobile: "09121110002", office: "karaj" })); expect(s.error).toContain("چیزی ثبت نشد"); expect(s).not.toHaveProperty("ok");
    expect(logged.join()).not.toMatch(/0912|نمونه/);
    trip = (t) => (/clinic\.sessions/.test(t) ? new DbError("away") : null); expect((await patientNew({}, form({ name: "نمونه دوم", mobile: "09121110002", office: "karaj" }))).error).toMatch(PLAIN); trip = null;
    for (const e of [new DbError("away"), new DbError("cut"), new DbError("no", { code: "23503" }), new DbError("no", { code: "23505" }), new DbError("no", { code: "22P02" }), new DbError("no", { code: "57014" }), new DbError("no", { code: "XX000" }), new TypeError("x is not a function"), null]) expect(saidOf(e)).toMatch(PLAIN);
    for (const x of Object.values(trouble)) expect(x).toMatch(PLAIN);
  });
  it("of the second of two people with the same form is refused, and the first one's words stay", async () => {
    const { patientEdit } = await import("@/app/clinic/actions"), id = await addPatient(db, doctor, "karaj", { name: "دو نفر", mobile: "09121110003", birth_year: null }), was = markOf("دو نفر", "09121110003", null, null);
    await enter(doctor); expect(await patientEdit({}, form({ patient: id, name: "دو نفر", mobile: "09121110004", year: "", email: "", was }))).toMatchObject({ ok: expect.any(String) });
    expect((await patientEdit({}, form({ patient: id, name: "دو نفره", mobile: "09121110003", year: "", email: "", was }))).error).toContain("کس دیگری");
    expect(await one(db, "select name, mobile from clinic.patients where id = $1", [id])).toEqual({ name: "دو نفر", mobile: "09121110004" });
    expect(() => stillSame("", 1)).not.toThrow(); expect(() => stillSame(markOf({ a: 1 }), { a: 1 })).not.toThrow();
  });
});

describe("many people behind one address", () => {
  it("counts a line of the new kind of address as one, and an old one as itself", () => {
    const a = (ip: string, h = "x-real-ip") => addressOf(new Headers({ [h]: ip }));
    expect([a("5.120.0.1"), a("::ffff:5.120.0.1"), a("5.120.0.1, 10.0.0.1", "x-forwarded-for")]).toEqual(["5.120.0.1", "5.120.0.1", "5.120.0.1"]);
    expect(a("2a01:5EC0:1000:2:aaaa::1")).toBe(a("2a01:5ec0:1000:0002:ffff:1:2:3")); expect(a("2a01:5ec0::1")).toBe("2a01:5ec0:0:0"); expect(a("2a01:5ec0:1000:3::1")).not.toBe(a("2a01:5ec0:1000:2::1")); expect(a("")).toBe("unknown");
    expect(visitorKey(new Headers({ "x-real-ip": "5.120.0.1" }))).not.toContain("5.120");
  });
  it("does not make honest people pay for each other, and still stops guessing", async () => {
    for (let i = 0; i < 30; i++) { expect(await allow(db, "door", 5, 15)).toBe(true); await giveBack(db, "door"); }
    for (let i = 0; i < 5; i++) expect(await allow(db, "door", 5, 15)).toBe(true);
    for (let i = 0; i < 40; i++) expect(await allow(db, "door", 5, 15)).toBe(false);
    expect((await one<{ n: number }>(db, "select count(*)::int as n from clinic.attempts where key = 'door'"))!.n).toBeLessThan(20);
  });
  it("lets the staff in after others behind the same address guessed wrong, on a browser that is known", async () => {
    const { login } = await import("@/app/clinic/door"), { sha } = await import("@/lib/staff"), go = (who: string, password: string) => login({}, form({ who, password })).then((s) => s, (e) => (e as Gone).to);
    for (let i = 0; i < 12; i++) await go(`stranger${i}@x.example`, "wrong wrong wrong");
    expect(await go("09120000001@x.example", SECRET)).toMatchObject({ error: expect.stringContaining("تلاش‌های زیادی") });
    await db.query("insert into clinic.devices (token_hash, staff_id, until) values ($1, $2, now() + interval '1 day')", [sha("known"), doctor.id]); jar.set("clinic-device", "known");
    for (let i = 0; i < 14; i++) expect(await go("09120000001@x.example", SECRET), `time ${i}`).toBe("/clinic");
    // A known browser is still only a few guesses.
    let stopped = 0; for (let i = 0; i < 14; i++) { const r = await go("09120000001@x.example", "not the password"); if (typeof r === "object" && r.error?.includes("زیادی")) stopped++; } expect(stopped).toBe(4);
  }, 60_000);
});

describe("entries made without internet", () => {
  const day = (() => { let d = today(); while (!offices.karaj.days.includes(weekdayOf(d))) d = addDays(d, 1); return d; })();
  it("believes the clinic's clock and not the phone's", () => {
    const now = new Date("2026-12-28T10:00:00Z"), at = now.getTime(), DAY = 864e5;
    expect(dayOf({ day: "2026-12-28", at }, 0, now)).toBe("2026-12-28");
    // The phone thinks it is 1970, or next year, and the payment was taken yesterday.
    for (const off of [at - 1000, -365 * DAY]) expect(dayOf({ day: "1970-01-01", at: at - DAY - off }, off, now)).toBe("2026-12-27");
    // A minute before midnight in Tehran is still that day.
    expect(dayOf({ day: "x", at: new Date("2026-12-27T20:29:00Z").getTime() }, 0, now)).toBe("2026-12-27"); expect(dayOf({ day: "x", at: new Date("2026-12-27T20:31:00Z").getTime() }, 0, now)).toBe("2026-12-28");
    for (const bad of [{ day: "1970-01-01" }, { day: "2030-01-01" }, { day: "'; drop" }, { day: "2026-12-01", at: NaN }, { day: "x", at: 9e15 }]) expect(["2026-12-28", "2026-12-01"]).toContain(dayOf(bad, 0, now));
  });
  it("goes on after an entry the clinic can never take, and waits with the rest when the database is away", async () => {
    const id = () => crypto.randomUUID(), v = id(), p = id(), ops: Op[] = [{ id: v, kind: "visit", office: "karaj", day, clock: "16:00", name: "آفلاین نمونه", mobile: "09121110009" }, { id: id(), kind: "move", visit: v, to: "arrived" }, { id: id(), kind: "nonsense" as never, visit: v, body: "x" }, { id: p, kind: "payment", visit: v, method: "cash", toman: 500_000, day: today() }];
    const got = await sync(shared.clinicDb!, desk, ops, Date.now()); expect(got.map((r) => r.ok)).toEqual([true, true, false, true]);
    expect(await sync(shared.clinicDb!, desk, ops, Date.now())).toEqual(got); expect(await many(db, "select 1 from clinic.payments where id = $1", [p])).toHaveLength(1);
    // The database itself says this one can never be.
    trip = (t) => (/insert into clinic\.payments/.test(t) ? Object.assign(new DbError("no", { code: "23514" })) : null);
    const bad = [{ id: id(), kind: "payment", visit: v, method: "cash", toman: 1, day: today() }, { id: id(), kind: "move", visit: v, to: "done" }] as Op[]; const r = await sync(shared.clinicDb!, desk, bad); expect(r.map((x) => x.ok)).toEqual([false, true]); expect(r[0]!.why).toMatch(PLAIN);
    trip = (t) => (/clinic\.visits/.test(t) ? new DbError("away") : null); expect(await sync(shared.clinicDb!, desk, [{ id: id(), kind: "move", visit: v, to: "arrived" }])).toEqual([]);
  });
});

describe("pictures", () => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3000, 7)]);
  it("sent twice are one, and a number that belongs to someone else is refused", async () => {
    const a = await addPatient(db, doctor, "karaj", { name: "عکس یک", mobile: "09121110020", birth_year: null }), b = await addPatient(db, doctor, "karaj", { name: "عکس دو", mobile: "09121110021", birth_year: null }), id = crypto.randomUUID();
    for (const p of [a, b]) await setConsent(db, doctor, p, "care", true);
    const shot = { id, visit: null, angle: "front", width: 900, height: 1200, bytes: jpeg };
    expect(await Promise.all([addPhoto(db, doctor, { ...shot, patient: a }), addPhoto(db, doctor, { ...shot, patient: a })])).toEqual([id, id]); expect(await photosOf(db, a)).toHaveLength(1); expect((await readPhoto(db, doctor, id)).bytes.equals(jpeg)).toBe(true);
    await expect(addPhoto(db, doctor, { ...shot, patient: b })).rejects.toThrow(); expect(await photosOf(db, b)).toHaveLength(0);
    for (const bytes of [Buffer.alloc(0), Buffer.from("half"), Buffer.concat([Buffer.from("\0\0\0\x18ftypheic"), Buffer.alloc(3000)])]) await expect(addPhoto(db, doctor, { ...shot, id: undefined, patient: a, bytes })).rejects.toThrow("خوانده نشد");
  });
  it("of a published pair are published once", async () => {
    const pair = { id: crypto.randomUUID(), patient: null, treatment: "filler", apart: "۳ ماه", caption: "", before: jpeg, after: jpeg, consent: true, nameless: true, untouched: true };
    expect(await publish(db, doctor, pair)).toBe(pair.id); expect(await publish(db, doctor, pair)).toBe(pair.id); expect(await many(db, "select width from clinic.gallery")).toEqual([{ width: SHAPE.width }]);
  });
});

describe("a backup", () => {
  it("comes in pieces, says when it is whole, and can be put back", async () => {
    let all = ""; const parts: number[] = []; for await (const x of exportText(shared.clinicDb!)) { all += x; parts.push(x.length); }
    expect(all.endsWith(WHOLE)).toBe(true); expect(parts.length).toBeGreaterThan(tables.length);
    const copy = JSON.parse(all) as Backup; expect(Object.keys(copy.tables)).toEqual([...tables]);
    const other = await embeddedDb(); await applyMigrations(other); await importAll(other, copy);
    for (const t of ["patients", "visits", "payments", "photos", "gallery"]) expect((await one<{ n: number }>(other, `select count(*)::int as n from clinic.${t}`))!.n, t).toBe((await one<{ n: number }>(db, `select count(*)::int as n from clinic.${t}`))!.n);
    await other.close();
  }, 60_000);
  it("that broke off is never taken for a whole one, and the reminder to make one stays", async () => {
    const { POST } = await import("@/app/clinic/backup/route"), ask = () => POST(new Request("http://x/clinic/backup", { method: "POST", headers: { "sec-fetch-site": "same-origin" } })), logs = async () => (await many(db, "select 1 from clinic.audit where action = 'backup'")).length;
    expect((await ask()).status).toBe(401); await enter(desk); expect((await ask()).status).toBe(403);
    await enter(doctor); trip = (t) => (/from clinic\.payments/.test(t) ? new DbError("cut") : null);
    await expect((await ask()).text()).rejects.toBeTruthy(); expect(await logs()).toBe(0); trip = null;
    expect((await (await ask()).text()).endsWith(WHOLE)).toBe(true); expect(await logs()).toBe(1);
    // Whoever leaves in the middle gives the line back.
    const half = (await ask()).body!.getReader(); await half.read(); await half.cancel(); expect((await db.query("select 1")).rows).toHaveLength(1);
  });
});

describe("a request for a visit", () => {
  const ask = async (o: Record<string, string>, h: Record<string, string> = {}) => { const { POST } = await import("@/app/api/visits/route"); const r = await POST(new Request("http://localhost/api/visits", { method: "POST", headers: { "content-type": "application/json", host: "localhost", "x-real-ip": "5.120.0.9", ...h }, body: JSON.stringify(o) })); return { status: r.status, ...((await r.json()) as { code?: string; why?: string; clock?: string }) }; };
  beforeAll(async () => { await db.query("update clinic.staff set offices = '{karaj,tehran}'"); await setOnline(db, doctor, true); await saveHours(db, doctor, (["karaj", "tehran"] as const).flatMap((office) => offices[office].days.map((weekday) => ({ office, weekday, opens: "13:00", closes: "13:20" }))), { minutes: 20, hoursBefore: 0 }); });
  const first = async () => { const { offers } = await import("@/lib/schedule"); return (await offers(db)).karaj.find((x) => x.day > today())!; };
  it("asked again after its answer was lost gets the same code, though its time was the last one of that day", async () => {
    const o = await first(), who = { office: "karaj", day: o.day, clock: o.times![0]!, name: "پاسخ گمشده", mobile: "09121110030" }, a = await ask(who), b = await ask({ ...who, mobile: "+98 912 111 00 30", name: "پاسخ  گمشده" });
    expect([a.status, b.status]).toEqual([201, 201]); expect(b.code).toBe(a.code); expect(await ask({ ...who, mobile: "09121110031" })).toMatchObject({ status: 422, why: "day" });
    expect(await many(db, "select 1 from clinic.visits where mobile = '09121110030'")).toHaveLength(1);
  });
  it("that is saved is never called unsaved because of what comes after it", async () => {
    const o = await first(); trip = (t) => (/clinic\.waitlist/.test(t) ? new DbError("away") : null);
    expect(await ask({ office: "karaj", day: o.day, clock: o.times![0]!, name: "زودتر می‌خواهد", mobile: "09121110032", email: "z@example.com", sooner: "1" })).toMatchObject({ status: 201 });
    trip = null; await Promise.all(later.map((f) => f()));
  });
  it("without a database is sent to the phone, with nothing leaked, and strange callers get a plain no", async () => {
    trip = () => new DbError("away"); expect(await ask({})).toEqual({ status: 503, why: "closed" }); trip = null;
    expect((await ask({}, { origin: "http://[not an address" })).status).toBe(403); expect((await ask({ website: "x" })).status).toBe(201); expect(await ask({ office: "karaj", day: "2026-99-99", mobile: "09121110030" })).toMatchObject({ status: 422 });
  });
});

describe("names and numbers", () => {
  it("are one spelling, whichever keyboard or message they came from", () => {
    for (const x of ["علي كريمي", " علی   کریمی ", "\u202bعلی کریمی\u202c", "علـــی کریمی", "ﻋﻠﯽ ﮐﺮﯾﻤﯽ", "على كريمى", "علی \u200cکریمی\u200c"]) expect(tidyName(x), JSON.stringify(x)).toBe("علی کریمی");
    expect(tidyName("سیده‌زهرا\u200c\u200c موسوی")).toBe("سیده‌زهرا موسوی"); expect(validName(tidyName("ن".repeat(81)))).toBe(false); expect(validName(tidyName("ن".repeat(80)))).toBe(true);
    for (const x of ["\u202a+98 912 123 4567\u202c", "+98 (0)912 123 4567", "٠٩١٢١٢٣٤٥٦٧", "۰۹۱۲.۱۲۳.۴۵۶۷", "0912–123–4567", "0098 9121234567", "\u20660912 1234567\u2069"]) expect(normalMobile(x), JSON.stringify(x)).toBe("09121234567");
    for (const x of ["9800912123456", "+1 912 123 4567", "0912123456", "09121234567 09121234568"]) expect(normalMobile(x)).toBeNull();
    expect(readEmail(" \u200eSara۱۲@Example.com ")).toBe("sara12@example.com");
  });
  it("are found with or without the joiner, a space, or the other kind of letter", async () => {
    const id = await addPatient(db, doctor, "karaj", { name: "علی‌رضا یوسفی", mobile: "09121110040", birth_year: null });
    for (const w of ["علی‌رضا", "علی رضا", "علیرضا", "عليرضا يوسفي", "رضا یو", "۱۰۰۴۰"]) expect((await findPatients(db, doctor, w)).map((x) => x.id), w).toContain(id);
    expect(await findPatients(db, doctor, "%")).toBeTruthy();
  });
});

// The assistant's own files say `e.message` in six places. They belong to whoever works on them and were reported; this list may only get shorter.
const REPORTED = ["src/app/clinic/ask/route.ts", "src/lib/assistant.ts", "src/lib/turns.ts"];
it("lets no log line in the code carry the words of an error", () => {
  const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "src"], { encoding: "utf8" }).split("\n").filter((f) => /\.tsx?$/.test(f)), bad: string[] = [];
  for (const f of files) for (const [i, l] of readFileSync(f, "utf8").split("\n").entries()) if (/console\.\w+\(.*(?:\.message|\.stack|\bwhy\b.*slice|JSON\.stringify)/.test(l) && !f.endsWith("migrate.ts") && !REPORTED.includes(f)) bad.push(`${f}:${i + 1}`);
  expect(bad).toEqual([]);
});
