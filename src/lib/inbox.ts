/** Requests from Instagram, Telegram, WhatsApp and the phone, kept as tasks, and the links in reels. */
import type { OfficeId } from "@/content/practice";
import { mayWorkAt } from "./access";
import { today } from "./days";
import { isId, many, one, type Db, type Q } from "./db";
import type { Hint } from "./ai";
import { sameId } from "./ids";
import { isDirect, refusedSaid, sendTo, type Direct } from "./inbound";
import { tellMessage } from "./mail";
import { sharedLink } from "./passon";
import { clinicalOn } from "./mode";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

export const channels = { instagram: "اینستاگرام", telegram: "تلگرام", bale: "بله", whatsapp: "واتساپ", email: "ایمیل", phone: "تلفن", page: "صفحه‌ی بیمار" } as const;
export type Channel = keyof typeof channels;
export type Message = { id: string; office: OfficeId | null; channel: Channel; who: string; body: string; need: "assistant" | "doctor"; patient_id: string | null; status: "open" | "done"; reply: string | null; thread: string | null; external_id: string | null; delivered_at: Date | null; hint: Hint | null; created_at: Date; by: string | null; closed_at: Date | null; closer: string | null; auto: boolean };

const cols = "m.id, m.office, m.channel, m.who, m.body, m.need, m.patient_id, m.status, m.reply, m.thread, m.external_id, m.delivered_at, m.hint, m.created_at, s.name as by, m.closed_at, z.name as closer, m.auto";
const from = "from clinic.messages m left join clinic.staff s on s.id = m.created_by left join clinic.staff z on z.id = m.closed_by";
export const messages = (q: Q, s: Staff, status: "open" | "done") =>
  many<Message>(q, `select ${cols} ${from} where m.status = $1 and (m.office is null or m.office = any($2)) order by ${status === "open" ? "m.created_at" : "m.closed_at desc"} limit 200`, [status, s.offices]);
export async function addMessage(db: Db, s: Staff, m: { office: string | null; channel: string; who: string; body: string; need: string }) {
  if (m.office) mayWorkAt(s, m.office);
  if (!(m.channel in channels) || !m.who.trim() || !m.body.trim()) throw new Refused("نام فرستنده و متن پیام را وارد کنید.");
  const { id } = (await one<{ id: string }>(db, "insert into clinic.messages (office, channel, who, body, need, created_by) values ($1, $2, $3, $4, $5, $6) returning id", [m.office, m.channel, m.who.trim().slice(0, 80), m.body.trim().slice(0, 2000), m.need === "doctor" ? "doctor" : "assistant", s.id]))!;
  await tellMessage(db, id, s.id);
  return id;
}
export async function handMessage(db: Db, s: Staff, id: string, to: "assistant" | "doctor") {
  const row = isId(id) ? await one(db, "update clinic.messages m set need = $2 from clinic.messages x where x.id = $1 and x.status = 'open' and (x.office is null or x.office = any($3)) and m.status = 'open' and (m.id = x.id or (m.thread = x.thread and m.channel = x.channel)) returning m.id", [id, to, s.offices]) : undefined;
  if (!row) throw new Refused("این پیام بسته شده است.");
  await tellMessage(db, id, s.id);
}
/** Closes a message, and everything else that person wrote before the answer. A reply goes out by itself where the channel is connected. */
export async function closeMessage(db: Db, s: Staff, id: string, reply: string) {
  const text = reply.trim().slice(0, 2000);
  const m = isId(id) ? await one<{ channel: Channel; thread: string | null }>(db, "select channel, thread from clinic.messages where id = $1 and status = 'open' and (office is null or office = any($2)) and (need = 'assistant' or $3)", [id, s.offices, s.role === "doctor"]) : undefined;
  if (!m) throw new Refused("این پیام با پزشک است، یا قبلاً بسته شده.");
  const direct = Boolean(m.thread && isDirect(m.channel) && text);
  if (direct) {
    // Two assistants may have the same message open. Only one answer goes out.
    if (!(await one(db, "update clinic.messages set claimed_at = now() where id = $1 and status = 'open' and (claimed_at is null or claimed_at < now() - interval '1 minute') returning id", [id]))) throw new Refused("همکارتان همین حالا دارد به این پیام جواب می‌دهد.");
    const why = await sendTo(db, m.channel as Direct, m.thread!, text);
    if (why) await db.query("update clinic.messages set claimed_at = null where id = $1", [id]);
    if (why) throw new Refused(`پاسخ نرسید: ${refusedSaid(why)}. می‌توانید آن را در خود ${channels[m.channel]} بفرستید و اینجا بدون متن ببندید.`);
  }
  // Where health records may not be kept, neither may the answer to someone's question.
  const kept = direct && !clinicalOn() ? "پاسخ فرستاده شد." : text || null;
  await db.query("update clinic.messages set status = 'done', reply = case when id = $1 then $2 else reply end, delivered_at = case when id = $1 and $5 then now() else delivered_at end, closed_by = $3, closed_at = now() where status = 'open' and (id = $1 or ($4::text is not null and thread = $4 and channel = $6))", [id, kept, s.id, m.thread, direct, m.channel]);
  return direct;
}
/** The letter behind a message, for whoever may see that message. It is read from Resend each time, and not kept. */
export async function letterOf(q: Q, s: Staff, id: string) {
  const m = isId(id) ? await one<{ external_id: string }>(q, "select external_id from clinic.messages where id = $1 and channel = 'email' and external_id is not null and (office is null or office = any($2))", [id, s.offices]) : undefined;
  if (!m) throw new Refused("این ایمیل پیدا نشد.");
  return m.external_id;
}
export type Talk = Message & { earlier: Message[] };
/** Several messages from one person are one task: the latest, with the ones before it. */
export function talks(list: readonly Message[]): Talk[] {
  const by = new Map<string, Message[]>();
  for (const m of list) { const k = m.thread ? `${m.channel} ${m.thread}` : m.id; by.set(k, [...(by.get(k) ?? []), m]); }
  return [...by.values()].map((all) => ({ ...all.at(-1)!, need: all.some((m) => m.need === "doctor") ? "doctor" : "assistant", delivered_at: all.find((m) => m.delivered_at)?.delivered_at ?? null, earlier: all.slice(0, -1) }));
}

export type Link = { id: string; slug: string; title: string; channel: Exclude<Channel, "phone" | "page" | "email"> | "other"; target: string; active: boolean; opens: number; asked: number; came: number; toman: number };
/** Each link with what it led to: opened, asked for a visit, came, and paid. */
export const links = (q: Q) =>
  many<Link>(q, `select l.id, l.slug, l.title, l.channel, l.target, l.active,
      coalesce((select sum(opens) from clinic.link_days d where d.link_id = l.id), 0)::int as opens,
      (select count(*) from clinic.visits v where v.link_id = l.id)::int as asked,
      (select count(*) from clinic.visits v where v.link_id = l.id and v.status in ('arrived', 'done'))::int as came,
      coalesce((select sum(m.toman) from clinic.payments m join clinic.visits v on v.id = m.visit_id where v.link_id = l.id and m.void_at is null and m.method <> 'credit'), 0)::bigint as toman
    from clinic.links l where l.about is null order by l.active desc, l.created_at desc`);
export async function addLink(db: Db, s: Staff, l: { slug: string; title: string; channel: string; target: string }) {
  const slug = l.slug.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(slug)) throw new Refused("نشانی را با حروف انگلیسی، عدد و خط تیره بنویسید، مثل lip-filler.");
  if (l.title.trim().length < 2 || !["instagram", "telegram", "bale", "whatsapp", "other"].includes(l.channel)) throw new Refused("عنوان را بنویسید.");
  if (!/^\/(?!\/)[a-z0-9/-]*$/.test(l.target)) throw new Refused("صفحه‌ی مقصد درست نیست.");
  const row = await one(db, "insert into clinic.links (slug, title, channel, target, id) values ($1, $2, $3, $4, $5) on conflict do nothing returning id", [slug, l.title.trim().slice(0, 80), l.channel, l.target, sameId("link", slug)]);
  if (!row) throw new Refused("این نشانی قبلاً ساخته شده است.");
  await log(db, s.id, "link.add", { detail: { slug } });
}
export async function setLink(db: Db, s: Staff, id: string, active: boolean) {
  const l = isId(id) && (await one<{ slug: string }>(db, "update clinic.links set active = $2 where id = $1 returning slug", [id, active]));
  if (l) await log(db, s.id, active ? "link.on" : "link.off", { detail: { slug: l.slug } });
}
/** Where a short link leads. Counts the opening, and nothing about who opened it. A program that only looks is not counted. */
export async function openLink(q: Q, slug: string, person = true) {
  const l = /^[a-z0-9-]{2,40}$/.test(slug) ? (await one<{ id: string; target: string }>(q, "select id, target from clinic.links where slug = $1 and active", [slug])) ?? (await sharedLink(q, slug)) : undefined;
  if (l && person) await q.query("insert into clinic.link_days (link_id, day, opens) values ($1, $2, 1) on conflict (link_id, day) do update set opens = clinic.link_days.opens + 1", [l.id, today()]);
  return l?.target ?? null;
}
