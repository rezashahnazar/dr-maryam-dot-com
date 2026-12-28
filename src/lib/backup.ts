/** A full copy of the database as JSON. The browser encrypts it before it becomes a file. */
import type { Q } from "./db";

/** Parents before children, so the copy can be put back in this order. */
export const tables = ["staff", "accounts", "imports", "papers", "audit", "links", "link_days", "patients", "visits", "visit_events", "notes", "consents", "photo_keys", "photos", "products", "batches", "treatments", "stock_moves", "rules", "returns", "prices", "receipts", "agreements", "charges", "payments", "members", "credits", "credit_uses", "card_batches", "cards", "obligations", "expenses", "transfers", "closes", "counts", "bank_lines", "matches", "money_asks", "money_events", "shares", "month_closes", "messages", "passes", "checkins", "intakes", "loose_ends", "plans", "followups", "pieces", "hours", "closures", "gallery", "settings", "decisions", "campaigns", "campaign_people", "outbox", "guide", "hubs", "conflicts", "drafts", "offline_ops", "exams", "waitlist", "freed", "passkeys", "agent_clients", "agents", "agent_asks"] as const;
export type Backup = { made: string; format: 1; tables: Record<string, unknown[]> };

export async function exportAll(q: Q): Promise<Backup> {
  const out: Backup = { made: new Date().toISOString(), format: 1, tables: {} };
  for (const t of tables) out.tables[t] = (await q.query<{ r: unknown }>(`select to_jsonb(x) as r from clinic.${t} x`)).rows.map((x) => x.r);
  return out;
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
