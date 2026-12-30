/**
 * Following a subject. An address counts only after the link in the first letter was pressed; a letter goes only when she
 * publishes something on it, and never more than two in thirty days to one address, whatever it follows. The answer on
 * the site is the same whether or not the address is known.
 */
import { isTopic, topicIds, topicOf, topics, type Topic } from "@/content/community";
import { isOpen, mustBeOpen } from "./community";
import { today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { readEmail } from "./input";
import { mailOn } from "./mail";
import { demo } from "./mode";
import { notify } from "./notify";
import { ORIGIN } from "./origin";
import { Refused } from "./refused";
import { allow, sha } from "./staff";

export const MOST = { letters: 2, days: 30 };
/** Without letters there is nothing to follow with. */
export const canFollow = async (q: Q) => (mailOn() || demo()) && (await isOpen(q, "topics"));
export const FOLLOWED = "اگر این نشانی درست باشد، همین حالا نامه‌ای برایش می‌رود. لینک آن را بزنید تا دنبال کردن شروع شود.";
export async function follow(db: Db, x: { email: string; topic: string; visitor: string }) {
  await mustBeOpen(db, "topics");
  const email = readEmail(x.email);
  if (!email) throw new Refused("نشانی ایمیل درست نیست.");
  if (!isTopic(x.topic)) throw new Refused("موضوع را انتخاب کنید.");
  if (!(await allow(db, `follow:${x.visitor}`, 10, 60))) throw new Refused("درخواست‌های زیادی رسیده است. کمی بعد دوباره امتحان کنید.");
  // Nobody's mailbox can be filled from here by someone else.
  if (!(await allow(db, `follow-mail:${sha(email).slice(0, 24)}`, 4, 1440))) return;
  await transaction(db, async (c) => {
    const f = (await one<{ id: string; on: boolean }>(c, `insert into clinic.followers as f (email, topic) values ($1, $2) on conflict (email, topic) do update set asked_at = now(), confirmed_at = case when f.left_at is null then f.confirmed_at end, left_at = null returning id, confirmed_at is not null as on`, [email, x.topic]))!;
    if (!f.on) await notify(c, "topic.confirm", { to: { email }, key: `follow ${f.id} ${today()} ${Math.floor(Date.now() / 6e5)}`, facts: { what: topics[x.topic as Topic].name, link: `${ORIGIN}/follow/${f.id}` } });
  });
}
export type Following = { id: string; topic: Topic; on: boolean; left: boolean; /** Other subjects of the same address. */ others: { id: string; topic: Topic }[] };
/** Opened with the secret in a letter. It shows subjects, never the address. */
export async function followingBy(q: Q, id: string): Promise<Following | null> {
  const f = isId(id) ? await one<{ id: string; email: string; topic: Topic; on: boolean; left: boolean }>(q, "select id, email, topic, confirmed_at is not null and left_at is null as on, left_at is not null as left from clinic.followers where id = $1", [id]) : undefined;
  if (!f || !isTopic(f.topic)) return null;
  const { email, ...rest } = f;
  return { ...rest, others: (await many<{ id: string; topic: Topic }>(q, "select id, topic from clinic.followers where email = $1 and id <> $2 and confirmed_at is not null and left_at is null", [email, id])).filter((o) => isTopic(o.topic)) };
}
export const confirmFollow = async (q: Q, id: string) => { if (isId(id)) await q.query("update clinic.followers set confirmed_at = coalesce(confirmed_at, now()), left_at = null where id = $1", [id]); };
/** One press. With `all`, everything this address follows. What was on its way does not go. */
export async function unfollow(q: Q, id: string, all = false) {
  if (!isId(id)) return;
  const gone = await many<{ email: string }>(q, "update clinic.followers f set left_at = now() where (f.id = $1 or ($2 and f.email = (select email from clinic.followers where id = $1))) and f.left_at is null returning email", [id, all]);
  const email = gone[0]?.email;
  if (email && !(await one(q, "select 1 from clinic.followers where email = $1 and confirmed_at is not null and left_at is null limit 1", [email]))) await q.query("update clinic.outbox set status = 'dropped' where email = $1 and kind = 'topic' and (status = 'waiting' or (status = 'handed' and send_at > now()))", [email]);
}

/* a patient, on their own page: the address on the record is theirs already */
export const followsOf = async (q: Q, email: string | null): Promise<Topic[]> => (email ? (await many<{ topic: Topic }>(q, "select topic from clinic.followers where email = $1 and confirmed_at is not null and left_at is null", [email])).map((r) => r.topic) : []);
export async function setFollow(db: Db, email: string | null, topic: string, on: boolean) {
  await mustBeOpen(db, "topics");
  if (!email) throw new Refused("ایمیلی در پرونده‌ی شما نیست. از مطب بخواهید ثبتش کند.");
  if (!isTopic(topic)) throw new Refused("پیدا نشد.");
  if (on) await db.query("insert into clinic.followers as f (email, topic, confirmed_at) values ($1, $2, now()) on conflict (email, topic) do update set confirmed_at = now(), left_at = null where f.confirmed_at is null or f.left_at is not null", [email, topic]);
  else { const f = await one<{ id: string }>(db, "select id from clinic.followers where email = $1 and topic = $2 and left_at is null", [email, topic]); if (f) await unfollow(db, f.id); }
}

/* what she publishes */
type Item = { item: string; title: string; path: string; topic: Topic; published_at: Date };
/** A letter waits an hour after it was published, so what she takes back at once reaches nobody. */
const LATER = 60 * 60_000;
export async function tellFollowers(db: Db, now = new Date(), most = 400): Promise<number> {
  if (!(await isOpen(db, "topics"))) return 0;
  const rows = await many<Omit<Item, "topic"> & { topic: string | null; treatment: string | null }>(db, "select 'piece:' || id as item, title, '/read/' || slug as path, null as topic, treatment, published_at from clinic.pieces where published_at > $1::timestamptz - interval '4 days' and slug is not null union all select 'question:' || id, title, '/ask/' || slug, topic, treatment, published_at from clinic.questions where published_at > $1::timestamptz - interval '4 days' and slug is not null order by published_at", [now]);
  let n = 0;
  for (const r of rows) {
    const topic = isTopic(r.topic) ? r.topic : topicOf(r.treatment);
    const due = await many<{ id: string }>(db, `select f.id from clinic.followers f where f.topic = $1 and f.confirmed_at < $2 and f.left_at is null and not exists (select 1 from clinic.topic_letters l where l.follower_id = f.id and l.item = $3)
      and (select count(*) from clinic.topic_letters l join clinic.followers g on g.id = l.follower_id where g.email = f.email and l.at > $4::timestamptz - make_interval(days => ${MOST.days})) < ${MOST.letters} order by f.confirmed_at limit $5`, [topic, r.published_at, r.item, now, most - n]);
    for (const f of due) n += await transaction(db, async (c) => {
      if (!(await one(c, "insert into clinic.topic_letters (follower_id, item, at) values ($1, $2, $3) on conflict do nothing returning 1", [f.id, r.item, now]))) return 0;
      const t = await notify(c, "topic.letter", { to: { follow: f.id }, about: r.item as `${string}:${string}`, at: new Date(Math.max(now.getTime(), r.published_at.getTime() + LATER)), facts: { what: r.title, link: `${ORIGIN}${r.path}` } }, now);
      // Nothing went, so it does not count against the two. Another run may do better.
      if (!t.went) await c.query("delete from clinic.topic_letters where follower_id = $1 and item = $2", [f.id, r.item]);
      return t.went;
    });
    if (n >= most) break;
  }
  return n;
}
export async function followerCounts(q: Q): Promise<{ topic: Topic; name: string; n: number }[]> {
  const by = new Map((await many<{ topic: string; n: number }>(q, "select topic, count(*)::int as n from clinic.followers where confirmed_at is not null and left_at is null group by 1")).map((r) => [r.topic, r.n]));
  return topicIds.map((t) => ({ topic: t, name: topics[t].name, n: by.get(t) ?? 0 })).sort((a, b) => b.n - a.n);
}
/** Addresses that never confirmed go after three days, and those that left after a month. */
export const forgetFollowers = (q: Q) => q.query("delete from clinic.followers where (confirmed_at is null and asked_at < now() - interval '3 days') or left_at < now() - interval '30 days'");
