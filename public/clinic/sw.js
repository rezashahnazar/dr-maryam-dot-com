/* Keeps one page, the offline one, with its scripts, styles and fonts. Pages with patients in them are never kept. */
importScripts("/bell.js");
const NAME = "clinic-offline-2", PAGE = "/clinic/offline", WAIT = 15000;

const get = async (f) => { const r = await fetch(f); if (!r.ok) throw new Error("part"); return r; };
async function keep() {
  const cache = await caches.open(NAME), res = await fetch(PAGE, { cache: "reload", credentials: "omit" });
  if (!res.ok) throw new Error("page");
  const html = await res.clone().text();
  const files = new Set([...html.matchAll(/\/_next\/static\/[^"'\\\s)?]+\.(?:js|css|woff2)/g)].map((m) => m[0]));
  for (const css of [...files].filter((f) => f.endsWith(".css"))) {
    const words = await (await get(css)).text();
    for (const m of words.matchAll(/url\(["']?([^"')]+\.woff2)[^)]*\)/g)) files.add(new URL(m[1], new URL(css, self.location.origin)).pathname);
  }
  // All of the new page is here before it takes the place of the old one. Only a font may be missing: the page reads without it.
  await Promise.all([...files].map(async (f) => { if (await cache.match(f)) return; try { await cache.put(f, await get(f)); } catch (e) { if (!f.endsWith(".woff2")) throw e; } }));
  await cache.put(PAGE, res);
  for (const old of await cache.keys()) { const p = new URL(old.url).pathname; if (p !== PAGE && !files.has(p)) await cache.delete(old); }
}
/** What this device keeps, or nothing: a full or a forgetful device must not stand in the way of the internet. */
const kept = async (p) => { try { return await (await caches.open(NAME)).match(p); } catch { return undefined; } };
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  // The page an earlier version of this kept is handed on, so a device is never without one between two versions.
  try {
    for (const n of await caches.keys()) if (n.startsWith("clinic-offline-") && n !== NAME) {
      const old = await caches.open(n), mine = await caches.open(NAME);
      if (!(await mine.match(PAGE))) for (const k of await old.keys()) { const r = await old.match(k); if (r) await mine.put(k, r); }
      await caches.delete(n);
    }
  } catch { /* the next time internet is here, it is fetched anew */ }
  await self.clients.claim();
})()));
self.addEventListener("message", (e) => { if (e.data === "keep") e.waitUntil(keep().then(() => e.ports[0]?.postMessage("ok"), () => e.ports[0]?.postMessage("no"))); });
/** The page from the internet. A line that is there but carries nothing counts as none after a while, if this device has something to show. */
async function open(req) {
  const page = await kept(PAGE);
  return page ? Promise.race([fetch(req).catch(() => page), new Promise((r) => setTimeout(() => r(page), WAIT))]) : fetch(req);
}
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== self.location.origin) return;
  // Without internet, every address of the clinic leads to the page that works without it.
  if (e.request.mode === "navigate") e.respondWith(open(e.request));
  else if (u.pathname.startsWith("/_next/static/")) e.respondWith(kept(u.pathname).then((r) => r ?? fetch(e.request)));
});
