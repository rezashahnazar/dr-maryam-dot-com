/**
 * Puts a backup into a new, empty database:
 *   DATABASE_URL=postgres://… BACKUP_PASSPHRASE='…' pnpm tsx scripts/restore.ts clinic-backup-2026-12-27.json
 */
import { readFileSync } from "node:fs";
import pg from "pg";
import { unlockText, type Locked } from "../src/client/vault";
import { importAll, type Backup } from "../src/lib/backup";
import type { Q } from "../src/lib/db";
import { applyMigrations } from "../src/lib/migrate";

const [file] = process.argv.slice(2), url = process.env.DATABASE_URL, pass = process.env.BACKUP_PASSPHRASE;
if (!file || !url || !pass) throw new Error("Give the file, DATABASE_URL and BACKUP_PASSPHRASE.");
const copy = JSON.parse(await unlockText(pass, JSON.parse(readFileSync(file, "utf8")) as Locked)) as Backup;
const c = new pg.Client({ connectionString: url });
await c.connect();
try {
  await applyMigrations(c as unknown as Q);
  await c.query("begin");
  const counts = await importAll(c as unknown as Q, copy);
  await c.query("commit");
  console.log(`Copy of ${copy.made} restored.`, counts);
} catch (e) {
  await c.query("rollback").catch(() => {});
  throw e;
} finally {
  await c.end();
}
