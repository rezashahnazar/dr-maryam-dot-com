/**
 * What her published words look like when they are passed on: one link of their own, so that what sharing brings is counted
 * beside the page itself, and the words that stand in a story, a post or a message. A link is made when it is first opened.
 */
import { isId, many, one, type Q } from "./db";
import { sameId } from "./ids";
import { ORIGIN } from "./origin";
import { firstWords } from "./questions";

export type Kind = "piece" | "question";
const letter: Record<Kind, string> = { piece: "w", question: "q" };
/** The short address of a page. The same for everyone who shares it: it says which page, and nothing about who sent it. */
export const shortOf = (kind: Kind, id: string) => `${letter[kind]}-${id.slice(0, 8)}`;
export const shareLink = (kind: Kind, id: string) => `${ORIGIN}/r/${shortOf(kind, id)}`;
/** Whether a short address belongs to a page that people hand on, and not to a reel. */
export const isShared = (slug: string) => /^[wq]-[0-9a-f]{8}$/.test(slug);
export type Public = { kind: Kind; id: string; title: string; body: string; caption: string; path: string };
const pages = `select 'piece' as kind, id, title, body, caption, '/read/' || slug as path from clinic.pieces where published_at is not null and slug is not null union all select 'question', id, title, answer, coalesce(made ->> 'caption', ''), '/ask/' || slug from clinic.questions where published_at is not null and slug is not null`;
/** Something of hers that is on the site now, by "piece:<id>" or "question:<id>". */
export async function publicOf(q: Q, about: string): Promise<Public | undefined> {
  const [kind, id] = about.split(":");
  return isId(id) ? one<Public>(q, `select * from (${pages}) x where kind = $1 and id = $2`, [kind, id]) : undefined;
}
export async function sharedLink(q: Q, slug: string): Promise<{ id: string; target: string } | undefined> {
  const m = /^([wq])-([0-9a-f]{8})$/.exec(slug);
  if (!m) return;
  const p = await one<Public>(q, `select * from (${pages}) x where kind = $1 and id::text like $2 || '%' limit 1`, [m[1] === "w" ? "piece" : "question", m[2]]);
  if (!p) return;
  await q.query("insert into clinic.links (id, slug, title, channel, target, about) values ($1, $2, $3, 'other', $4, $5) on conflict do nothing", [sameId("link", slug), slug, `هم‌رسانی «${p.title}»`.slice(0, 80), p.path, `${p.kind}:${p.id}`]);
  return one<{ id: string; target: string }>(q, "select id, target from clinic.links where slug = $1 and active", [slug]);
}
export type Brought = { opens: number; asked: number };
/** What passing it on has brought: opened, and asked for a visit. */
export const broughtBy = async (q: Q, abouts: readonly string[]) => new Map((await many<Brought & { about: string }>(q, "select l.about, coalesce((select sum(opens) from clinic.link_days d where d.link_id = l.id), 0)::int as opens, (select count(*) from clinic.visits v where v.link_id = l.id)::int as asked from clinic.links l where l.about = any($1)", [abouts])).map((r) => [r.about, { opens: r.opens, asked: r.asked }]));

/** The words of a message, with room for the link. */
export function wordsFor(p: Pick<Public, "title" | "body" | "caption">, room = 700): string {
  if (p.caption.trim()) return p.caption.trim().slice(0, room);
  return `${p.title}\n\n${firstWords(p.body.replace(/^## .*$/gm, ""), room - p.title.length)}`;
}
/** What stands under the title in the picture: whole sentences, as many as there is room for. */
export function pictureLine(p: Pick<Public, "body">, room = 420) {
  const t = p.body.replace(/^## .*$/gm, "").replace(/\s+/g, " ").trim(), cut = t.slice(0, room), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("؟ "));
  return t.length <= room ? t : end > 60 ? cut.slice(0, end + 1) : firstWords(t, room);
}
