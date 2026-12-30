/** A full copy of the database as JSON. The browser encrypts it before it becomes a file. */
import { WHOLE } from "@/client/vault";
import type { Db, Q } from "./db";
import { quietOld } from "./notify";

/** Parents before children, so the copy can be put back in this order. */
export const tables = ["staff", "accounts", "imports", "papers", "audit", "links", "link_days", "patients", "visits", "visit_events", "notes", "consents", "photo_keys", "photos", "products", "batches", "treatments", "stock_moves", "rules", "returns", "prices", "receipts", "agreements", "charges", "payments", "members", "credits", "credit_uses", "card_batches", "cards", "obligations", "expenses", "transfers", "closes", "counts", "bank_lines", "matches", "money_asks", "money_events", "shares", "month_closes", "messages", "passes", "checkins", "intakes", "loose_ends", "plans", "followups", "pieces", "hours", "closures", "gallery", "settings", "decisions", "segments", "campaigns", "campaign_people", "agenda", "site_days", "pushes", "notice_prefs", "notices", "notice_sends", "outbox", "guide", "hubs", "conflicts", "drafts", "offline_ops", "exams", "waitlist", "freed", "questions", "askers", "followers", "topic_letters", "pairs", "gifts", "families", "posts", "passkeys", "agent_clients", "agents", "agent_asks"] as const;
export type Backup = { made: string; format: 1; tables: Record<string, unknown[]> };

/** The mark by which open screens see that a notice is new belongs to this database. Another one makes its own. */
const row = (t: string) => `to_jsonb(x)${t === "notices" ? " - 'touched'" : ""}`;

export async function exportAll(q: Q): Promise<Backup> {
  const out: Backup = { made: new Date().toISOString(), format: 1, tables: {} };
  for (const t of tables) out.tables[t] = (await q.query<{ r: unknown }>(`select ${row(t)} as r from clinic.${t} x`)).rows.map((x) => x.r);
  return out;
}
/**
 * The same copy, piece by piece: however large the practice grows, no single answer grows with it. All of it is read as it
 * stood at one moment, so nothing in it points to something that was added a second later.
 */
export async function* exportText(db: Db): AsyncGenerator<string> {
  const c = await db.connect();
  let open = true;
  try {
    await c.query("begin isolation level repeatable read read only");
    yield `{"made":${JSON.stringify(new Date().toISOString())},"format":1,"tables":{`;
    for (const [i, t] of tables.entries()) {
      yield `${i ? "," : ""}"${t}":[`;
      await c.query(`declare part no scroll cursor for select (${row(t)})::text as r from clinic.${t} x`);
      // Pictures are large. Everything else is small.
      for (let first = true; ; first = false) {
        const { rows } = await c.query<{ r: string }>(`fetch ${t === "gallery" || t === "photos" ? 3 : 400} from part`);
        if (!rows.length) break;
        yield (first ? "" : ",") + rows.map((x) => x.r).join(",");
      }
      await c.query("close part");
      yield "]";
    }
    await c.query("commit"); open = false;
    yield WHOLE;
  } finally {
    if (open) await c.query("rollback").catch(() => {});
    c.release();
  }
}
/** Puts a copy into an empty database. A column added after the copy was made is not named, so it takes its own default. */
export async function importAll(q: Q, b: Backup) {
  if (b.format !== 1) throw new Error("This copy was made by another version.");
  if ((await q.query("select 1 from clinic.staff limit 1")).rows.length) throw new Error("The database is not empty.");
  // The first accounts are written by the migration itself. The copy brings them back as they were left.
  if (b.tables.accounts?.length) await q.query("delete from clinic.accounts");
  const counts: Record<string, number> = {};
  for (const t of tables) {
    const rows = b.tables[t] ?? [];
    const cols = Object.keys((rows[0] as object | undefined) ?? {}).map((c) => `"${c.replace(/"/g, '""')}"`).join(", ");
    for (let i = 0; i < rows.length; i += 200) await q.query(`insert into clinic.${t} (${cols}) select ${cols} from jsonb_populate_recordset(null::clinic.${t}, $1::jsonb)`, [JSON.stringify(rows.slice(i, i + 200))]);
    counts[t] = rows.length;
  }
  // This is a new database, whatever the copy says. An office computer compares everything with it again.
  await q.query("delete from clinic.settings where key in ('epoch', 'hub')");
  return counts;
}
/** Puts a copy to work after something was lost. Letters and notices that waited in it went long ago, from the database that is gone, so none of them goes out again. */
export async function restore(q: Q, b: Backup) {
  const counts = await importAll(q, b);
  await quietOld(q);
  return counts;
}
