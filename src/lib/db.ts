import pg from "pg";
import { demo } from "./mode";
import { note } from "./note";

export type Rows<T> = { rows: T[] };
/** Anything a query can be sent to: the pool, or one connection inside a transaction. */
export interface Q {
  query<T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<Rows<T>>;
}
/** `broken` throws the connection away instead of handing it to the next one. */
export interface Client extends Q { release(broken?: boolean): void }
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
  return (shared.clinicDb = steady(new pg.Pool({ connectionString: checked(url), max: 3, idleTimeoutMillis: 5_000, connectionTimeoutMillis: CONNECT_MS, query_timeout: 30_000, keepAlive: true })));
}
/** The driver checks the server's certificate in full for all of these words, and says so in red at every start. Said in the one word that means it, there is nothing left to say, and a real error is not buried under it. */
export const checked = (url: string) => (/uselibpqcompat=/.test(url) ? url : url.replace(/([?&]sslmode=)(?:prefer|require|verify-ca)(?=&|$)/, "$1verify-full"));
export const hasDb = () => demo() || Boolean(process.env.DATABASE_URL);

/** A database that is made on first use. */
function later(make: () => Promise<Db>): Db {
  let db: Promise<Db> | undefined;
  // One that could not be made is made again the next time.
  const ready = () => (db ??= make().catch((e) => { db = undefined; throw e; }));
  return { query: async (text, values) => (await ready()).query(text, values), connect: async () => (await ready()).connect() };
}

/* when the database is asleep, away, or gone in the middle of a sentence */
/**
 * What went wrong with a query, without a word of what was in it: Postgres repeats names and numbers in its own messages.
 * "away": it was never asked. "cut": it was asked and the line broke, so nobody knows. Otherwise it answered with a no, and nothing was done.
 */
export class DbError extends Error {
  readonly code: string | undefined;
  readonly constraint: string | undefined;
  constructor(readonly how: "away" | "cut" | "no", from: { code?: string; constraint?: string; table?: string; message?: string } = {}) {
    // P0001 is raised by our own rules, in our own fixed words. "Duplicate" stays, for whoever looks for that word.
    super(how === "no" ? (from.code === "P0001" ? from.message : ["The database said no:", from.code === "23505" ? "23505 duplicate" : from.code, from.constraint ?? from.table].filter(Boolean).join(" ")) : how === "cut" ? "The database went away in the middle" : "The database cannot be reached");
    this.name = "DbError";
    this.code = from.code; this.constraint = from.constraint;
  }
}
export const isDown = (e: unknown) => e instanceof DbError && e.how !== "no";
/** Nobody knows whether it was done. Whoever asked has to look before asking again. */
export const isUnsure = (e: unknown) => e instanceof DbError && e.how === "cut";

const CONNECT_MS = 5_000, WAKE_MS = 9_000, REST_MS = 4_000, STALE_MS = 15_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Postgres cannot hold the character number zero, in a text or in JSON. One message with it would fail forever. */
export const clean = (values?: unknown[]) => values?.map((v) => (typeof v === "string" && /\u0000|\\u0000/.test(v) ? v.replace(/\u0000/g, "").replace(/(^|[^\\])((?:\\\\)*)\\u0000/g, "$1$2") : v));
const read = (e: unknown): unknown => {
  const x = e as { code?: string; severity?: string; constraint?: string; table?: string; message?: string };
  // These two are said before anything is sent.
  if (/is not queryable/.test(x.message ?? "")) return new DbError("away");
  // The server is closing, and says so in place of an answer.
  if (x.severity && !/^57P0[123]$|^08/.test(x.code ?? "")) return new DbError("no", x);
  return /^(?:E[A-Z]+|57P0[123]|08\w{3})$/.test(x.code ?? "") || /terminated|timeout|closed|socket/i.test(x.message ?? "") ? new DbError("cut", { code: x.code }) : e;
};
/** A wrong password or a name that is not there does not get better by waiting. */
const hopeless = (e: unknown) => /^(?:28|3D)/.test((e as { code?: string }).code ?? "");
const reads = (text: string) => /^\s*select\b/i.test(text) && !/\bfor (?:update|share)\b/i.test(text);

/**
 * Holds on to a database that sleeps when nobody needs it, moves, and closes quiet lines. Waiting for it to wake is safe,
 * because nothing was asked yet; a question is asked twice only when it changes nothing. When it stays away, everyone is
 * told at once for a few seconds, so a page with ten questions does not wait ten times.
 */
export function steady(p: pg.Pool, { wake = WAKE_MS, rest = REST_MS } = {}): Db {
  // Without someone listening, a line that drops while nobody uses it would end the whole process.
  p.on("error", (e) => note("A resting line to the database dropped", e));
  p.on("connect", (c) => c.on("error", () => {}));
  const rested = new WeakMap<object, number>();
  let away = 0;
  async function take(): Promise<pg.PoolClient> {
    if (Date.now() < away) throw new DbError("away");
    const until = Date.now() + wake;
    for (let pause = 150; ; pause *= 2) {
      try {
        for (;;) {
          const c = await p.connect(), at = rested.get(c);
          // The machine itself may have slept since, and the other side has hung up without our hearing it.
          if (at === undefined || Date.now() - at < STALE_MS) { away = 0; return c; }
          rested.delete(c); c.release(true);
        }
      } catch (e) {
        if (!hopeless(e) && Date.now() + pause < until) { await sleep(pause * (0.75 + Math.random() / 2)); continue; }
        // All lines in use is not the same as nobody there.
        if (!/timeout exceeded when trying to connect/.test((e as Error).message)) away = Date.now() + rest;
        note("The database cannot be reached", e);
        throw new DbError("away", { code: (e as { code?: string }).code });
      }
    }
  }
  const give = (c: pg.PoolClient, broken: boolean) => { rested.set(c, Date.now()); c.release(broken); };
  const ask = async (c: pg.PoolClient, text: string, values?: unknown[]) => {
    try { const out: unknown = await c.query(text, clean(values)); return ((Array.isArray(out) ? out.at(-1) : out) ?? { rows: [] }) as Rows<never>; } catch (e) { throw read(e); }
  };
  return {
    async query(text, values) {
      for (let n = 0; ; n++) {
        const c = await take();
        let broken = false;
        try { return await ask(c, text, values); } catch (e) {
          broken = isDown(e);
          if (n || !(broken && ((e as DbError).how === "away" || reads(text)))) throw e;
        } finally { give(c, broken); }
      }
    },
    async connect() {
      const c = await take();
      let gone = false;
      return { query: async (text, values) => { try { return await ask(c, text, values); } catch (e) { gone ||= isDown(e); throw e; } }, release: (broken = false) => give(c, broken || gone) };
    },
  };
}

/**
 * One line, one trip. The limits hold inside the transaction only, because a shared line cannot carry settings of its own:
 * nobody waits forever for a lock, and a machine put to sleep in the middle does not keep one. The number names this
 * transaction, to ask about it if the last answer is lost.
 */
const BEGIN = "begin; set local statement_timeout = '25s'; set local lock_timeout = '10s'; set local idle_in_transaction_session_timeout = '60s'; select pg_current_xact_id()::text as x";
/** Two that waited for each other, or a line that broke before the end: Postgres has undone all of it. */
const undone = (e: unknown) => isDown(e) || ["40001", "40P01"].includes((e as { code?: string })?.code ?? "");
/**
 * All of it or nothing. `work` may run more than once, after everything it wrote was undone, so it only writes to the
 * database and returns what it made.
 */
export async function transaction<T>(db: Db, work: (c: Client) => Promise<T>): Promise<T> {
  for (let n = 1; ; n++) {
    const client = await db.connect();
    let broken = false, held = true;
    const give = () => { if (held) { held = false; client.release(broken); } };
    try {
      const { x } = (await client.query<{ x: string }>(BEGIN)).rows[0]!, out = await work(client);
      try { await client.query("commit"); } catch (e) {
        if (!isDown(e)) throw e;
        broken = true;
        give();
        if (await settled(db, x)) return out;
        throw new DbError("away");
      }
      return out;
    } catch (e) {
      if (broken && isUnsure(e)) throw e;
      if (isDown(e)) broken = true;
      // A line that cannot even take this back must not reach the next one with half a transaction in it.
      else await client.query("rollback").catch(() => { broken = true; });
      if (n >= 3 || !undone(e)) throw isUnsure(e) ? new DbError("away") : e;
    } finally { give(); }
    await sleep(20 * n + Math.random() * 60);
  }
}
/** The answer to "commit" was lost on the way. Postgres remembers what became of it. */
async function settled(db: Db, x: string): Promise<boolean> {
  for (let n = 0; n < 5; n++) {
    const s = await db.query<{ s: string | null }>("select pg_xact_status($1::xid8) as s", [x]).then((r) => r.rows[0]?.s, () => undefined);
    if (s === "committed") return true;
    if (s === "aborted") return false;
    await sleep(300 * (n + 1));
  }
  throw new DbError("cut");
}

export const one = async <T>(q: Q, text: string, values?: unknown[]) => (await q.query<T>(text, values)).rows[0];
export const many = async <T>(q: Q, text: string, values?: unknown[]) => (await q.query<T>(text, values)).rows;
export const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
