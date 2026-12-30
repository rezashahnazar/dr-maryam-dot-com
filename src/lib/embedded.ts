/** Postgres inside this process, for tests and the demo. One connection, so whoever holds it has it alone. */
import { clean, type Client, type Db } from "./db";

export async function embeddedDb(): Promise<Db & { close(): Promise<void> }> {
  const { PGlite } = await import("@electric-sql/pglite");
  const lite = await PGlite.create({ parsers: { 20: Number, 1700: Number, 1082: (s: string) => s } });
  let tail: Promise<unknown> = Promise.resolve();
  const take = () => {
    let free!: () => void;
    const before = tail;
    tail = new Promise<void>((r) => { free = r; });
    return before.then(() => free);
  };
  const run = async (text: string, values?: unknown[]) => {
    const { rows } = values?.length ? await lite.query(text, clean(values)) : { rows: (await lite.exec(text)).at(-1)?.rows ?? [] };
    return { rows: rows as never[] };
  };
  return {
    async query(text, values) {
      const free = await take();
      try { return await run(text, values); } finally { free(); }
    },
    async connect() {
      const free = await take();
      return { query: run, release: free } as Client;
    },
    close: () => lite.close(),
  };
}
