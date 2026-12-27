/** The guides: each points at something real, reaches the right people, and remembers only what it knows. */
import { execFileSync } from "node:child_process";
import { beforeAll, describe, expect, it } from "vitest";
import { guides } from "@/content/guides";
import { offices } from "@/content/practice";
import { may, screens, settings } from "@/content/sections";
import { one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { firstSteps, guidesFor, noteShown, shownTo } from "@/lib/guides";
import { applyMigrations } from "@/lib/migrate";
import { addPatient } from "@/lib/patients";
import { saveHours, setOnline } from "@/lib/schedule";
import type { Staff } from "@/lib/staff";
import { nextOpen } from "@/lib/days";
import { createRequest } from "@/lib/visits";

describe("guides", () => {
  let db: Db, doctor: Staff, desk: Staff, admin: Staff;
  beforeAll(async () => {
    process.env.CLINICAL_RECORDS = "on";
    db = await embeddedDb(); await applyMigrations(db);
    const add = async (name: string, mobile: string, role: Staff["role"], where: Staff["offices"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ($1, $2, $3, $4, 'x') returning id", [name, mobile, role, where]))!.id, name, role, offices: where });
    doctor = await add("دکتر آزمایشی", "09120000001", "doctor", ["karaj", "tehran"]); admin = await add("مدیر آزمایشی", "09120000004", "admin", ["karaj", "tehran"]); desk = await add("دستیار کرج", "09120000002", "assistant", ["karaj"]);
  }, 60_000);

  it("explains every screen, every setting and every marked part, to everyone who can see it", () => {
    const code = execFileSync("grep", ["-rhoE", 'guide="[^"]+"', "src/app/clinic"], { encoding: "utf8" }), marked = new Set([...code.matchAll(/guide="([^"]+)"/g)].map((m) => m[1]!));
    const told = guides.flatMap((g) => g.steps.map((x) => ({ g, ...x })));
    for (const role of ["doctor", "assistant", "admin"] as const) {
      const mine = told.filter((x) => !x.g.roles || x.g.roles.includes(role));
      const missing = [...screens.filter((x) => may(x, role)).filter((x) => !mine.some((m) => m.path.split("?")[0] === x.href)).map((x) => x.href), ...settings.flatMap((g) => g.items).filter((x) => may(x, role) && !mine.some((m) => m.path.endsWith(`view=${x.id}`))).map((x) => `setting ${x.id}`)];
      expect(missing, `${role} has no guide for`).toEqual([]);
    }
    expect([...marked].filter((m) => !told.some((x) => x.at === m || x.at === m.replace(/-top$/, "-new"))), "marked but never explained").toEqual([]);
  });

  it("points only at parts that exist on a screen, and at places that open", () => {
    const code = execFileSync("grep", ["-rhoE", 'guide="[^"]+"', "src/app/clinic"], { encoding: "utf8" }), parts = new Set([...code.matchAll(/guide="([^"]+)"/g)].flatMap((m) => [m[1]!, m[1]!.replace(/-top$/, "-new")]));
    const views = new Set(settings.flatMap((g) => g.items.map((x) => x.id)));
    for (const g of guides) for (const s of g.steps) {
      if (s.at) expect(parts, `${g.id}: ${s.at}`).toContain(s.at);
      const view = /settings\?view=(\w+)/.exec(s.path)?.[1];
      if (view) expect(views, `${g.id}: ${view}`).toContain(view);
    }
    expect(new Set(guides.map((g) => g.id)).size).toBe(guides.length);
  });
  it("shows each person what is theirs", async () => {
    const ids = async (s: Staff) => (await guidesFor(db, s)).map((g) => g.id);
    expect(await ids(desk)).toEqual(expect.arrayContaining(["today", "pay", "account"]));
    for (const x of ["record", "team", "online", "prices", "ai"]) expect(await ids(desk)).not.toContain(x);
    expect(await ids(admin)).toEqual(expect.arrayContaining(["team", "online"]));
    expect(await ids(admin)).not.toContain("record");
    expect(await ids(doctor)).toContain("record");
    delete process.env.CLINICAL_RECORDS;
    expect(await ids(doctor)).not.toContain("record");
    process.env.CLINICAL_RECORDS = "on";
  });
  it("opens a real record when there is one", async () => {
    const path = async () => (await guidesFor(db, doctor)).find((g) => g.id === "record")!.steps[0]!.path;
    expect(await path()).toBe("/clinic/patients");
    const p = await addPatient(db, doctor, "karaj", { name: "مینا صدر", mobile: "09120000051", birth_year: null });
    const v = await createRequest(db, { office: "karaj", day: nextOpen("karaj"), name: "مینا صدر", mobile: "09120000051" }, "phone", new Date(), { patient: p, staff: doctor.id });
    expect(v.ok).toBe(true);
    expect(await path()).toBe(`/clinic/patients/${p}`);
  });
  it("ticks a first step when it is really done", async () => {
    const done = async (s: Staff) => (await firstSteps(db, s)).filter((x) => x.done).map((x) => x.id);
    expect((await firstSteps(db, desk)).map((x) => x.id)).not.toContain("team");
    expect(await done(admin)).toEqual(["team"]);
    await saveHours(db, doctor, (["karaj", "tehran"] as const).flatMap((office) => offices[office].days.map((weekday) => ({ office, weekday, opens: "13:00", closes: "20:00" }))), { minutes: 20, hoursBefore: 3 });
    await setOnline(db, admin, true);
    expect(await done(admin)).toEqual(["hours", "team", "online"]);
    for (const s of [doctor, desk, admin]) for (const x of await firstSteps(db, s)) expect((await guidesFor(db, s)).map((g) => g.id), `${s.role}: ${x.id}`).toContain(x.guide);
  });
  it("remembers what was seen, and nothing it does not know", async () => {
    await noteShown(db, desk, { welcomed: true });
    await noteShown(db, desk, { done: "today" });
    await noteShown(db, desk, { done: "nonsense", hidden: true });
    await noteShown(db, desk, { done: "pay" });
    const s = await shownTo(db, desk);
    expect([Object.keys(s).sort(), Object.keys(s.done!).sort(), s.hidden]).toEqual([["done", "hidden", "welcomed"], ["pay", "today"], true]);
    expect(await shownTo(db, doctor)).toEqual({});
  });
});
