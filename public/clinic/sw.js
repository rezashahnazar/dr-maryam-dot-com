/* Keeps one page, the offline one, with its scripts, styles and fonts. Pages with patients in them are never kept. */
importScripts("/bell.js");
const NAME = "clinic-offline-2", PAGE = "/clinic/offline";

async function keep() {
  const cache = await caches.open(NAME), res = await fetch(PAGE, { cache: "reload", credentials: "omit" });
  if (!res.ok) throw new Error("page");
  const html = await res.clone().text();
  const files = new Set([...html.matchAll(/\/_next\/static\/[^"'\\\s)?]+\.(?:js|css|woff2)/g)].map((m) => m[0]));
  for (const css of [...files].filter((f) => f.endsWith(".css"))) {
    const words = await (await fetch(css)).text();
    for (const m of words.matchAll(/url\(["']?([^"')]+\.woff2)[^)]*\)/g)) files.add(new URL(m[1], new URL(css, self.location.origin)).pathname);
  }
  await Promise.all([...files].map(async (f) => { if (!(await cache.match(f))) { const r = await fetch(f); if (r.ok) await cache.put(f, r); } }));
  await cache.put(PAGE, res);
  for (const old of await cache.keys()) { const p = new URL(old.url).pathname; if (p !== PAGE && !files.has(p)) await cache.delete(old); }
}
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith("clinic-offline-") && n !== NAME) await caches.delete(n);
  await self.clients.claim();
})()));
self.addEventListener("message", (e) => { if (e.data === "keep") e.waitUntil(keep().then(() => e.ports[0]?.postMessage("ok"), () => e.ports[0]?.postMessage("no"))); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== self.location.origin) return;
  if (e.request.mode === "navigate") {
    // Without internet, every address of the clinic leads to the page that works without it.
    e.respondWith(fetch(e.request).catch(async () => (await (await caches.open(NAME)).match(PAGE)) ?? Response.error()));
  } else if (u.pathname.startsWith("/_next/static/")) {
    e.respondWith((async () => (await (await caches.open(NAME)).match(u.pathname)) ?? fetch(e.request))());
  }
});
