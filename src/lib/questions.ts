/**
 * "Ask Dr. Maryam": anyone may ask on the site, nobody sees it until she has answered and signed, and what is then
 * published says nothing about who asked. The order never changes: a warning sign leads to the phone and is not kept;
 * names, numbers, addresses and links are taken out; an answer that is already there is offered first; and only then does
 * the question wait for her, together with everyone else who asked the same.
 */
import { cache } from "react";
import { isTopic, topicOf, topics, type Topic } from "@/content/community";
import { treatmentsIn } from "@/content/lexicon";
import { bySlug } from "@/content/treatments";
import { doctorOnly } from "./access";
import { draftOf, mayDraft, shapeNames, shapeOf, type Shape, type Source } from "./asked-ai";
import { bared, isRude } from "./bare";
import { isOpen, mustBeOpen } from "./community";
import { faDigits } from "./days";
import { hasDb, isId, many, one, pool, transaction, type Db, type Q } from "./db";
import { readEmail } from "./input";
import { mailOn } from "./mail";
import { clinicalOn, demo } from "./mode";
import { aiOn, decide, nearest } from "./model";
import { note } from "./note";
import { notify, settle } from "./notify";
import { ORIGIN } from "./origin";
import type { Doubt } from "./pieces";
import { Refused } from "./refused";
import { worry, worryText } from "./second";
import { orElse } from "./soon";
import { allow, giveBack, log, type Staff } from "./staff";
import { alarmIn, alarmText, flat } from "./warning";

/* asking */
/** From one place in an hour, and from everywhere in a day. More than that is not people with questions. */
export const LIMIT = { here: 6, day: 150 };
/** An address stands beside someone's own words only where health records may be kept. Elsewhere the question goes without one. */
export const takesEmail = () => clinicalOn() && (mailOn() || demo());
export type Like = { title: string; line: string; href: string };
export type Took = { kind: "warning"; text: string } | { kind: "like"; like: Like } | { kind: "saved"; mail: boolean };
export const warnIn = (raw: string) => { const a = alarmIn(raw); return a ? alarmText(a) : null; };

const EMPTY = new Set("از به با در که را رو و یا تا بر برای این ان است هست می شود کنم کند ایا چرا چطور چه چقدر چند من ما شما ام ای یک هم اگر پس بعد قبل خوب خیلی دکتر سلام ممنون لطفا سوال هستم دارم دارد باید میشه کنید کرد شد های ها ی".split(" "));
const stem = (w: string) => w.replace(/(?:هایم|هایش|هایی|های|هام|هاش|ها|مان|تان|شان|ترین|تر|ام|ات|اش|ی|م|ش|ه)$/u, (m) => (w.length - m.length >= 3 ? "" : m));
const keys = (t: string) => new Set(flat(t).replace(/(?<=^| )ن?می (?=\p{L})/gu, "").split(" ").filter((w) => w.length > 1 && !EMPTY.has(w)).map(stem));
/** How much two questions share, from 0 to 1. Two that name different treatments are never the same. */
export function closeness(a: string, b: string): number {
  const x = keys(a), y = keys(b), ta = treatmentsIn(flat(a)), tb = treatmentsIn(flat(b));
  if (!x.size || !y.size || (ta.length && tb.length && !ta.some((t) => tb.includes(t)))) return 0;
  const both = [...x].filter((w) => y.has(w)).length;
  return (2 * both) / (x.size + y.size);
}
const LIKE = 0.5, SAME = 0.72;
/** An answer that is already on the site and may be what they came for. */
export async function answeredLike(text: string): Promise<Like | null> {
  const all = await siteAnswers();
  if (!all.length) return null;
  const near = all.map((a) => ({ a, n: closeness(text, a.title) })).sort((p, q) => q.n - p.n);
  let best = near[0]!.n >= LIKE ? near[0]!.a : null;
  // Other words for the same thing: a model may choose among the nearest, and only says yes or no.
  if (!best && aiOn()) {
    const at = await nearest("near", text, all.map((a) => `${a.title} ${a.answer.slice(0, 300)}`), 3).catch(() => null), few = at ? at.map((i) => all[i]!) : near.filter((x) => x.n > 0.2).slice(0, 3).map((x) => x.a);
    for (const a of few.slice(0, 2)) { const got = await decide("same", `<asked>${text}</asked>\n<answered>${a.title}\n${a.answer.slice(0, 600)}</answered>`, { same: { type: "noul", instructions: "Both are Persian. Would the published answer satisfy the person who asked the first question?" } }).catch(() => null); if (got && got.same.sure >= 0.75) { best = a; break; } }
  }
  return best && { title: best.title, line: firstWords(best.answer), href: `/ask/${best.slug}` };
}
export const firstWords = (t: string, room = 150) => { const s = t.replace(/\s+/g, " ").trim(); return s.length <= room ? s : `${s.slice(0, s.lastIndexOf(" ", room)).replace(/[،؛:.]$/, "")}…`; };

const mayLeave = (raw: string) => { if (!raw.trim()) return null; const e = readEmail(raw); if (!e) throw new Refused("نشانی ایمیل درست نیست."); return e; };
/** `visitor` is the mark of the place it came from. `sure`: they saw the answer that was offered, and ask all the same. */
export async function askDoctor(db: Db, x: { body: string; email?: string; sure?: boolean; visitor: string }): Promise<Took> {
  const alarm = warnIn(x.body);
  if (alarm) return { kind: "warning", text: alarm };
  await mustBeOpen(db, "ask", "این بخش الان باز نیست. سؤالتان را تلفنی از مطب بپرسید.");
  const raw = x.body.trim().slice(0, 700), email = takesEmail() ? mayLeave(x.email ?? "") : null, { text, links } = bared(raw);
  if (raw.length < 10) throw new Refused("سؤالتان را کمی کامل‌تر بنویسید.");
  if (links > 1 || (links && text.length < 25)) throw new Refused("لینک و نشانی را بردارید و فقط سؤالتان را بنویسید.");
  if (text.length < 10 || !/\p{L}{2}/u.test(text)) throw new Refused("سؤالتان را بدون نام و شماره، کمی کامل‌تر بنویسید.");
  const here = `question:${x.visitor}`;
  if (!(await allow(db, here, LIMIT.here, 60)) || !(await allow(db, "question", LIMIT.day, 1440))) throw new Refused("امروز سؤال‌های زیادی رسیده است. فردا دوباره بپرسید یا به مطب زنگ بزنید.");
  const [second, like] = await Promise.all([aiOn() ? worry(text) : null, x.sure ? null : answeredLike(text)]);
  // Here even a hint is enough: nobody will read this for days, and nobody knows whom to call.
  if (second) { await giveBack(db, here); return { kind: "warning", text: worryText(second) }; }
  // Showing an answer is no question yet.
  if (like) { await giveBack(db, here); return { kind: "like", like }; }
  await keep(db, text, email);
  return { kind: "saved", mail: Boolean(email) };
}
async function keep(db: Db, text: string, email: string | null) {
  const t = flat(text), rude = isRude(t), about = treatmentsIn(t)[0] ?? null, topic = about ? topicOf(about) : await topicBy(text);
  await transaction(db, async (c) => {
    // Two that ask the same at the same moment are still one question, asked twice.
    await c.query("select pg_advisory_xact_lock(hashtext('questions'))");
    const open = rude ? [] : await many<{ id: string; body: string }>(c, "select id, body from clinic.questions where state = 'new' order by created_at desc limit 300"), same = open.map((o) => ({ ...o, n: closeness(text, o.body) })).sort((p, q) => q.n - p.n)[0];
    const twin = same && same.n >= SAME ? same.id : null;
    const { id } = (await one<{ id: string }>(c, "insert into clinic.questions (body, topic, treatment, state, same_as) values ($1, $2, $3, $4, $5) returning id", [text.slice(0, 780), topic, about, rude ? "aside" : twin ? "joined" : "new", twin]))!;
    if (rude) return;
    if (twin) await c.query("update clinic.questions set asks = asks + 1, updated_at = now() where id = $1", [twin]);
    if (email) await c.query("insert into clinic.askers (question_id, email) values ($1, $2) on conflict do nothing", [twin ?? id, email]);
    if (!twin) await notify(c, "question.new", { about: `question:${id}`, facts: { what: topics[topic].name } });
  });
}
/** Only for what the word list does not know. Unsure means the widest subject. */
async function topicBy(text: string): Promise<Topic> {
  if (/(?:^| )مو(?:ها|هام|ی|یم|م)?(?= |$)|ابرو|ریش/u.test(flat(text))) return "hair";
  const got = aiOn() ? (await decide("topic", text, { topic: { type: "choice", instructions: "A person asks a dermatologist in Iran this question, in Persian. Which subject is it about?", criteria: { acne: "Acne, pimples or acne scars", hair: "Hair, hair loss, eyebrows", filler: "Filler, gel, volume, lips, collagen stimulators", botox: "Botox, wrinkles of movement, sweating", laser: "Laser, moles, skin tags", spots: "Dark spots, melasma, pigmentation", skin: "Skin care, dryness, or anything else" } } }).catch(() => null))?.topic : null;
  return got?.choice && isTopic(got.choice) && got.sure >= 0.5 ? got.choice : "skin";
}

/* the list in the clinic */
export type Question = { id: string; body: string; topic: Topic; treatment: string | null; state: "new" | "answered" | "aside" | "joined"; asks: number; title: string; answer: string; slug: string | null; drafted: boolean; doubts: Doubt[]; made: Partial<Record<Shape, string>>; published_at: Date | null; created_at: Date; updated_at: Date; others: string[]; hears: number };
const cols = "q.id, q.body, q.topic, q.treatment, q.state, q.asks, q.title, q.answer, q.slug, q.drafted, q.doubts, q.made, q.published_at, q.created_at, q.updated_at, coalesce((select array_agg(j.body order by j.created_at desc) from (select body, created_at from clinic.questions where same_as = q.id order by created_at desc limit 5) j), '{}') as others, (select count(*)::int from clinic.askers a where a.question_id = q.id) as hears";
const mayRead = (s: Staff) => { if (s.role === "assistant") doctorOnly(s); };
export async function questionsIn(q: Q, s: Staff, state: "new" | "answered" | "aside" = "new") { mayRead(s); return many<Question>(q, `select ${cols} from clinic.questions q where q.state = $1 order by ${state === "new" ? "q.asks desc, q.created_at" : "coalesce(q.published_at, q.updated_at) desc"} limit 200`, [state]); }
export async function questionOf(q: Q, s: Staff, id: string) { mayRead(s); return isId(id) ? one<Question>(q, `select ${cols} from clinic.questions q where q.id = $1`, [id]) : undefined; }
/** The subjects that wait, those with the most people first. */
export const byTopic = (list: readonly Question[]) => {
  const by = new Map<Topic, Question[]>();
  for (const x of list) { const t = isTopic(x.topic) ? x.topic : "skin"; by.set(t, [...(by.get(t) ?? []), x]); }
  return [...by].map(([topic, all]) => ({ topic, name: topics[topic].name, asks: all.reduce((n, x) => n + x.asks, 0), all })).sort((a, b) => b.asks - a.asks);
};
export const waitingQuestions = async (q: Q) => (await one<{ n: number }>(q, "select count(*)::int as n from clinic.questions where state = 'new'"))!.n;

/** Everything of hers that is already published and near to this question. */
async function hersFor(question: string): Promise<Source[]> {
  const { approvedPages } = await import("./guide"), all = (await approvedPages()).filter((p) => !/^(?:price|office)-/.test(p.id));
  const about = treatmentsIn(flat(question)) as string[], at = await nearest("near", question, all.map((p) => `${p.title}: ${p.text.slice(0, 1000)}`), 6).catch(() => null);
  const few = at ? at.map((i) => all[i]!) : [...all].map((p) => ({ p, n: closeness(question, `${p.title} ${p.text.slice(0, 400)}`) + (about.includes(p.id) ? 1 : 0) })).sort((a, b) => b.n - a.n).slice(0, 6).map((x) => x.p);
  return few.map((p) => ({ title: p.title, text: p.text }));
}
export async function draftQuestion(db: Db, s: Staff, id: string) {
  mayDraft(s);
  const x = await questionOf(db, s, id);
  if (!x || x.state !== "new") throw new Refused("این پرسش دیگر منتظر پاسخ نیست.");
  const d = await draftOf(db, x.body, await hersFor(x.body));
  const slug = d.slug && !(await one(db, "select 1 from clinic.questions where slug = $1 and id <> $2", [d.slug, id])) ? d.slug : null;
  await db.query("update clinic.questions set title = $2, answer = $3, slug = coalesce($4, slug), doubts = $5, drafted = true, updated_at = now() where id = $1 and state = 'new'", [id, d.title, d.answer, slug, JSON.stringify(d.doubts.map((text) => ({ text, ok: false })))]);
}
export type Edit = { title: string; answer: string; topic: string; treatment: string; slug: string; ok: readonly number[] };
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789", tail = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");
export async function saveAnswer(db: Db, s: Staff, id: string, e: Edit) {
  mayRead(s);
  const x = await questionOf(db, s, id), slug = e.slug.trim().toLowerCase();
  if (!x || x.state === "joined") throw new Refused("پیدا نشد.");
  if (x.published_at) doctorOnly(s);
  if (slug && !/^[a-z0-9][a-z0-9-]{2,60}$/.test(slug)) throw new Refused("نشانی را با حروف انگلیسی، عدد و خط تیره بنویسید، یا خالی بگذارید.");
  if (!isTopic(e.topic) || (e.treatment && !bySlug(e.treatment))) throw new Refused("موضوع را انتخاب کنید.");
  const title = e.title.trim().slice(0, 160), answer = e.answer.trim().slice(0, 6000);
  await db.query("update clinic.questions set title = $2, answer = $3, topic = $4, treatment = $5, slug = $6, doubts = $7, drafted = drafted and title = $2 and answer = $3, updated_at = now() where id = $1",
    [id, title, answer, e.topic, e.treatment || null, slug || x.slug || `${e.treatment || e.topic}-${tail()}`, JSON.stringify(x.doubts.map((d, i) => ({ ...d, ok: e.ok.includes(i) })))])
    .catch((err: { constraint?: string }) => { throw err.constraint === "questions_slug_key" ? new Refused("این نشانی برای پاسخ دیگری است.") : err; });
}
/** Only she signs. Nothing about one person may be left in the words, and nothing may still be in doubt. */
export async function publishAnswer(db: Db, s: Staff, id: string, on: boolean) {
  doctorOnly(s);
  await transaction(db, async (c) => {
    const x = isId(id) ? await one<Pick<Question, "id" | "title" | "answer" | "slug" | "doubts" | "published_at" | "state">>(c, "select id, title, answer, slug, doubts, published_at, state from clinic.questions where id = $1 and state <> 'joined' for update", [id]) : undefined;
    if (!x) throw new Refused("پیدا نشد.");
    if (on) {
      if (x.title.length < 8) throw new Refused("پرسش را به شکلی که همه بخوانند بنویسید.");
      if (x.answer.length < 40) throw new Refused("پاسخ هنوز کوتاه است.");
      if (bared(x.title).less) throw new Refused("در خود پرسش نام، شماره، نشانی یا لینک مانده است. آن را بردارید.");
      if (x.doubts.some((d) => !d.ok)) throw new Refused("اول همه‌ی موارد «باید تأیید شود» را ببینید و علامت بزنید.");
    }
    await c.query("update clinic.questions set state = case when $2 then 'answered' else 'new' end, drafted = false, published_at = case when $2 then coalesce(published_at, now()) end, signed_by = case when $2 then $3::uuid end, updated_at = now() where id = $1", [id, on, s.id]);
    if (on) await tellAskers(c, id, x.slug!); else await settle(c, `question:${id}`, "stopped");
    await log(c, s.id, on ? "question.publish" : "question.withdraw", { detail: { slug: x.slug } });
  });
}
/** Each once, and then the address is gone. Where no letter can go, it waits for the day one can. */
async function tellAskers(q: Q, id: string, slug: string) {
  for (const a of await many<{ id: string; email: string }>(q, "select id, email from clinic.askers where question_id = $1", [id])) {
    const t = await notify(q, "question.answered", { to: { email: a.email }, key: `question:${id}`, facts: { link: `${ORIGIN}/ask/${slug}` } });
    if (t.went || t.again || t.not?.email === "bounced") await q.query("delete from clinic.askers where id = $1", [a.id]);
  }
}
/** Not for an answer: rude, an advertisement, or about one person's own treatment. Nobody is told, and it can be brought back. */
export async function setAside(db: Db, s: Staff, id: string, aside: boolean) {
  mayRead(s);
  const row = isId(id) ? await one(db, "update clinic.questions set state = $2, updated_at = now() where id = $1 and state = $3 returning 1", [id, aside ? "aside" : "new", aside ? "new" : "aside"]) : undefined;
  if (!row) throw new Refused("وضعیت این پرسش عوض شده است. صفحه را تازه کنید.");
  await log(db, s.id, aside ? "question.aside" : "question.back");
}
/** Two that ask the same are answered once. */
export async function joinQuestions(db: Db, s: Staff, id: string, into: string) {
  mayRead(s);
  await transaction(db, async (c) => {
    const rows = isId(id) && isId(into) && id !== into ? await many<{ id: string; asks: number }>(c, "select id, asks from clinic.questions where id = any($1) and state = 'new' order by id for update", [[id, into]]) : [];
    if (rows.length !== 2) throw new Refused("یکی از این دو پرسش دیگر منتظر پاسخ نیست.");
    await c.query("update clinic.questions set asks = asks + $2, updated_at = now() where id = $1", [into, rows.find((r) => r.id === id)!.asks]);
    await c.query("update clinic.questions set same_as = $2 where same_as = $1", [id, into]);
    await c.query("insert into clinic.askers (question_id, email) select $2, email from clinic.askers where question_id = $1 on conflict do nothing", [id, into]);
    await c.query("delete from clinic.askers where question_id = $1", [id]);
    await c.query("update clinic.questions set state = 'joined', same_as = $2, updated_at = now() where id = $1", [id, into]);
  });
}
/** One press on a signed answer: the words of a reel, or a caption. Kept beside it, so nothing is written twice. */
export async function turnInto(db: Db, s: Staff, id: string, shape: string) {
  mayDraft(s);
  if (!Object.hasOwn(shapeNames, shape)) throw new Refused("پیدا نشد.");
  const x = await questionOf(db, s, id);
  if (!x?.published_at) throw new Refused("اول پاسخ را امضا و منتشر کنید.");
  const got = await shapeOf(db, shape as Shape, x.title, x.answer);
  await db.query("update clinic.questions set made = made || jsonb_build_object($2::text, $3::text) where id = $1", [id, shape, got.text]);
  return got;
}
/** What nobody will answer any more does not stay: rude ones a month, joined ones and questions without an answer a year. */
export async function forgetQuestions(q: Q) {
  await q.query("delete from clinic.questions where (state = 'aside' and updated_at < now() - interval '30 days') or (state in ('joined', 'new') and published_at is null and answer = '' and updated_at < now() - interval '365 days')");
  await q.query("delete from clinic.askers where at < now() - interval '180 days'");
}

/* the site */
export type Answered = { id: string; title: string; answer: string; slug: string; topic: Topic; treatment: string | null; published_at: Date; updated_at: Date };
export const siteAnswers = cache(async (): Promise<Answered[]> => (hasDb() ? orElse("Could not read the answers", many<Answered>(pool(), "select id, title, answer, slug, topic, treatment, published_at, updated_at from clinic.questions where published_at is not null and slug is not null order by published_at desc limit 500"), []) : []));
/** The page exists as soon as someone may ask, or something is answered. */
export const askPage = cache(async () => { const all = await siteAnswers(), open = hasDb() ? await isOpen(pool(), "ask").catch((e) => (note("Could not read whether questions are open", e), false)) : false; return { all, open, shown: open || all.length > 0 }; });
export const askCount = (n: number) => (n > 1 ? `${faDigits(n)} نفر` : "");
