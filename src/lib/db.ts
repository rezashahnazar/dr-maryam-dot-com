import pg from "pg";
import { demo } from "./mode";

export type Rows<T> = { rows: T[] };
/** Anything a query can be sent to: the pool, or one connection inside a transaction. */
export interface Q {
  query<T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<Rows<T>>;
}
export interface Client extends Q { release(): void }
export interface Db extends Q { connect(): Promise<Client> }

// Whole tomans and amounts arrive as numbers, and a date stays the text "YYYY-MM-DD".
pg.types.setTypeParser(20, Number);
pg.types.setTypeParser(1700, Number);
pg.types.setTypeParser(1082, (s) => s);

const shared = globalThis as unknown as { clinicDb?: Db };

export function pool(): Db {
  if (shared.clinicDb) return shared.clinicDb;
  if (demo()) return (shared.clinicDb = later(async () => {
    const { demoDb } = await import("./demo");
    // On this computer one copy of the server is enough.
    return process.env.VERCEL ? (await import("./shared")).sharedDemo(demoDb) : demoDb();
  }));
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return (shared.clinicDb = new pg.Pool({ connectionString: url, max: 3, idleTimeoutMillis: 5_000 }) as unknown as Db);
}
export const hasDb = () => demo() || Boolean(process.env.DATABASE_URL);

/** A database that is made on first use. */
function later(make: () => Promise<Db>): Db {
  let db: Promise<Db> | undefined;
  const ready = () => (db ??= make());
  return { query: async (text, values) => (await ready()).query(text, values), connect: async () => (await ready()).connect() };
}

export async function transaction<T>(db: Db, work: (c: Client) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("begin");
    const out = await work(client);
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export const one = async <T>(q: Q, text: string, values?: unknown[]) => (await q.query<T>(text, values)).rows[0];
export const many = async <T>(q: Q, text: string, values?: unknown[]) => (await q.query<T>(text, values)).rows;
export const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
