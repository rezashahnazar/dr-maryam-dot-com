/*
 * What a notification does when it arrives and when it is touched. Both workers use it: the clinic's, and the one of the
 * patient's page. It keeps nothing but the address to come back to: no page, no name, no word of what was said. All of it
 * stands apart, so that it never meets a name of the worker that loads it.
 */
(() => {
const place = self.registration.scope.replace(self.location.origin, "");
const store = (mode, work) => new Promise((ok) => {
  const r = indexedDB.open(`bell${place.replace(/\W/g, "-")}`, 1);
  r.onupgradeneeded = () => r.result.createObjectStore("kept");
  r.onerror = () => ok(undefined);
  r.onsuccess = () => { try { const t = r.result.transaction("kept", mode), q = work(t.objectStore("kept")); t.oncomplete = () => ok(q && q.result); t.onerror = () => ok(undefined); } catch { ok(undefined); } };
});
const kept = (k) => store("readonly", (s) => s.get(k));
const say = async (k, did) => {
  if (!k) return null;
  try { const r = await fetch(`/api/push/${encodeURIComponent(k)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ did }), signal: AbortSignal.timeout(6000) }); return r.ok ? await r.json() : null; } catch { return null; }
};
const pages = async () => (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).filter((c) => { const p = new URL(c.url).pathname; return place.startsWith("/clinic") ? /^\/clinic(\/|$)/.test(p) && !p.startsWith("/clinic/offline") : /^\/(me|my|visit|sooner|how|en\/visit)(\/|$)/.test(p); });

async function arrive(d) {
  // A message that cannot be read still has to show something, and never what it might have been.
  if (!d || !d.t) d = { t: place.startsWith("/clinic") ? "برنامه‌ی مطب" : "مطب دکتر مریم حاجی‌بابایی", b: "پیامی دارید.", u: place, g: "bell", l: "fa" };
  // Whoever has the page in front of them sees it there. Every other browser insists on being shown something.
  const open = (await pages()).filter((c) => c.focused);
  if (open.length && !/iP(hone|ad|od)|Macintosh.*Safari(?!.*Chrom)/.test(navigator.userAgent)) { for (const c of open) c.postMessage({ told: true }); await say(d.k, "shown"); return; }
  await self.registration.showNotification(d.t, { body: d.b, tag: d.g, renotify: true, lang: d.l, dir: d.l === "en" ? "ltr" : "rtl", icon: "/apple-icon.png", badge: "/bell-badge.png", data: { u: d.u, k: d.k } });
  const r = await say(d.k, "shown");
  // The phone was off and the matter has been settled meanwhile.
  if (r && r.still === false) for (const n of await self.registration.getNotifications({ tag: d.g })) if (n.data && n.data.k === d.k) n.close();
}
async function touch(n) {
  n.close();
  const { u = place, k } = n.data || {};
  void say(k, "opened");
  // Someone who came by a private link goes back by it. The link stays on this device and is known nowhere else.
  const home = await kept("home"), to = home && /^\/me(#|$)/.test(u) ? home + u.slice(3) : u;
  for (const c of await pages()) {
    const heard = await new Promise((ok) => { const m = new MessageChannel(), t = setTimeout(() => ok(false), 700); m.port1.onmessage = () => { clearTimeout(t); ok(true); }; c.postMessage({ go: to }, [m.port2]); });
    if (heard) { await c.focus().catch(() => {}); return; }
  }
  await self.clients.openWindow(to);
}
self.addEventListener("push", (e) => { let d = null; try { d = e.data.json(); } catch { /* shown as it is */ } e.waitUntil(arrive(d)); });
self.addEventListener("notificationclick", (e) => e.waitUntil(touch(e.notification)));
self.addEventListener("message", (e) => { const x = e.data && e.data.bell; if (x) e.waitUntil(store("readwrite", (s) => { for (const [k, v] of Object.entries(x)) s.put(v, k); })); });
/* The browser changed the address it is called at. */
self.addEventListener("pushsubscriptionchange", (e) => e.waitUntil((async () => {
  const old = (e.oldSubscription && e.oldSubscription.endpoint) || (await kept("endpoint")), key = await kept("key");
  const sub = e.newSubscription || (await self.registration.pushManager.subscribe((e.oldSubscription && e.oldSubscription.options) || { userVisibleOnly: true, applicationServerKey: key }).catch(() => null));
  if (!sub || !old) return;
  await fetch("/api/push/renew", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ old, sub: sub.toJSON() }) });
  await store("readwrite", (s) => s.put(sub.endpoint, "endpoint"));
})()));
})();
