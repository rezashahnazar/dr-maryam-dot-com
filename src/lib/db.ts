import pg from "pg";

const shared = globalThis as unknown as { pool?: pg.Pool };

export function pool() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return (shared.pool ??= new pg.Pool({ connectionString: url, max: 3, idleTimeoutMillis: 5_000 }));
}

export async function transaction<T>(p: pg.Pool, work: (c: pg.PoolClient) => Promise<T>) {
  const client = await p.connect();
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
