/**
 * The demo only. Vercel answers requests from several copies of the server, and each would hold its own invented
 * practice. After a change, the whole practice is written to the private store, and every copy reads the newest one.
 * It starts again each day, and with each new version.
 */
import { exportAll, importAll, tables, type Backup } from "./backup";
import { today } from "./days";
import type { Client, Db } from "./db";

const PREFIX = "demo/";
const FRESH = 1200;
/** Conversations with the assistant and counted tries belong to one copy: they come many times a second, and nobody else misses them. */
const OWN = /clinic\.(?:threads|turns|turn_parts|turn_cards|attempts)\b/;
const writes = (sql: string) => /^\s*(insert|update|delete|with)\b/i.test(sql) && !OWN.test(sql);

export async function sharedDemo(seed: () => Promise<Db>): Promise<Db> {
  const { del, get, list, put } = await import("@vercel/blob");
  const place = `${PREFIX}${(process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 8)}-${today()}/`;
  let at = "", seen = 0, checking: Promise<void> | undefined;
  const db = await seed();

  const newest = async () => (await list({ prefix: place, limit: 100 })).blobs.map((b) => b.pathname).sort().at(-1) ?? "";
  async function save() {
    const name = `${place}${String(Date.now()).padStart(14, "0")}-${Math.random().toString(36).slice(2, 8)}.json`;
    await put(name, JSON.stringify(await exportAll(db)), { access: "private", contentType: "application/json", addRandomSuffix: false });
    at = name; seen = Date.now();
    const old = (await list({ prefix: PREFIX, limit: 200 })).blobs.map((b) => b.pathname).filter((p) => !p.startsWith(place) || p < `${place}${String(Date.now() - 120_000).padStart(14, "0")}`).filter((p) => p !== name);
    if (old.length) await del(old).catch(() => {});
  }
  async function load(name: string) {
    const res = await get(name, { access: "private" });
    if (!res?.stream) return;
    const copy = JSON.parse(await new Response(res.stream).text()) as Backup, c = await db.connect();
    try {
      await c.query("begin");
      await c.query(`truncate ${tables.map((t) => `clinic.${t}`).join(", ")} cascade`);
      await importAll(c, copy);
      await c.query("commit");
      at = name;
    } catch (e) {
      await c.query("rollback").catch(() => {});
      console.error("The demo could not catch up", e instanceof Error ? e.message : e);
    } finally { c.release(); }
  }
  /** Before a change, always: writing over a newer copy would undo what someone just did. */
  const catchUp = async (sure = false) => { if (sure && checking) await checking; if (sure) seen = Math.min(seen, Date.now() - FRESH); return look(); };
  const look = () => (checking ??= (async () => {
    if (Date.now() - seen < FRESH) return;
    try {
      const name = await newest();
      if (name > at) await load(name);
      seen = Date.now();
    } catch (e) { console.error("The demo has no shared memory", e instanceof Error ? e.message : e); seen = Date.now() + 60_000; }
  })().finally(() => { checking = undefined; }));
  const keep = () => save().catch((e: Error) => console.error("The demo was not saved", e.message));

  await catchUp();
  if (!at) await keep();
  return {
    async query(text, values) {
      await catchUp(writes(text));
      const out = await db.query(text, values);
      if (writes(text)) await keep();
      return out as never;
    },
    async connect() {
      await catchUp(true);
      const c = await db.connect();
      let changed = false, free = false;
      const release = () => { if (!free) { free = true; c.release(); } };
      return {
        async query(text, values) {
          const out = await c.query(text, values);
          changed ||= writes(text);
          // The connection is given back first, because writing the copy needs it.
          if (/^\s*commit/i.test(text) && changed) { release(); await keep(); }
          return out as never;
        },
        release,
      } as Client;
    },
  };
}
