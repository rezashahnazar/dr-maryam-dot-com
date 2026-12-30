/**
 * Her own channels. What is published here goes to Telegram and Bale with its picture, at the hour she chose, once. She has
 * read every word before. A messenger has no key against being told twice, so when no answer came, a person looks first.
 */
import { doctorOnly } from "./access";
import { isOpen } from "./community";
import { longDay, faDigits, clockNow, today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { isHub } from "./hub";
import { channelsOf, connected, refusedSaid, sendPost } from "./inbound";
import { demo } from "./mode";
import { moment } from "./mail";
import { note } from "./note";
import { notify } from "./notify";
import { publicOf, shareLink, type Kind } from "./passon";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

export type Way = "telegram" | "bale";
export const ways: readonly Way[] = ["telegram", "bale"];
export const wayName: Record<Way, string> = { telegram: "تلگرام", bale: "بله" };
export type Post = { id: string; about: string; channel: Way; words: string; at: Date; state: "waiting" | "sending" | "sent" | "unsure" | "failed" | "off"; why: string | null; sent_at: Date | null; created_at: Date; title: string; picture: boolean };
/** Which of her channels can take something now. */
export async function openWays(q: Q): Promise<Way[]> { if (isHub()) return []; const mine = await channelsOf(q); return ways.filter((w) => mine[w] && (demo() || connected(w))); }
const cols = "p.id, p.about, p.channel, p.words, p.at, p.state, p.why, p.sent_at, p.created_at, p.picture is not null as picture, coalesce((select title from clinic.pieces x where p.about = 'piece:' || x.id), (select title from clinic.questions x where p.about = 'question:' || x.id), '') as title";
export const postsList = (q: Q) => many<Post>(q, `select ${cols} from clinic.posts p order by case p.state when 'failed' then 0 when 'unsure' then 0 when 'waiting' then 1 when 'sending' then 1 else 2 end, case when p.state in ('waiting', 'sending') then p.at end, p.created_at desc limit 80`);
export const postsOf = (q: Q, about: string) => many<Post>(q, `select ${cols} from clinic.posts p where p.about = $1 order by p.created_at desc limit 10`, [about]);
const ROOM = 900;
export type NewPost = { about: string; to: readonly string[]; words: string; /** A JPEG, as the browser drew it. */ picture: string; /** Null: now. */ at: { day: string; clock: string } | null };
const readPicture = (raw: string) => {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(raw);
  if (!raw) return null;
  const b = m ? Buffer.from(m[1]!, "base64") : null;
  if (!b || b.length > 900_000 || b[0] !== 0xff || b[1] !== 0xd8) throw new Refused("تصویر آماده نشد. صفحه را تازه کنید و دوباره بفرستید.");
  return b;
};
/** She has seen the words and the picture, and this press is her yes. */
export async function planPost(db: Db, s: Staff, x: NewPost, now = new Date()): Promise<number> {
  doctorOnly(s);
  if (!(await isOpen(db, "posts"))) throw new Refused("فرستادن به کانال‌ها خاموش است. در «تنظیمات، پرسش و دعوت» روشن کنید.");
  const p = await publicOf(db, x.about), can = await openWays(db), to = ways.filter((w) => x.to.includes(w)), words = x.words.replace(/\r/g, "").trim();
  if (!p) throw new Refused("اول آن را در سایت منتشر کنید.");
  if (!to.length) throw new Refused("یک کانال انتخاب کنید.");
  const closed = to.find((w) => !can.includes(w));
  if (closed) throw new Refused(`کانال ${wayName[closed]} وصل نیست. در «تنظیمات، پیام‌های رسیده» وصلش کنید.`);
  if (words.length < 3) throw new Refused("متن را بنویسید.");
  if (words.length > ROOM) throw new Refused(`متن بلند است. تا ${faDigits(ROOM)} حرف جا می‌شود.`);
  const at = x.at ? moment(x.at.day, x.at.clock) : now;
  if (Number.isNaN(at.getTime()) || at.getTime() < now.getTime() - 60_000 || at.getTime() > now.getTime() + 60 * 864e5) throw new Refused("ساعت گذشته است. ساعت دیگری انتخاب کنید.");
  const picture = readPicture(x.picture), full = `${words}\n\n${shareLink(p.kind as Kind, p.id)}`;
  await transaction(db, async (c) => {
    for (const w of to) {
      const made = await one(c, "insert into clinic.posts (about, channel, words, picture, at, staff_id) values ($1, $2, $3, $4, $5, $6) on conflict (about, channel) where state in ('waiting', 'sending') do nothing returning 1", [x.about, w, full, picture, at, s.id]);
      if (!made) throw new Refused(`همین حالا یکی برای کانال ${wayName[w]} در نوبت است.`);
    }
    await log(c, s.id, "post.plan", { detail: { about: x.about, to } });
  });
  return to.length;
}
export async function dropPost(db: Db, s: Staff, id: string) {
  doctorOnly(s);
  if (!isId(id) || !(await one(db, "update clinic.posts set state = 'off', picture = null where id = $1 and state in ('waiting', 'failed', 'unsure') returning 1", [id]))) throw new Refused("این یکی همین حالا رفته است.");
  await log(db, s.id, "post.drop");
}
/** Once more, by hand: after a refusal, or after she looked and it was not there. */
export async function againPost(db: Db, s: Staff, id: string) {
  doctorOnly(s);
  const row = isId(id) ? await one<{ about: string }>(db, "update clinic.posts p set state = 'waiting', at = now(), tries = 0, why = null where p.id = $1 and p.state in ('failed', 'unsure') and not exists (select 1 from clinic.posts x where x.about = p.about and x.channel = p.channel and x.state in ('waiting', 'sending')) returning about", [id]) : undefined;
  if (!row) throw new Refused("این یکی دیگر منتظر نیست.");
}

const LOST = "interval '5 minutes'";
/** Whatever has come due. A row is claimed first, so two that look at the same moment do not both send it. */
export async function sendPosts(db: Db, now = new Date()): Promise<number> {
  if (isHub()) return 0;
  // Whoever began it stopped in the middle, and nobody knows how far it came.
  for (const p of await many<Post>(db, `update clinic.posts p set state = 'unsure', why = 'slow' where state = 'sending' and claimed_at < now() - ${LOST} returning ${cols}`)) await tellFailed(db, p, "slow");
  let sent = 0;
  for (let i = 0; i < 12; i++) {
    const p = await one<Post & { bytes: Buffer | null; tries: number }>(db, `update clinic.posts p set state = 'sending', claimed_at = now(), tries = tries + 1 where p.id = (select id from clinic.posts where state = 'waiting' and at <= greatest($1::timestamptz, now()) order by at limit 1 for update skip locked) returning ${cols}, p.tries, p.picture as bytes`, [now]);
    if (!p) break;
    const end = (state: Post["state"], why: string | null = null, at: Date | null = null) => db.query("update clinic.posts set state = $2, why = $3, at = coalesce($4, at), sent_at = case when $2 = 'sent' then now() end, picture = case when $2 in ('sent', 'off') then null else picture end where id = $1 and state = 'sending'", [p.id, state, why?.slice(0, 200) ?? null, at]);
    const chat = (await channelsOf(db))[p.channel];
    // Taken off the site meanwhile: it does not go to the channel either.
    if (!(await publicOf(db, p.about))) { await end("off", "withdrawn"); continue; }
    const why = chat ? await sendPost(p.channel, chat, p.words, p.bytes ? Buffer.from(p.bytes) : null).catch((e) => (note("A post stopped", e), "slow")) : "not connected";
    if (why === null) {
      await end("sent"); sent++;
      if (p.about.startsWith("piece:")) await db.query("update clinic.pieces set posted = posted || jsonb_build_object($2::text, now()) where id = $1", [p.about.slice(6), p.channel]);
    } else if (/^429/.test(why) && p.tries < 4) await end("waiting", why, new Date(now.getTime() + p.tries * 10 * 60_000));
    else { const unsure = /^(?:slow|408|5\d\d)/.test(why); await end(unsure ? "unsure" : "failed", why); await tellFailed(db, p, why); }
  }
  return sent;
}
const tellFailed = (db: Db, p: Post, why: string) => notify(db, "post.failed", { key: `${p.id} ${p.state} ${Math.floor(Date.now() / 6e5)}`, about: `post:${p.id}`, facts: { what: `«${p.title.slice(0, 80)}»، کانال ${wayName[p.channel]}: ${whySaid(why)}` } });
export const whySaid = (why: string | null) => (!why ? "" : why === "withdrawn" ? "از سایت برداشته شده بود" : /^(?:slow|408|5\d\d)/.test(why) ? "معلوم نیست رسیده باشد. کانال را ببینید" : /not enough rights|administrator|kicked|forbidden|403/i.test(why) ? "ربات باید در کانال مدیر باشد" : refusedSaid(why));
/** "امروز ۱۸:۳۰", or the day with its hour. */
export const whenSaid = (at: Date) => `${today(at) === today() ? "امروز" : longDay(today(at))}، ${faDigits(clockNow(at))}`;
export const forgetPosts = (q: Q) => q.query("delete from clinic.posts where state in ('sent', 'off') and created_at < now() - interval '180 days'");
