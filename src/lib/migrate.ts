/** Applies each file in /migrations once, in order, each in its own transaction. Runs before every build. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { checked, type Q } from "./db";

const dir = join(process.cwd(), "migrations");

export async function applyMigrations(c: Q) {
  await c.query("create schema if not exists clinic");
  await c.query("create table if not exists clinic.migrations (name text primary key, at timestamptz not null default now())");
  const done = new Set((await c.query<{ name: string }>("select name from clinic.migrations")).rows.map((r) => r.name));
  const ran: string[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(file)) continue;
    await c.query("begin");
    try {
      await c.query(readFileSync(join(dir, file), "utf8"));
      await c.query("insert into clinic.migrations (name) values ($1)", [file]);
      await c.query("commit");
      ran.push(file);
    } catch (e) {
      await c.query("rollback");
      throw e;
    }
  }
  return ran;
}

export async function migrate(url: string) {
  const c = new pg.Client({ connectionString: checked(url) });
  await c.connect();
  try {
    await c.query("select pg_advisory_lock(4711)");
    return await applyMigrations(c as unknown as Q);
  } finally {
    await c.end();
  }
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  // A migration holds a lock for its whole run, which a pooled address cannot do. Neon gives a direct one beside it.
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (url) console.log("Database migrations applied:", (await migrate(url)).join(", ") || "nothing new");
  else if (process.argv.includes("--if-configured")) console.log("No database connected. The site asks visitors to phone, and the clinic app stays closed.");
  else throw new Error("DATABASE_URL is not set");
}
