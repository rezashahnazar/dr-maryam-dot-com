/** The office computer's side of the sync. It calls the internet copy every few seconds, and says so when it cannot. */
import { readAhead } from "./ai";
import { clockNow, today } from "./days";
import { one, pool, type Db, type Q } from "./db";
import { apply, changes, cursor, epoch, isHub, version, type Applied, type Page, type Row } from "./hub";
import { call, type Ways } from "./line";
import { clinicalOn } from "./mode";
import { note } from "./note";
import { dropRemoved, keepSealed, missingPhotos, sealedPhoto } from "./photos";

export type HubState = {
  /** The internet copy's own name, and how far this computer has read it and told it. */
  cloud: string; pulled: string; pushed: string;
  /** Which office this computer stands in. Its receipts have a series of their own. */
  office?: string;
  clinical: boolean; at: string | null; problem: string | null; tried: string | null;
  /** The same rows waiting for something that never came, counted so they cannot hold up the rest forever. */
  stuck: { keys: string; n: number };
};
const EMPTY: HubState = { cloud: "", pulled: "0", pushed: "0", clinical: false, at: null, problem: null, tried: null, stuck: { keys: "", n: 0 } };
export type Hello = { office?: string; epoch: string; now: string; clinical: boolean; version: string; missing: string[] };
const GIVE_UP = 6;

export const hubState = async (q: Q): Promise<HubState> => ({ ...EMPTY, ...((await one<{ value: Partial<HubState> }>(q, "select value from clinic.settings where key = 'hub'"))?.value ?? {}) });
const keep = (q: Q, s: HubState) => q.query("insert into clinic.settings (key, value) values ('hub', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify(s)]);

class Trouble extends Error {}
type Call = (path: string, body?: object | Buffer, method?: string, o?: Ways) => Promise<Response>;
/** Everything here may be asked twice: rows that are already there change nothing. */
const caller = (base: string, key: string): Call => async (path, body, method, o) => {
  const res = await call("the site", `${base.replace(/\/$/, "")}/clinic/hub/${path}`, {
    method: method ?? (body ? "POST" : "GET"), headers: { Authorization: `Bearer ${key}`, ...(body && !Buffer.isBuffer(body) ? { "Content-Type": "application/json" } : {}) },
    body: body ? (Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body)) : undefined, redirect: "error",
  }, { wait: 60_000, total: 90_000, tries: 2, ...o }).catch(() => { throw new Trouble("اینترنت یا سایت در دسترس نیست."); });
  if (res.status === 401) throw new Trouble("کلید این رایانه دیگر معتبر نیست. از تنظیمات کلید تازه بگیرید.");
  if (!res.ok) throw new Trouble("سایت درست جواب نداد. خودش دوباره امتحان می‌کند.");
  return res;
};

/** One round: tell the internet copy what changed here, then read what changed there. */
export async function syncOnce(db: Db, base: string, key: string): Promise<HubState> {
  let s = await hubState(db);
  try {
    const ask = caller(base, key), t0 = Date.now(), hello = (await (await ask("hello", undefined, undefined, { wait: 20_000, tries: 1 })).json()) as Hello, skew = new Date(hello.now).getTime() - (t0 + Date.now()) / 2;
    if (hello.version !== (await version(db))) throw new Trouble("نسخه‌ی برنامه‌ی این رایانه با سایت یکی نیست. این رایانه را به‌روز کنید.");
    // A database that was replaced or restored is read again from the start. Rows that are the same change nothing.
    if (hello.epoch !== s.cloud) s = { ...s, cloud: hello.epoch, pulled: "0", pushed: "0" };
    // When the internet copy is first allowed to hold health records, everything kept back until now is sent.
    if (hello.clinical && !s.clinical) s = { ...s, pushed: "0" };
    s.clinical = hello.clinical;
    if (hello.office) s.office = hello.office;
    const share = hello.clinical && clinicalOn(), waiting: string[] = [];

    const upTo = await cursor(db);
    for (let next: Page["next"] = { i: 0, k: "" }; next; ) {
      const page: Page = await changes(db, s.pushed, "cloud", share, next);
      next = page.next;
      if (!page.rows.length) continue;
      const rows: Row[] = page.rows.map((r) => ({ ...r, at: new Date(new Date(r.at).getTime() + skew).toISOString() }));
      waiting.push(...((await (await ask("push", { seen: s.pulled, rows })).json()) as Applied).later);
    }
    const sent = { ...s, pushed: upTo };

    let readTo = "";
    for (let next: Page["next"] = { i: 0, k: "" }; next; ) {
      const page = (await (await ask("pull", { after: s.pulled, next })).json()) as Page & { upTo: string };
      readTo ||= page.upTo;
      next = page.next;
      if (page.rows.length) waiting.push(...(await apply(db, page.rows, { from: "cloud", unseen: upTo, veiled: !hello.clinical, skew: -skew })).later);
    }

    const keys = waiting.sort().join();
    s.stuck = keys && keys === s.stuck.keys ? { keys, n: s.stuck.n + 1 } : { keys, n: keys ? 1 : 0 };
    if (!keys || s.stuck.n >= GIVE_UP) {
      for (const k of keys ? waiting : []) await db.query("insert into clinic.conflicts (tbl, key, why) values ($1, $2, 'orphan')", [k.split(" ")[0], k.split(" ")[1]]);
      s = { ...sent, pulled: readTo || s.pulled, stuck: { keys: "", n: 0 } };
    }

    // Photos of patients travel only once both sides may hold health records; photos of paper bills always do.
    for (const p of hello.missing) { const sealed = await sealedPhoto(db, p, share); if (sealed) await ask(`photo/${p}`, sealed, "PUT"); }
    for (const p of await missingPhotos(db, share)) { const res = await ask(`photo/${p}`).catch(() => null); if (res) await keepSealed(db, p, Buffer.from(await res.arrayBuffer()), share); }
    await dropRemoved(db);
    s = { ...s, at: new Date().toISOString(), tried: new Date().toISOString(), problem: null };
  } catch (e) {
    if (!(e instanceof Trouble)) note("Sync failed", e);
    s = { ...s, tried: new Date().toISOString(), problem: e instanceof Trouble ? e.message : "هماهنگی انجام نشد. خودش دوباره امتحان می‌کند؛ اگر ماند، به مدیر سیستم خبر بدهید." };
  }
  await keep(db, s);
  return s;
}

const shared = globalThis as unknown as { hubBusy?: Promise<HubState>; hubTimer?: true; hubRead?: string };
/** Runs a round, or joins the one already running. */
export const syncNow = () => (shared.hubBusy ??= syncOnce(pool(), process.env.CLINIC_CLOUD ?? "", process.env.CLINIC_HUB_KEY ?? "").finally(() => { shared.hubBusy = undefined; }));
export function startHub() {
  if (!isHub() || shared.hubTimer) return;
  shared.hubTimer = true;
  let wait = 20_000;
  const round = async () => {
    const s = await syncNow().catch((e: Error) => (note("Sync could not start", e), null));
    // Without a line, it tries less and less often, up to every two minutes.
    wait = s && !s.problem ? 20_000 : Math.min(120_000, wait * 1.6);
    setTimeout(round, wait);
    // The morning's reading of records happens where the records are.
    if (s && !s.problem && shared.hubRead !== today() && Number(clockNow().slice(0, 2)) >= 7) { shared.hubRead = today(); void readAhead(pool()).catch((e) => note("Records were not read ahead", e)); }
  };
  setTimeout(round, 4_000);
}
export { epoch };
