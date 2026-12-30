/** What this device keeps for working without internet. Everything about patients in it is sealed. */
import type { Pair, Sealed } from "./vault";

export type Kept = { staff: string; name: string; pair: Pair; copy: Sealed | null; at: number; tries: number };
export type Waiting = { id: string; at: number; sealed: Sealed; why?: string };
export const KEEP_DAYS = 7, TRIES = 10;

let db: Promise<IDBDatabase> | undefined;
const opened = () => (db ??= new Promise((ok, no) => {
  const r = indexedDB.open("clinic", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("device"); r.result.createObjectStore("queue", { keyPath: "id" }); };
  // Closed by the browser to free room, or opened newer in another tab: opened again at the next need.
  r.onsuccess = () => { r.result.onclose = r.result.onversionchange = () => { r.result.close(); db = undefined; }; ok(r.result); };
  r.onerror = () => { db = undefined; no(r.error); };
  r.onblocked = () => { db = undefined; no(new Error("blocked")); };
}));
async function run<T>(store: "device" | "queue", mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const t = (await opened()).transaction(store, mode), req = work(t.objectStore(store));
  return new Promise((ok, no) => { t.oncomplete = () => ok(req.result); t.onerror = t.onabort = () => no(t.error); });
}
export const device = {
  get: async () => (await run<Kept | undefined>("device", "readonly", (s) => s.get("me"))) ?? null,
  set: (k: Kept) => run("device", "readwrite", (s) => s.put(k, "me")),
  forget: async () => { await run("device", "readwrite", (s) => s.clear()); await run("queue", "readwrite", (s) => s.clear()); },
};
export const queue = {
  all: async () => (await run<Waiting[]>("queue", "readonly", (s) => s.getAll())).sort((a, b) => a.at - b.at),
  put: (w: Waiting) => run("queue", "readwrite", (s) => s.put(w)),
  drop: (id: string) => run("queue", "readwrite", (s) => s.delete(id)),
};
/** Asks the worker to keep the offline page itself. */
export async function keepPage() {
  if (!("serviceWorker" in navigator)) throw new Error("no worker");
  await navigator.serviceWorker.register("/clinic/sw.js", { scope: "/clinic" });
  const w = await navigator.serviceWorker.ready;
  await new Promise<void>((ok, no) => {
    const c = new MessageChannel(), t = setTimeout(() => no(new Error("slow")), 20_000);
    c.port1.onmessage = (e) => { clearTimeout(t); e.data === "ok" ? ok() : no(new Error("page")); };
    w.active!.postMessage("keep", [c.port2]);
  });
}
