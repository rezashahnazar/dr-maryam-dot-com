/** Requests from Instagram, Telegram, WhatsApp and the phone, kept as tasks, and the links in reels. */
import type { OfficeId } from "@/content/practice";
import { mayWorkAt } from "./access";
import { today } from "./days";
import { isId, many, one, type Db, type Q } from "./db";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

export const channels = { instagram: "اینستاگرام", telegram: "تلگرام", bale: "بله", whatsapp: "واتساپ", phone: "تلفن", page: "صفحه‌ی بیمار" } as const;
export type Channel = keyof typeof channels;
export type Message = { id: string; office: OfficeId | null; channel: Channel; who: string; body: string; need: "assistant" | "doctor"; patient_id: string | null; status: "open" | "done"; reply: string | null; created_at: Date; by: string | null; closed_at: Date | null; closer: string | null };

const cols = "m.id, m.office, m.channel, m.who, m.body, m.need, m.patient_id, m.status, m.reply, m.created_at, s.name as by, m.closed_at, z.name as closer";
const from = "from clinic.messages m left join clinic.staff s on s.id = m.created_by left join clinic.staff z on z.id = m.closed_by";
export const messages = (q: Q, s: Staff, status: "open" | "done") =>
  many<Message>(q, `select ${cols} ${from} where m.status = $1 and (m.office is null or m.office = any($2)) order by ${status === "open" ? "m.created_at" : "m.closed_at desc"} limit 200`, [status, s.offices]);
export async function addMessage(db: Db, s: Staff, m: { office: string | null; channel: string; who: string; body: string; need: string }) {
  if (m.office) mayWorkAt(s, m.office);
  if (!(m.channel in channels) || !m.who.trim() || !m.body.trim()) throw new Refused("نام فرستنده و متن پیام را وارد کنید.");
  await db.query("insert into clinic.messages (office, channel, who, body, need, created_by) values ($1, $2, $3, $4, $5, $6)", [m.office, m.channel, m.who.trim().slice(0, 80), m.body.trim().slice(0, 2000), m.need === "doctor" ? "doctor" : "assistant", s.id]);
}
export async function handMessage(db: Db, s: Staff, id: string, to: "assistant" | "doctor") {
  const row = isId(id) ? await one(db, "update clinic.messages set need = $2 where id = $1 and status = 'open' and (office is null or office = any($3)) returning id", [id, to, s.offices]) : undefined;
  if (!row) throw new Refused("این پیام بسته شده است.");
}
export async function closeMessage(db: Db, s: Staff, id: string, reply: string) {
  const row = isId(id) ? await one(db, "update clinic.messages set status = 'done', reply = $2, closed_by = $3, closed_at = now() where id = $1 and status = 'open' and (office is null or office = any($4)) and (need = 'assistant' or $5) returning id", [id, reply.trim().slice(0, 2000) || null, s.id, s.offices, s.role === "doctor"]) : undefined;
  if (!row) throw new Refused("این پیام با پزشک است، یا قبلاً بسته شده.");
}

export type Link = { id: string; slug: string; title: string; channel: Exclude<Channel, "phone" | "page"> | "other"; target: string; active: boolean; opens: number; asked: number; came: number; toman: number };
/** Each link with what it led to: opened, asked for a visit, came, and paid. */
export const links = (q: Q) =>
  many<Link>(q, `select l.id, l.slug, l.title, l.channel, l.target, l.active,
      coalesce((select sum(opens) from clinic.link_days d where d.link_id = l.id), 0)::int as opens,
      (select count(*) from clinic.visits v where v.link_id = l.id)::int as asked,
      (select count(*) from clinic.visits v where v.link_id = l.id and v.status in ('arrived', 'done'))::int as came,
      coalesce((select sum(m.toman) from clinic.payments m join clinic.visits v on v.id = m.visit_id where v.link_id = l.id and m.void_at is null), 0)::bigint as toman
    from clinic.links l order by l.active desc, l.created_at desc`);
export async function addLink(db: Db, s: Staff, l: { slug: string; title: string; channel: string; target: string }) {
  const slug = l.slug.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(slug)) throw new Refused("نشانی را با حروف انگلیسی، عدد و خط تیره بنویسید، مثل lip-filler.");
  if (l.title.trim().length < 2 || !["instagram", "telegram", "bale", "whatsapp", "other"].includes(l.channel)) throw new Refused("عنوان را بنویسید.");
  if (!/^\/(?!\/)[a-z0-9/-]*$/.test(l.target)) throw new Refused("صفحه‌ی مقصد درست نیست.");
  const row = await one(db, "insert into clinic.links (slug, title, channel, target) values ($1, $2, $3, $4) on conflict (slug) do nothing returning id", [slug, l.title.trim().slice(0, 80), l.channel, l.target]);
  if (!row) throw new Refused("این نشانی قبلاً ساخته شده است.");
  await log(db, s.id, "link.add", { detail: { slug } });
}
export async function setLink(db: Db, id: string, active: boolean) {
  if (isId(id)) await db.query("update clinic.links set active = $2 where id = $1", [id, active]);
}
/** Where a short link leads. Counts the opening, and nothing about who opened it. */
export async function openLink(q: Q, slug: string) {
  const l = /^[a-z0-9-]{2,40}$/.test(slug) ? await one<{ id: string; target: string }>(q, "select id, target from clinic.links where slug = $1 and active", [slug]) : undefined;
  if (l) await q.query("insert into clinic.link_days (link_id, day, opens) values ($1, $2, 1) on conflict (link_id, day) do update set opens = clinic.link_days.opens + 1", [l.id, today()]);
  return l?.target ?? null;
}
