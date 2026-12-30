/**
 * Gifts without plastic. Someone asks on the site or at the desk; money is taken only at the desk and only written down
 * here. From that moment there is a gift card with an address of its own: a page that opens on the chosen day for whoever
 * has the link. What the giver sees is the picture and the link, never whether or how it was used.
 */
import { designs } from "@/content/club";
import { isOfficeId, type OfficeId } from "@/content/practice";
import { mayWorkAt } from "./access";
import { billGift, clubRules, newGiftCard } from "./club";
import { isKey, mustBeOpen, newKey } from "./community";
import { addDays, longDay, today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { normalMobile, readEmail, tidyName, validName } from "./input";
import { moment } from "./mail";
import { notify } from "./notify";
import { ORIGIN } from "./origin";
import { openRecord } from "./patients";
import { Refused } from "./refused";
import { allow, log, type Staff } from "./staff";

export const GIFT = { least: 500_000, most: 100_000_000, days: 180, waits: 14 };
/** The hour at which a gift opens on its day. */
const OPENS = "09:00";
export type NewGift = { toman: number | null; design: string; for_name: string; from_name: string; words: string; send_on: string; to_email: string; buyer_name: string; buyer_mobile: string };
function read(x: NewGift, now: Date) {
  const plain = (t: string, max: number) => t.replace(/[<>]/g, " ").replace(/[ \t]+/g, " ").trim().slice(0, max), toman = x.toman ?? 0, buyer = tidyName(x.buyer_name), mobile = normalMobile(x.buyer_mobile), email = x.to_email.trim() ? readEmail(x.to_email) : null, day = today(now);
  if (toman < GIFT.least || toman > GIFT.most) throw new Refused(`مبلغ هدیه باید بین ${GIFT.least.toLocaleString("fa-IR")} و ${GIFT.most.toLocaleString("fa-IR")} تومان باشد.`);
  if (plain(x.for_name, 60).length < 2) throw new Refused("بنویسید هدیه برای کیست.");
  if (!validName(buyer)) throw new Refused("نام و نام خانوادگی خودتان را بنویسید.");
  if (!mobile) throw new Refused("شماره‌ی موبایل خودتان را کامل بنویسید، مثل ۰۹۱۲۱۲۳۴۵۶۷.");
  if (x.to_email.trim() && !email) throw new Refused("نشانی ایمیل درست نیست. می‌توانید خالی بگذارید و لینک را خودتان بفرستید.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.send_on) || x.send_on < day || x.send_on > addDays(day, GIFT.days)) throw new Refused("روز رسیدن هدیه را انتخاب کنید.");
  const words = x.words.replace(/[<>]/g, " ").trim().slice(0, 300);
  if (/https?:|www\.|\.(?:com|ir)\b|@/i.test(`${words} ${x.for_name} ${x.from_name}`)) throw new Refused("در متن هدیه لینک و نشانی ننویسید.");
  return { toman, design: designs.some((d) => d.id === x.design) ? x.design : designs[0].id, for_name: plain(x.for_name, 60), from_name: plain(x.from_name, 60), words, send_on: x.send_on, email, buyer, mobile };
}
/** Asked for on the site. Nothing is paid and nothing exists yet; the office phones, or the giver comes by. */
export async function askGift(db: Db, x: NewGift, visitor: string, now = new Date()): Promise<{ own: string }> {
  await mustBeOpen(db, "gifts");
  const g = read(x, now);
  if (!(await allow(db, `gift:${visitor}`, 20, 60)) || !(await allow(db, `gift-of:${g.mobile}`, 6, 1440))) throw new Refused("درخواست‌های زیادی رسیده است. کمی بعد دوباره امتحان کنید یا به مطب زنگ بزنید.");
  return transaction(db, async (c) => {
    // The same request again, because the answer to the first was lost.
    const was = await one<{ own: string }>(c, "select own from clinic.gifts where state = 'asked' and buyer_mobile = $1 and buyer_name = $2 and for_name = $3 and toman = $4 and send_on = $5 and created_at > now() - interval '15 minutes'", [g.mobile, g.buyer, g.for_name, g.toman, g.send_on]);
    if (was) return was;
    const { id, own } = await write(c, g);
    await notify(c, "gift.asked", { about: `gift:${id}`, facts: { toman: `${g.toman.toLocaleString("fa-IR")} تومان` } });
    return { own };
  });
}
const write = async (c: Q, g: ReturnType<typeof read>) => (await one<{ id: string; own: string }>(c, "insert into clinic.gifts (key, own, toman, design, for_name, from_name, words, send_on, to_email, buyer_name, buyer_mobile) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id, own", [newKey(), newKey(), g.toman, g.design, g.for_name, g.from_name, g.words, g.send_on, g.email, g.buyer, g.mobile]))!;

export type Gift = { id: string; key: string; own: string; state: "asked" | "paid" | "ended"; toman: number; design: string; for_name: string; from_name: string; words: string; send_on: string; to_email: string | null; buyer_name: string; buyer_mobile: string; office: OfficeId | null; paid_at: Date | null; created_at: Date; code: string | null; number: string | null; card: string | null };
const cols = "g.id, g.key, g.own, g.state, g.toman, g.design, g.for_name, g.from_name, g.words, g.send_on, g.to_email, g.buyer_name, g.buyer_mobile, g.office, g.paid_at, g.created_at, k.code, k.number, case when k.state = 'ended' and k.patient_id is null then 'blank' else k.state end as card";
const from = "from clinic.gifts g left join clinic.cards k on k.id = g.card_id";
/** For whoever works at the desk: what waits for its money, and what is on its way. */
export const giftsList = (q: Q, s: Staff) => many<Gift>(q, `select ${cols} ${from} where g.state <> 'ended' and (g.office is null or g.office = any($1)) and (g.state = 'asked' or g.paid_at > now() - interval '120 days') order by g.state = 'asked' desc, case when g.state = 'asked' then g.created_at end, g.send_on desc limit 200`, [s.offices]);
export const giftsWaiting = async (q: Q) => (await one<{ n: number }>(q, "select count(*)::int as n from clinic.gifts where state = 'asked'"))!.n;

/** The money was taken. The gift exists from now on, on the bill of whoever gives it. */
export async function payGift(db: Db, s: Staff, id: string, x: { office: string; method: string }, now = new Date()) {
  if (!isOfficeId(x.office)) throw new Refused("مطب را انتخاب کنید.");
  mayWorkAt(s, x.office);
  if (!["pos", "card", "cash"].includes(x.method)) throw new Refused("روش پرداخت را انتخاب کنید.");
  if (!(await clubRules(db)).on) throw new Refused("اول باشگاه را باز کنید. هدیه به شکل اعتبار باشگاه خرج می‌شود.");
  await transaction(db, async (c) => {
    if (s.role === "assistant" && (await one(c, "select 1 from clinic.closes where office = $1 and day = $2", [x.office, today(now)]))) throw new Refused("حساب امروز بسته شده است.");
    const g = isId(id) ? await one<{ state: string; toman: number; design: string; buyer_name: string; buyer_mobile: string; send_on: string; own: string; key: string; to_email: string | null; for_name: string; from_name: string }>(c, "select state, toman, design, buyer_name, buyer_mobile, send_on, own, key, to_email, for_name, from_name from clinic.gifts where id = $1 for update", [id]) : undefined;
    if (g?.state !== "asked") throw new Refused("این هدیه دیگر منتظر پرداخت نیست.");
    const buyer = (await one<{ id: string }>(c, "select id from clinic.patients where mobile = $1 and name = $2 order by created_at limit 1", [g.buyer_mobile, g.buyer_name]))?.id ?? (await openRecord(c, { name: g.buyer_name, mobile: g.buyer_mobile, office: x.office, by: s.id }));
    const card = await newGiftCard(c, s.id, g.design, g.toman);
    await billGift(c, s, { buyer, office: x.office, method: x.method, toman: g.toman, card: card.id });
    // A day that passed while it waited means today.
    const day = g.send_on < today(now) ? today(now) : g.send_on, at = moment(day, OPENS);
    await c.query("update clinic.gifts set state = 'paid', card_id = $2, buyer_id = $3, office = $4, paid_at = now(), paid_by = $5, send_on = $6, updated_at = now() where id = $1", [id, card.id, buyer, x.office, s.id, day]);
    await notify(c, "gift.ready", { to: { patient: buyer }, about: `gift:${id}`, href: `/gift/${g.own}`, facts: { day: longDay(day), link: `${ORIGIN}/gift/${g.own}` } }, now);
    if (g.to_email) await notify(c, "gift.arrived", { to: { email: g.to_email, name: g.for_name }, about: `gift:${id}`, at: at > now ? at : now, href: `/gift/${g.key}`, facts: { from: g.from_name || "یک نفر", link: `${ORIGIN}/gift/${g.key}` } }, now);
    await log(c, s.id, "gift.paid", { patient: buyer, detail: { toman: g.toman } });
  });
}
/** At the desk both happen in one press. */
export async function sellNow(db: Db, s: Staff, x: NewGift & { office: string; method: string }, now = new Date()): Promise<string> {
  await mustBeOpen(db, "gifts", "هدیه از راه دور خاموش است. در «تنظیمات، پرسش و دعوت» روشن می‌شود.");
  mayWorkAt(s, x.office);
  const { id, own } = await transaction(db, async (c) => write(c, read(x, now)));
  try { await payGift(db, s, id, x, now); } catch (e) { await db.query("delete from clinic.gifts where id = $1 and state = 'asked'", [id]); throw e; }
  return `${ORIGIN}/gift/${own}`;
}
export async function dropGift(db: Db, s: Staff, id: string) {
  if (!isId(id) || !(await one(db, "update clinic.gifts set state = 'ended', updated_at = now() where id = $1 and state = 'asked' and (office is null or office = any($2)) returning 1", [id, s.offices]))) throw new Refused("این هدیه پرداخت شده است. برای برگرداندن، پرداختش را در حساب خریدار خط بزنید.");
  await log(db, s.id, "gift.drop");
}

/* the two pages */
export type Seen = { side: "giver" | "taker"; state: "asked" | "paid" | "early" | "open" | "used" | "gone"; gift: Pick<Gift, "toman" | "design" | "for_name" | "from_name" | "words" | "send_on"> & { key: string; code: string | null; number: string | null } };
/** `early`: whoever it is for opened it before its day. They learn only that it is not time yet. */
export async function giftBy(q: Q, raw: string, now = new Date()): Promise<Seen | null> {
  const g = isKey(raw) ? await one<Gift>(q, `select ${cols} ${from} where g.key = $1 or g.own = $1`, [raw]) : undefined;
  if (!g) return null;
  const side = g.own === raw ? "giver" : "taker", gift = { toman: g.toman, design: g.design, for_name: g.for_name, from_name: g.from_name, words: g.words, send_on: g.send_on, key: g.key, code: g.code, number: g.number };
  // Paid and later crossed out: the card behind it ended without ever having been anyone's.
  const gone = g.state === "ended" || (g.state === "paid" && g.card !== "active" && g.card !== "ended");
  if (side === "giver") return { side, state: gone ? "gone" : g.state === "asked" ? "asked" : "paid", gift: { ...gift, code: null, number: null } };
  if (gone || g.state !== "paid") return null;
  // For the very day it was paid on, it is there at once, also late in the evening.
  if (now < moment(g.send_on, OPENS) && g.paid_at && g.send_on > today(g.paid_at)) return { side, state: "early", gift: { ...gift, toman: 0, words: "", from_name: "", code: null, number: null, key: "" } };
  return { side, state: g.card === "active" ? "open" : "used", gift };
}
/** What nobody paid for within two weeks is over, and the names on it go a month later. */
export async function forgetGifts(q: Q) {
  await q.query(`update clinic.gifts set state = 'ended', updated_at = now() where state = 'asked' and created_at < now() - interval '${GIFT.waits} days'`);
  await q.query("delete from clinic.gifts where state = 'ended' and card_id is null and updated_at < now() - interval '30 days'");
}
