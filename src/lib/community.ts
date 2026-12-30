/** Which parts of what people can do together are open. The doctor or the admin decides; everything but sharing starts closed. */
import { cache } from "react";
import { randomBytes } from "node:crypto";
import { partIds, type Part } from "@/content/community";
import { hasDb, one, pool, type Db, type Q } from "./db";
import { Refused } from "./refused";
import { orElse } from "./soon";
import { log, type Staff } from "./staff";

export type Open = Record<Part, boolean>;
const closed = (): Open => Object.fromEntries(partIds.map((p) => [p, p === "share"])) as Open;
export async function openParts(q: Q): Promise<Open> {
  const v = (await one<{ value: Partial<Open> }>(q, "select value from clinic.settings where key = 'community'"))?.value ?? {}, out = closed();
  for (const p of partIds) if (typeof v[p] === "boolean") out[p] = v[p];
  return out;
}
export const isOpen = async (q: Q, p: Part) => (await openParts(q))[p];
/** Before anything a visitor asks for is done. */
export async function mustBeOpen(q: Q, p: Part, said = "این بخش هنوز باز نشده است.") { if (!(await isOpen(q, p))) throw new Refused(said); }
/** The same for the pages of the site, read once for each page built. A database that is away closes everything that needs one. */
export const siteParts = cache(async (): Promise<Open> => (hasDb() ? orElse("Could not read which parts are open", openParts(pool()), closed()) : closed()));
export async function saveParts(db: Db, s: Staff, on: readonly string[]) {
  if (s.role === "assistant") throw new Refused("این کار با پزشک و مدیر است.");
  const next = Object.fromEntries(partIds.map((p) => [p, on.includes(p)])) as Open;
  await db.query("insert into clinic.settings (key, value) values ('community', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify(next)]);
  await log(db, s.id, "community.save", { detail: { on: partIds.filter((p) => next[p]) } });
}

const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
/** The secret part of an address that is sent from hand to hand. Letters nobody mistakes for one another. */
export const newKey = (n = 20) => Array.from(randomBytes(n), (b) => LETTERS[b % LETTERS.length]).join("");
export const isKey = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9]{16,32}$/.test(v);
