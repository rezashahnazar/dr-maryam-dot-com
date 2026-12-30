/** The office computer and the internet copy both take money while they cannot hear each other. When they meet again, nothing is lost and nothing counts twice. */
import { beforeAll, describe, expect, it } from "vitest";
import { closeTills, dayTills, differences, tillOf, transfer } from "@/lib/accounts";
import { events, owedBy, saveFinance, finance } from "@/lib/books";
import { addDays, addPersianMonths, latinDigits, persianMonth, today } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { apply, changes, conflicts, cursor, type Page, type Row } from "@/lib/hub";
import { agree, agreementOf } from "@/lib/instalments";
import { applyMigrations } from "@/lib/migrate";
import { addLine, closeOf, takings, take, voidLine } from "@/lib/money";
import { shutMonth } from "@/lib/monthpack";
import { addPaper, readPaper } from "@/lib/papers";
import { addPatient } from "@/lib/patients";
import { keepSealed, missingPhotos, sealedPhoto } from "@/lib/photos";
import { receiptsFor } from "@/lib/receipts";
import type { Staff } from "@/lib/staff";

const M = 1_000_000;
describe("two copies of the books", () => {
  let cloud: Db, hub: Db, doctor: Staff, desk: Staff, seen = { cloud: "0", hub: "0" };
  const onHub = async <T,>(work: () => Promise<T>) => { process.env.CLINIC_HUB = "1"; try { return await work(); } finally { delete process.env.CLINIC_HUB; } };
  const all = async (db: Db, after: string, notFrom: string) => { const rows: Row[] = []; for (let next: Page["next"] = { i: 0, k: "" }; next; ) { const p: Page = await changes(db, after, notFrom, true, next); rows.push(...p.rows); next = p.next; } return rows; };
  /** One round, as the office computer makes it: it tells what is new here, then reads what is new there. */
  const meet = async () => {
    const [h, c] = [await cursor(hub), await cursor(cloud)], up = await apply(cloud, JSON.parse(JSON.stringify(await all(hub, seen.hub, "cloud"))), { from: "hub", unseen: seen.cloud, veiled: false, skew: 0 }), down = await apply(hub, JSON.parse(JSON.stringify(await all(cloud, seen.cloud, "hub"))), { from: "cloud", unseen: h, veiled: false, skew: 0 }); seen = { hub: h, cloud: c }; expect([up.later, down.later]).toEqual([[], []]); return { up, down };
  };
  const same = async (sql: string) => { const [a, b] = [await many(cloud, sql), await many(hub, sql)]; expect(b).toEqual(a); return a; };
  beforeAll(async () => {
    process.env.CLINICAL_RECORDS = "on"; [cloud, hub] = [await embeddedDb(), await embeddedDb()]; for (const d of [cloud, hub]) await applyMigrations(d);
    const add = async (name: string, mobile: string, role: Staff["role"]): Promise<Staff> => ({ id: (await one<{ id: string }>(cloud, "insert into clinic.staff (name, mobile, role, offices, password) values ($1, $2, $3, '{karaj,tehran}', 'x') returning id", [name, mobile, role]))!.id, name, role, offices: ["karaj", "tehran"] });
    doctor = await add("دکتر آزمایشی", "09120000001", "doctor"); desk = await add("نگار نمونه", "09120000002", "assistant"); await hub.query("insert into clinic.settings (key, value) values ('hub', '{\"office\":\"karaj\"}')"); await meet();
  }, 60_000);

  it("keep one set of accounts and one history of receipts", async () => {
    const p = await addPatient(cloud, doctor, "karaj", { name: "سارا رستگار", mobile: "09121110001", birth_year: null }), at = { patient: p, visit: null, office: "karaj" }; await addLine(cloud, doctor, at, { label: "کار", toman: 20 * M }); await meet();
    for (const k of [1, 2]) await take(cloud, doctor, at, [{ method: "card", toman: k * M }]); await onHub(async () => { for (const k of [3, 4]) await take(hub, desk, at, [{ method: "pos", toman: k * M }, { method: "cash", toman: 100_000 }]); }); await meet();
    expect((await receiptsFor(cloud, p, ["karaj"])).map((r) => latinDigits(r.no).split("/")[1]).sort()).toEqual(["1", "2", "ک1", "ک2"]); expect(await owedBy(cloud, p)).toBe(20 * M - 10_200_000); expect(await owedBy(hub, p)).toBe(await owedBy(cloud, p)); await same("select office, year, series, n, toman from clinic.receipts order by series, n"); await same("select id, name from clinic.accounts order by id"); expect(await conflicts(cloud)).toEqual([]); expect(await conflicts(hub)).toEqual([]);
  });
  it("keep both counts of a day that was closed twice; the later one stands and the books say what changed", async () => {
    const day = addDays(today(), -1), p = await addPatient(cloud, doctor, "karaj", { name: "مینا صدر", mobile: "09121110002", birth_year: null }), at = { patient: p, visit: null, office: "karaj" }; await meet(); await take(cloud, doctor, at, [{ method: "pos", toman: 2 * M }], { day }); await onHub(() => take(hub, desk, at, [{ method: "pos", toman: 5 * M }], { day }));
    await closeTills(cloud, doctor, "karaj", day, (ts) => ts.map((t) => ({ account: t.id, counted: t.expected })), "از خانه"); await new Promise((r) => setTimeout(r, 30)); await onHub(() => closeTills(hub, desk, "karaj", day, (ts) => ts.map((t) => ({ account: t.id, counted: t.kind === "pos" ? 7 * M : t.expected })), "شمارش مطب")); expect((await closeOf(hub, "karaj", day))!.expected.pos).toBe(5 * M); await meet();
    for (const d of [cloud, hub]) { expect(await closeOf(d, "karaj", day)).toMatchObject({ note: "شمارش مطب", counted: { pos: 7 * M } }); expect((await takings(d, "karaj", day)).pos).toBe(7 * M); expect(await differences(d, ["karaj"], day, day), "the payment the office had not heard of explains it").toMatchObject([{ settled: true }]); expect(await many(d, "select 1 from clinic.counts where day = $1", [day])).toHaveLength(2); }
    expect((await conflicts(cloud)).map((c) => c.tbl)).toEqual(["closes"]); await cloud.query("delete from clinic.conflicts"); await hub.query("delete from clinic.conflicts");
  });
  it("agree on drawers, agreements, crossed-out payments, limits and what the doctor was told", async () => {
    const p = await addPatient(cloud, doctor, "karaj", { name: "الهام کیانی", mobile: "09121110003", birth_year: null }), at = { patient: p, visit: null, office: "karaj" }; await addLine(cloud, doctor, at, { label: "کار", toman: 9 * M }); await meet();
    const paid = await onHub(() => take(hub, desk, at, [{ method: "cash", toman: 3 * M }])); await onHub(() => agree(hub, desk, { patient: p, visit: null, office: "karaj", parts: [{ due: addDays(today(), 20), toman: 6 * M }] })); await onHub(() => transfer(hub, desk, { from: tillOf("karaj", "cash"), to: tillOf("karaj", "card"), toman: 1 * M })); await saveFinance(cloud, doctor, { petty: 77 }); await meet();
    await voidLine(cloud, doctor, "payments", paid.payments[0]!, "اشتباه"); await meet(); expect((await agreementOf(hub, p))!.left).toBe((await agreementOf(cloud, p))!.left); expect((await finance(hub)).petty).toBe(77); const cash = async (d: Db) => (await dayTills(d, "karaj", today())).find((t) => t.kind === "cash")!.expected; expect(await cash(hub)).toBe(await cash(cloud)); expect((await events(hub, ["karaj"])).map((e) => e.kind).sort()).toEqual((await events(cloud, ["karaj"])).map((e) => e.kind).sort()); expect(await conflicts(cloud)).toEqual([]);
  });
  it("let a payment that was already taken into a month closed meanwhile, and refuse a new one", async () => {
    const first = addPersianMonths(persianMonth(today())[0], -1), day = addDays(first, 3), p = await addPatient(cloud, doctor, "karaj", { name: "پریسا نمونه", mobile: "09121110004", birth_year: null }), at = { patient: p, visit: null, office: "karaj" }; await meet(); await onHub(() => take(hub, doctor, at, [{ method: "pos", toman: 4 * M }], { day })); await shutMonth(cloud, doctor, first); await meet();
    for (const d of [cloud, hub]) { expect((await takings(d, "karaj", day)).pos).toBe(4 * M); await expect(take(d, doctor, at, [{ method: "pos", toman: 1 * M }], { day })).rejects.toThrow("بسته"); } expect(await conflicts(cloud)).toEqual([]);
  });
  it("send the photo of a bill over still sealed", async () => {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(3000, 9)]), id = await addPaper(hub, desk, { width: 9, height: 9, bytes: jpeg }); await meet(); await expect(readPaper(cloud, doctor, id)).rejects.toThrow("نرسیده"); expect(await missingPhotos(cloud, false)).toEqual([id]); const sealed = (await sealedPhoto(hub, id, false))!; expect(sealed.includes(jpeg.subarray(3, 100))).toBe(false); expect(await keepSealed(cloud, id, sealed, false)).toBe(true); expect((await readPaper(cloud, doctor, id)).equals(jpeg)).toBe(true);
  });
});
