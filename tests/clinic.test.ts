/**
 * Booking and the desk against a real Postgres. Give the address of an empty test database:
 *   TEST_DATABASE_URL=postgres://… pnpm test
 * The database's `clinic` schema is dropped at the start. Without the variable these tests are skipped.
 */
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scopeFor, sessionScope, signIn, signOut } from "@/lib/desk";
import { migrate } from "@/lib/migrate";
import { allow, counts, createRequest, listRequests, move, OPEN_LIMIT } from "@/lib/visits";

const url = process.env.TEST_DATABASE_URL;
const now = new Date("2026-12-26T08:00:00Z");
const person = (mobile: string, day = "2026-12-27", office: "karaj" | "tehran" = "karaj") => ({ office, day, name: "آزمایش آزمایشی", mobile });

describe.skipIf(!url)("clinic", () => {
  let p: pg.Pool;
  // Made-up values that exist only for these tests.
  const both = "test-only-both-offices", karaj = "test-only-karaj-desk";

  beforeAll(async () => {
    p = new pg.Pool({ connectionString: url });
    await p.query("drop schema if exists clinic cascade");
    expect(await migrate(url!)).toEqual(["0001_visits.sql"]);
    process.env.DESK_PASSWORD = both;
    process.env.DESK_PASSWORD_KARAJ = karaj;
    process.env.DESK_PASSWORD_TEHRAN = "short";
  });
  afterAll(() => p.end());

  it("applies each migration once", async () => {
    expect(await migrate(url!)).toEqual([]);
  });

  it("saves a request, gives the same code for a repeat, and limits open requests", async () => {
    const first = await createRequest(p, person("09120000001"), "web", now);
    expect(first).toMatchObject({ ok: true, repeat: false });
    expect(await createRequest(p, person("09120000001"), "web", now)).toMatchObject({ ok: true, repeat: true, code: (first as { code: string }).code });
    for (const day of ["2026-12-29", "2027-01-02"].slice(0, OPEN_LIMIT - 1)) expect((await createRequest(p, person("09120000001", day), "web", now)).ok).toBe(true);
    expect(await createRequest(p, person("09120000001", "2027-01-03"), "web", now)).toEqual({ ok: false, why: "too_many" });
    expect((await createRequest(p, person("09120000001", "2027-01-03"), "phone", now)).ok).toBe(true);
  });

  it("saves one row when the button is pressed twice at once", async () => {
    const [a, b] = await Promise.all([createRequest(p, person("09120000002"), "web", now), createRequest(p, person("09120000002"), "web", now)]);
    expect((a as { code: string }).code).toBe((b as { code: string }).code);
    const { rows } = await p.query("select count(*)::int as n from clinic.requests where mobile = '09120000002'");
    expect(rows[0].n).toBe(1);
  });

  it("moves a request only along allowed steps, only for the desk's offices, and records each step", async () => {
    const made = await createRequest(p, person("09120000003", "2026-12-28", "tehran"), "web", now);
    const id = (made as { id: string }).id;
    expect(await move(p, ["karaj"], "karaj", id, "confirmed", "16:30")).toBe(false);
    expect(await move(p, ["tehran"], "all", id, "confirmed", null)).toBe(false);
    expect(await move(p, ["tehran"], "all", id, "confirmed", "25:00")).toBe(false);
    expect(await move(p, ["tehran"], "all", id, "visited")).toBe(false);
    expect(await move(p, ["tehran"], "all", id, "confirmed", "16:30")).toBe(true);
    expect((await listRequests(p, ["tehran"], "coming", now)).map((v) => [v.id, v.clock, v.status])).toContainEqual([id, "16:30", "confirmed"]);
    expect(await move(p, ["tehran"], "all", id, "visited")).toBe(true);
    const { rows } = await p.query("select status from clinic.events where request_id = $1 order by id", [id]);
    expect(rows.map((r) => r.status)).toEqual(["confirmed", "visited"]);
  });

  it("refuses to reopen a cancelled request when the same one is open again", async () => {
    const old = (await createRequest(p, person("09120000004"), "web", now)) as { id: string };
    expect(await move(p, ["karaj"], "karaj", old.id, "cancelled")).toBe(true);
    expect((await createRequest(p, person("09120000004"), "web", now)).ok).toBe(true);
    expect(await move(p, ["karaj"], "karaj", old.id, "new")).toBe(false);
  });

  it("counts what is waiting per office", async () => {
    const all = await counts(p, ["karaj", "tehran"], now), k = await counts(p, ["karaj"], now);
    expect(all.waiting).toBeGreaterThanOrEqual(k.waiting);
    expect(k.waiting).toBeGreaterThan(0);
  });

  it("slows down repeated tries", async () => {
    for (let i = 0; i < 3; i++) expect(await allow(p, "k", 3, 10)).toBe(true);
    expect(await allow(p, "k", 3, 10)).toBe(false);
  });

  it("signs a desk in, and ends the session when its password changes", async () => {
    expect(scopeFor("short")).toBeNull();
    expect(scopeFor("wrong-password-here")).toBeNull();
    expect(scopeFor(karaj)).toBe("karaj");
    const token = (await signIn(p, both))!;
    expect(await sessionScope(p, token)).toBe("all");
    process.env.DESK_PASSWORD = `${both}-changed`;
    expect(await sessionScope(p, token)).toBeNull();
    process.env.DESK_PASSWORD = both;
    await signOut(p, token);
    expect(await sessionScope(p, token)).toBeNull();
  });
});
