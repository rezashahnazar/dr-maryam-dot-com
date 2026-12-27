/** A full copy of the database as JSON. The browser encrypts it before it becomes a file. */
import type { Q } from "./db";

/** Parents before children, so the copy can be put back in this order. */
export const tables = ["staff", "audit", "links", "link_days", "patients", "visits", "visit_events", "notes", "consents", "photo_keys", "photos", "products", "batches", "treatments", "stock_moves", "rules", "returns", "prices", "charges", "payments", "obligations", "expenses", "closes", "messages", "passes", "checkins", "drafts", "offline_ops"] as const;
export type Backup = { made: string; format: 1; tables: Record<string, unknown[]> };

export async function exportAll(q: Q): Promise<Backup> {
  const out: Backup = { made: new Date().toISOString(), format: 1, tables: {} };
  for (const t of tables) out.tables[t] = (await q.query<{ r: unknown }>(`select to_jsonb(x) as r from clinic.${t} x`)).rows.map((x) => x.r);
  return out;
}
/** Puts a copy into an empty database. */
export async function importAll(q: Q, b: Backup) {
  if (b.format !== 1) throw new Error("This copy was made by another version.");
  if ((await q.query("select 1 from clinic.staff limit 1")).rows.length) throw new Error("The database is not empty.");
  const counts: Record<string, number> = {};
  for (const t of tables) {
    const rows = b.tables[t] ?? [];
    for (let i = 0; i < rows.length; i += 200) await q.query(`insert into clinic.${t} overriding system value select * from jsonb_populate_recordset(null::clinic.${t}, $1::jsonb)`, [JSON.stringify(rows.slice(i, i + 200))]);
    counts[t] = rows.length;
  }
  for (const t of ["audit", "visit_events", "consents"]) await q.query(`select setval(pg_get_serial_sequence('clinic.${t}', 'id'), coalesce((select max(id) from clinic.${t}), 0) + 1, false)`);
  return counts;
}
