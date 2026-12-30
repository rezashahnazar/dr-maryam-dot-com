/** Pages that began as a reel. A published one is read by visitors, by search engines and by the site's question guide. */
import { cache } from "react";
import { bySlug } from "@/content/treatments";
import { doctorOnly } from "./access";
import type { Piece } from "./ai";
import { channelsOf, connected, refusedSaid, sendTo } from "./inbound";
import { channels as channelNames } from "./inbox";
import { ORIGIN } from "./origin";
import { hasDb, isId, many, one, pool, type Db, type Q } from "./db";
import { Refused } from "./refused";
import { orElse } from "./soon";
import { log, type Staff } from "./staff";

export type Doubt = { text: string; ok: boolean };
export type Saved = { id: string; said: string; title: string; caption: string; slides: string[]; body: string; doubts: Doubt[]; slug: string | null; treatment: string | null; created_at: Date; published_at: Date | null; updated_at: Date; posted: Partial<Record<"telegram" | "bale", string>> };
const cols = "id, said, title, caption, slides, body, doubts, slug, treatment, created_at, published_at, updated_at, posted";
const canWrite = (s: Staff) => { if (s.role === "assistant") doctorOnly(s); };
export const allPieces = (q: Q) => many<Saved>(q, `select ${cols} from clinic.pieces order by updated_at desc limit 100`);
export const pieceOf = (q: Q, id: string) => (isId(id) ? one<Saved>(q, `select ${cols} from clinic.pieces where id = $1`, [id]) : Promise.resolve(undefined));
export async function newPiece(db: Db, s: Staff, said: string, p: Piece | null) {
  canWrite(s);
  if (said.trim().length < 20) throw new Refused("متن ریل را بیاورید.");
  const row = await one<{ id: string }>(db, "insert into clinic.pieces (said, title, caption, slides, body, doubts, created_by) values ($1, $2, $3, $4, $5, $6, $7) returning id", [said.trim().slice(0, 9000), p?.title ?? "", p?.caption ?? "", JSON.stringify(p?.slides ?? []), p?.body ?? "", JSON.stringify((p?.doubts ?? []).map((text) => ({ text, ok: false }))), s.id]);
  return row!.id;
}
export async function savePiece(db: Db, s: Staff, id: string, d: { title: string; caption: string; slides: string[]; body: string; ok: readonly number[]; slug: string; treatment: string }) {
  canWrite(s);
  const p = await pieceOf(db, id), slug = d.slug.trim().toLowerCase() || null;
  if (!p) throw new Refused("پیدا نشد.");
  if (p.published_at) doctorOnly(s);
  if (slug && !/^[a-z0-9][a-z0-9-]{2,60}$/.test(slug)) throw new Refused("نشانی را با حروف انگلیسی، عدد و خط تیره بنویسید، مثل why-not-day-one.");
  if (d.treatment && !bySlug(d.treatment)) throw new Refused("درمان پیدا نشد.");
  await db.query("update clinic.pieces set title = $2, caption = $3, slides = $4, body = $5, doubts = $6, slug = $7, treatment = $8, updated_at = now() where id = $1",
    [id, d.title.trim().slice(0, 120), d.caption.trim().slice(0, 2200), JSON.stringify(d.slides.map((x) => x.trim()).filter(Boolean).slice(0, 10)), d.body.trim().slice(0, 9000), JSON.stringify(p.doubts.map((x, i) => ({ ...x, ok: d.ok.includes(i) }))), slug, d.treatment || null])
    .catch((e: { constraint?: string }) => { throw e.constraint === "pieces_slug_key" ? new Refused("این نشانی برای صفحه‌ی دیگری است.") : e; });
}
/** Only the doctor signs a page, and only when nothing in it is still in doubt. */
export async function publishPiece(db: Db, s: Staff, id: string, on: boolean) {
  doctorOnly(s);
  const p = await pieceOf(db, id);
  if (!p) throw new Refused("پیدا نشد.");
  if (on) {
    if (p.title.length < 5 || p.body.length < 200) throw new Refused("عنوان یا متن هنوز کوتاه است.");
    if (!p.slug) throw new Refused("نشانی صفحه را بنویسید.");
    if (p.doubts.some((x) => !x.ok)) throw new Refused("اول همه‌ی موارد «باید تأیید شود» را ببینید و علامت بزنید.");
  }
  await db.query("update clinic.pieces set published_at = case when $2 then coalesce(published_at, now()) end, signed_by = case when $2 then $3::uuid end, updated_at = now() where id = $1", [id, on, s.id]);
  await log(db, s.id, on ? "piece.publish" : "piece.withdraw", { detail: { slug: p.slug } });
}
/** Puts a published page on one of her own channels, once, with its link. */
export async function postPiece(db: Db, s: Staff, id: string, to: string) {
  doctorOnly(s);
  if (to !== "telegram" && to !== "bale") throw new Refused("پیدا نشد.");
  const p = await pieceOf(db, id), chat = (await channelsOf(db))[to];
  if (!p?.published_at || !p.slug) throw new Refused("اول صفحه را در سایت منتشر کنید.");
  if (!chat || !connected(to)) throw new Refused("اول کانال را در «تنظیمات، پیام‌های رسیده» وصل کنید.");
  if (p.posted[to]) throw new Refused("این نوشته قبلاً به کانال رفته است.");
  const why = await sendTo(db, to, chat, `${p.caption.trim() || p.title}\n\n${ORIGIN}/read/${p.slug}`);
  if (why) throw new Refused(`به کانال ${channelNames[to]} نرسید: ${refusedSaid(why)}. ربات باید در کانال مدیر باشد.`);
  await db.query("update clinic.pieces set posted = posted || jsonb_build_object($2::text, now()) where id = $1", [id, to]);
  await log(db, s.id, "piece.post", { detail: { slug: p.slug, to } });
}
export type Page = Pick<Saved, "id" | "title" | "body" | "treatment" | "updated_at"> & { slug: string; published_at: Date };
/** What the site shows. Read once for each page built. */
export const sitePieces = cache(async (): Promise<Page[]> => (hasDb() ? orElse("Could not read the articles", many<Page>(pool(), "select id, slug, title, body, treatment, published_at, updated_at from clinic.pieces where published_at is not null and slug is not null order by published_at desc limit 200"), []) : []));
/** Headings and paragraphs. Nothing in it is ever read as HTML. */
export const blocks = (body: string) => body.split(/\n+/).map((x) => x.trim()).filter(Boolean).map((x) => (x.startsWith("## ") ? { h: x.slice(3) } : { p: x }));
