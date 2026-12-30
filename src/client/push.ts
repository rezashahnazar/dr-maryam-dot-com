/**
 * Notifications of this browser, from the page's side. Nothing here asks the browser for permission by itself: that
 * happens only inside turnOn(), which is called by someone's own touch after our own question.
 */
export type Area = "staff" | "patient";
export type PushState = "on" | "off" | "blocked" | "unsupported" | "home" | "none";
const at = { staff: { file: "/clinic/sw.js", scope: "/clinic" }, patient: { file: "/me/sw.js", scope: "/me" } } as const;
export type As = { as: "staff" } | { as: "me"; token?: string } | { as: "visit"; visit: string };

const post = (body: object) => fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const alone = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
/** An iPhone or an iPad, which since a few years calls itself a Mac. */
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
const same = (a: ArrayBuffer | null | undefined, key: string) => Boolean(a) && btoa(String.fromCharCode(...new Uint8Array(a!))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") === key;
const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
/** In words someone recognises in a list of their devices. */
export function deviceName(ua = navigator.userAgent) {
  const b = /Edg\//.test(ua) ? "اج" : /SamsungBrowser/.test(ua) ? "سامسونگ" : /Firefox|FxiOS/.test(ua) ? "فایرفاکس" : /Chrome|CriOS/.test(ua) ? "کروم" : /Safari/.test(ua) ? "سافاری" : "مرورگر";
  const d = /iPhone/.test(ua) ? "آیفون" : /iPad/.test(ua) || (ua.includes("Macintosh") && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1) ? "آیپد" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "گوشی اندروید" : "تبلت اندروید") : /Windows/.test(ua) ? "ویندوز" : /Mac/.test(ua) ? "مک" : /Linux/.test(ua) ? "لینوکس" : "";
  return [b, d].filter(Boolean).join("، ");
}

let key: Promise<string | null> | undefined;
/** Fetched before it is needed: a phone allows its question only right after a touch, and not after a wait. */
export const ourKey = () => (key ??= fetch("/api/push").then(async (r) => (r.ok ? ((await r.json()) as { key: string | null }).key : null)).catch(() => { key = undefined; return null; }));
const registration = (a: Area) => navigator.serviceWorker.getRegistration(at[a].scope).then((r) => (r && new URL(r.scope).pathname === at[a].scope ? r : undefined));

export async function stateOf(a: Area): Promise<PushState> {
  const able = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  // On an iPhone only a page that sits on the home screen may ring. Anywhere else the browser does not even say that it could.
  if (!able) return apple() && !alone() ? "home" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const sub = await registration(a).then((r) => r?.pushManager.getSubscription()).catch(() => null);
  return sub && Notification.permission === "granted" ? "on" : "off";
}
const active = (r: ServiceWorkerRegistration) => new Promise<ServiceWorkerRegistration>((ok, no) => {
  if (r.active) return ok(r);
  const w = r.installing ?? r.waiting, t = setTimeout(() => no(new Error("slow")), 15_000);
  w?.addEventListener("statechange", () => { if (w.state === "activated") { clearTimeout(t); ok(r); } else if (w.state === "redundant") { clearTimeout(t); no(new Error("worker")); } });
});
async function send(a: Area, who: As, sub: PushSubscription, more: { shared?: boolean; lang?: string }) {
  const r = await post({ ...who, sub: sub.toJSON(), label: deviceName(), ...more });
  if (!r.ok) throw new Error(`push ${r.status}`);
  // The worker needs these two if the browser changes the address one day, and the way back for someone who came by a private link.
  (await registration(a))?.active?.postMessage({ bell: { endpoint: sub.endpoint, key: await ourKey(), ...(a === "patient" && { home: /^\/my\//.test(location.pathname) ? location.pathname : "" }) } });
}
/** Call it straight from a touch. "none" means that nothing is sent from here, as in the demo. */
export async function turnOn(a: Area, who: As, more: { shared?: boolean; lang?: string } = {}): Promise<PushState | "failed"> {
  const now = await Promise.race([stateOf(a), new Promise<PushState>((r) => setTimeout(() => r("off"), 400))]);
  if (now === "home" || now === "unsupported") return now;
  const said = await Notification.requestPermission();
  if (said !== "granted") return said === "denied" ? "blocked" : "off";
  const k = await ourKey();
  if (!k) return "none";
  try {
    const r = await active(await navigator.serviceWorker.register(at[a].file, { scope: at[a].scope, updateViaCache: "none" }));
    let sub = await r.pushManager.getSubscription();
    if (sub && !same(sub.options.applicationServerKey, k)) { await sub.unsubscribe(); sub = null; }
    sub ??= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(k) });
    await send(a, who, sub, more);
    return "on";
  } catch (e) {
    console.warn("Notifications were not turned on", (e as Error).name);
    return "failed";
  }
}
export async function turnOff(a: Area) {
  const sub = await registration(a).then((r) => r?.pushManager.getSubscription()).catch(() => null);
  await sub?.unsubscribe().catch(() => false);
}
/** When a page opens: does this browser still ring for whoever is here now? It never asks anything of the person. */
export async function keepUp(a: Area, who: As, lang?: string) {
  if ((await stateOf(a)) !== "on") return;
  const sub = (await (await registration(a))!.pushManager.getSubscription())!, r = await post({ ...who, check: sub.endpoint });
  if (!r.ok) return;
  const { is } = (await r.json()) as { is: "mine" | "unknown" | "ended" };
  if (is === "ended") await sub.unsubscribe().catch(() => false);
  // The browser has another address than the one we know, or we have another key: both are put right without a question.
  else if (is === "unknown") { const k = await ourKey(); if (k && same(sub.options.applicationServerKey, k)) await send(a, who, sub, { lang }).catch(() => {}); else if (k) { await sub.unsubscribe().catch(() => false); await turnOn(a, who, { lang }).catch(() => {}); } }
}
/** What was opened or settled leaves the lock screen too, as soon as the page is open. */
export const clearShown = async (a: Area) => { for (const n of (await registration(a).catch(() => undefined).then((r) => r?.getNotifications?.())) ?? []) n.close(); };

/** "Not now" is remembered on this device: a month the first time, for good the second. */
const LATER = "bell-later";
export const askedLately = () => { try { const x = JSON.parse(localStorage.getItem(LATER) ?? "null") as { n: number; at: number } | null; return Boolean(x && (x.n >= 2 || Date.now() - x.at < 30 * 864e5)); } catch { return false; } };
export const notNow = () => { try { const x = JSON.parse(localStorage.getItem(LATER) ?? "null") as { n: number } | null; localStorage.setItem(LATER, JSON.stringify({ n: (x?.n ?? 0) + 1, at: Date.now() })); } catch { /* a private window forgets by itself */ } };
