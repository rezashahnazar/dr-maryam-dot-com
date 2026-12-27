/** Prices kept in the clinic app. Until the first one is saved there, the PRICE_LIST variable is used. */
import { priceGroups } from "@/content/price-list";
import { officeIds, type OfficeId } from "@/content/practice";
import { today } from "./days";
import { hasDb, many, one, pool, transaction, type Db, type Q } from "./db";
import { readPrices, type Prices } from "./prices";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

const items = priceGroups.flatMap((g) => g.items);
export const itemName = (id: string) => items.find((i) => i.id === id)?.name ?? id;
export const isItem = (id: string) => items.some((i) => i.id === id);

/** The prices in force on a day, or null when none were ever saved in the app. */
export async function savedPrices(q: Q, day = today()): Promise<Prices | null> {
  const rows = await many<{ item: string; office: OfficeId; toman: number | null; since: string }>(q, "select distinct on (item, office) item, office, toman, since from clinic.prices where since <= $1 order by item, office, since desc", [day]);
  if (!rows.length) return null;
  const figures: Record<string, [number | null, number | null]> = {};
  for (const r of rows) (figures[r.item] ??= [null, null])[officeIds.indexOf(r.office)] = r.toman === null ? null : r.toman / 1000;
  for (const [k, v] of Object.entries(figures)) if (v.every((n) => n === null)) delete figures[k];
  // Saving the list again without a change still confirms it, so the date shown is the day of the last save.
  const last = await one<{ at: Date | null }>(q, "select max(at) as at from clinic.audit where action = 'prices.save'");
  const asOf = [...rows.map((r) => r.since), ...(last?.at ? [today(last.at)] : [])].sort().at(-1)!;
  return { asOf, figures };
}

let known: { prices: Prices | null; until: number } | undefined;
export async function currentPrices(): Promise<Prices | null> {
  if (known && known.until > Date.now()) return known.prices;
  const saved = hasDb() ? await savedPrices(pool()).catch((e: Error) => (console.error("Could not read the prices", e.message), null)) : null;
  known = { prices: saved ?? readPrices(), until: Date.now() + 30_000 };
  return known.prices;
}
export const forgetPrices = () => { known = undefined; };

/** What one item costs at one office today, in tomans. */
export async function priceOf(q: Q, item: string, office: OfficeId) {
  const p = (await savedPrices(q)) ?? readPrices();
  const n = p?.figures[item]?.[officeIds.indexOf(office)];
  return n ? n * 1000 : null;
}

/** Saves a whole list as of today. Rows that did not change keep their date in the history. */
export async function savePrices(db: Db, by: Staff, next: Record<string, readonly [number | null, number | null]>, day = today()) {
  if (by.role === "assistant") throw new Refused("قیمت‌ها را پزشک تغییر می‌دهد.");
  let changed = 0;
  await transaction(db, async (c) => {
    const saved = await savedPrices(c, day), before = saved ?? readPrices();
    for (const { id } of items) for (const [i, office] of officeIds.entries()) {
      const now = next[id]?.[i] ?? null, old = before?.figures[id]?.[i] ?? null;
      if (now !== null && !(Number.isInteger(now) && now > 0 && now < 10_000_000)) throw new Refused(`قیمت «${itemName(id)}» درست نیست.`);
      if (now === old && saved) continue;
      if (now !== old) changed++;
      if (now === null && old === null) continue;
      await c.query("insert into clinic.prices (item, office, toman, since, staff_id) values ($1, $2, $3, $4, $5) on conflict (item, office, since) do update set toman = excluded.toman, staff_id = excluded.staff_id, at = now()", [id, office, now === null ? null : now * 1000, day, by.id]);
    }
    await log(c, by.id, "prices.save", { detail: { changed } });
  });
  forgetPrices();
  return changed;
}
