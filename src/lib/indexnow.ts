/**
 * IndexNow: tells Bing, and the engines and assistants that read from it, which public pages changed, so they do not have to
 * come and look. Off until INDEXNOW_KEY is set. The key is public by design: a file at the site's own address proves whose it is.
 * What was last sent is remembered, so the same pages are never sent twice.
 */
import { at } from "@/content/lang";
import { one, type Q } from "./db";
import { demo } from "./mode";
import { note } from "./note";
import { ORIGIN } from "./origin";
import { publicPages } from "./pages";

/** Letters, digits and dashes, 8 to 128 of them, as the protocol asks. Anything else counts as no key. */
export const indexNowKey = () => { const k = process.env.INDEXNOW_KEY?.trim() ?? ""; return /^[A-Za-z0-9-]{8,128}$/.test(k) ? k : null; };
/** Only her own site speaks for it: not the demo, not a preview, not the computer in an office. */
const speaks = () => !demo() && process.env.CLINIC_HUB !== "1" && (process.env.VERCEL_ENV ?? "production") === "production";

type Sent = Record<string, string>;
const prints = async (): Promise<Sent> => Object.fromEntries((await publicPages()).flatMap((p) => p.langs.map((lang) => [`${ORIGIN}${at(lang, p.path)}`, p.print])));

/** Sends the addresses whose content is not what it was, and those that are gone. Returns how many. */
export async function announce(q: Q, send: typeof fetch = fetch): Promise<number> {
  const key = indexNowKey();
  if (!key || !speaks()) return 0;
  const now = await prints(), was = (await one<{ value: Sent }>(q, "select value from clinic.settings where key = 'indexnow'"))?.value ?? {};
  const changed = [...new Set([...Object.keys(now), ...Object.keys(was)])].filter((u) => now[u] !== was[u]);
  if (!changed.length) return 0;
  const res = await send("https://api.indexnow.org/indexnow", {
    method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ host: new URL(ORIGIN).host, key, keyLocation: `${ORIGIN}/${key}.txt`, urlList: changed }),
  });
  // 200 and 202 both mean taken. After anything else the same pages are tried again next time.
  if (!res.ok) throw new Error(`IndexNow answered ${res.status}`);
  await q.query("insert into clinic.settings (key, value) values ('indexnow', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify(now)]);
  return changed.length;
}
/** The same, for places where nothing may wait for it or fail because of it. */
export const announceQuietly = (q: Q) => announce(q).then(() => {}, (e) => note("Search engines were not told", e));
