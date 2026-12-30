/**
 * Something the assistant wants done, turned into a card a person can press. Nothing here changes anything by itself: a
 * card is what would happen, in full names and days in words. When it is pressed, the same lines are made again from what
 * is true at that moment, and it runs only if they have not changed.
 */
import { cardWhy } from "@/content/assistant";
import { offices } from "@/content/practice";
import { mayOpen } from "./access";
import { doAs } from "./agents";
import { returnKind } from "./care";
import { faDigits, longDay, today } from "./days";
import { isId, one, type Db } from "./db";
import { channels } from "./inbox";
import { mayTellPatient } from "./model";
import { expenseKinds, methodName, periods } from "./money";
import { patientOf } from "./patients";
import { Refused } from "./refused";
import { wrongWith } from "./schema-check";
import type { Staff } from "./staff";
import { dayIn, toolsHere, type Tool } from "./tools";
import { visitOf } from "./visits";
import { alarmIn, alarmText } from "./warning";

export type Prepared = { tool: string; title: string; input: Record<string, unknown>; lines: [string, string][]; danger: boolean; /** The person, visit or thing it is about, so a newer card can take the place of an older one. */ about: string };
/** What the model got wrong in the way it asked, in words it can use to put it right. */
export class BadCall extends Error {}

const label: Record<string, string> = { how: "راه آشنایی", title: "عنوان", topic: "موضوع", name: "نام", mobile: "موبایل", email: "ایمیل", office: "مطب", day: "روز", from: "از", to: "تا", time: "ساعت", toman: "مبلغ", method: "روش", label: "شرح", note: "یادداشت", text: "متن", why: "دلیل", kind: "نوع", need: "با", news: "خبر می‌خواهد", friend: "معرف", birthday: "تولد", birth_year: "سال تولد", how: "نتیجه", pos: "کارت‌خوان", card: "کارت به کارت", cash: "نقد", every: "تکرار", card_number: "شماره‌ی کارت", title: "عنوان", slug: "نشانی کوتاه", channel: "کانال", target: "صفحه‌ی مقصد" };
const words: Record<string, Record<string, string>> = {
  method: methodName, kind: expenseKinds, every: periods, channel: { ...channels, other: "دیگر" }, need: { doctor: "پزشک", assistant: "دستیار" }, how: { done: "انجام شد", dropped: "لازم نیست", later: "به روز دیگری برود" },
  to: { confirmed: "قطعی", arrived: "آمد", done: "ویزیت تمام شد", missed: "نیامد", doctor: "پزشک", assistant: "دستیار" },
};
const DAYS = ["day", "from", "to", "until", "expires"], MONEY = ["toman", "pos", "card", "cash"], QUIET = ["again", "even_if_taken"];
const toman = (n: unknown) => `${Number(n).toLocaleString("fa-IR")} تومان`;
/** The thing a number in the input points to, by name. Everything here is looked up as this person, so nobody else's shows. */
async function named(db: Db, s: Staff, k: string, id: string): Promise<[string, string] | null> {
  const gone = () => new Refused("پیدا نشد. شاید همین حالا بسته یا حذف شده است.");
  if (k === "patient_id") { await mayOpen(db, s, id); return ["بیمار", (await patientOf(db, id))!.name]; }
  if (k === "visit_id") { const v = await visitOf(db, s, id); if (!v) throw gone(); return ["نوبت", `${v.name}، ${longDay(v.day)}${v.clock ? `، ${faDigits(v.clock)}` : ""}، ${offices[v.office].name}`]; }
  if (k === "return_id") { const r = await one<{ name: string; kind: "review"; due: string }>(db, "select p.name, r.kind, r.due from clinic.returns r join clinic.patients p on p.id = r.patient_id where r.id = $1 and r.status = 'open' and r.office = any($2)", [id, s.offices]); if (!r) throw gone(); return ["پیگیری", `${r.name}، ${returnKind[r.kind]}، ${longDay(r.due)}`]; }
  if (k === "message_id") { const m = await one<{ who: string; channel: "email"; body: string }>(db, "select who, channel, body from clinic.messages where id = $1 and status = 'open' and (office is null or office = any($2))", [id, s.offices]); if (!m) throw gone(); return ["پیام", `${m.who}، ${channels[m.channel]}\n${m.body.slice(0, 200)}`]; }
  if (k === "wait_id") { const w = await one<{ name: string; office: "karaj" }>(db, "select name, office from clinic.waitlist where id = $1 and office = any($2)", [id, s.offices]); if (!w) throw gone(); return ["بیرون از فهرست", `${w.name}، ${offices[w.office].name}`]; }
  if (k === "checkin_id") { const c = await one<{ name: string; patient: string; body: string | null }>(db, "select p.name, p.id as patient, c.body from clinic.checkins c join clinic.patients p on p.id = c.patient_id where c.id = $1", [id]); if (!c) throw gone(); await mayOpen(db, s, c.patient); return ["خبر", `${c.name}${c.body ? `\n${c.body.slice(0, 200)}` : ""}`]; }
  if (k === "campaign_id") { const c = await one<{ name: string }>(db, "select name from clinic.campaigns where id = $1", [id]); if (!c) throw gone(); return ["کمپین", c.name]; }
  return null;
}
async function linesOf(db: Db, s: Staff, t: Tool, input: Record<string, unknown>): Promise<[string, string][]> {
  const own = t.say ?? t.card;
  if (own) return own({ db, s }, input as never);
  const out: [string, string][] = [];
  for (const k of ["patient_id", "visit_id", "return_id", "message_id", "wait_id", "checkin_id", "campaign_id"]) if (isId(input[k])) { const l = await named(db, s, k, input[k]); if (l && !(k === "visit_id" && input.patient_id)) out.push(l); }
  // Where a visit goes is read together, as people say it.
  if (t.name === "change_visit") return [...out, ["جابه‌جا شود به", `${longDay(String(input.day))}، ${faDigits(String(input.time))}`]];
  // In the order the tool lists them: a card is written twice, and both have to read the same.
  for (const k of Object.keys(t.input.properties)) {
    const v = input[k];
    if (/_id$/.test(k) || QUIET.includes(k) || v === undefined) continue;
    const text = String(v), said = words[k]?.[text];
    out.push([k === "to" && t.name === "visit_step" ? "وضعیت" : k === "to" && said ? "سپرده شود به" : label[k] ?? "جزئیات", said ?? (k === "office" ? offices[text as "karaj"].name : DAYS.includes(k) && /^\d{4}-\d\d-\d\d$/.test(text) ? longDay(text) : MONEY.includes(k) ? toman(v) : typeof v === "boolean" ? (v ? "بله" : "نه") : k === "slug" || k === "target" ? text : faDigits(text))]);
  }
  return out;
}

/** Reads what the model asked for as this person, and writes the card. Throws BadCall for the model to correct, Refused for what cannot be. */
export async function prepare(db: Db, s: Staff, name: string, raw: Record<string, unknown>): Promise<Prepared> {
  const t = toolsHere(s).find((x) => x.name === name && x.kind !== "read");
  if (!t) throw new Refused(cardWhy.mine);
  const input = Object.fromEntries(Object.entries(raw).filter(([k, v]) => v !== null && v !== undefined && v !== "" && !QUIET.includes(k)));
  const bad = wrongWith(t.input, input);
  if (bad) throw new BadCall(bad);
  for (const k of DAYS) if (typeof input[k] === "string" && t.input.properties[k]?.maxLength === 20) input[k] = dayIn(input[k]);
  if (name === "reply_message") await fitToSend(db, s, input);
  const known = await t.ready?.({ db, s }, input as never), lines = await linesOf(db, s, t, input);
  // Shown, and then allowed: the desk sometimes does this on purpose.
  if (known?.taken) { lines.push(["هم‌زمان با", `${known.taken.name}، ${faDigits(known.taken.clock)}`]); input.even_if_taken = true; }
  if (known?.twice) { lines.push(["توجه", "همین مبلغ چند دقیقه پیش یک بار ثبت شده است"]); input.again = true; }
  const about = ["visit_id", "message_id", "return_id", "line_id", "batch_id", "campaign_id", "article_id", "checkin_id", "patient_id", "payment_id", "name", "office"].map((k) => input[k]).find(Boolean) ?? "";
  return { tool: name, title: t.title, input, lines, danger: t.kind === "ask", about: `${name} ${String(about)}` };
}
/** What is written to a patient may hold no promise, dose or comfort, and a warning sign is answered only with the fixed words. */
async function fitToSend(db: Db, s: Staff, x: Record<string, unknown>) {
  const m = isId(x.message_id) ? await one<{ body: string }>(db, "select body from clinic.messages where id = $1 and (office is null or office = any($2))", [x.message_id, s.offices]) : undefined, sign = m && alarmIn(m.body), text = String(x.text);
  if (sign && !text.includes(alarmText(sign))) throw new BadCall(`This message describes a warning sign. The only answer that may go out is this one, word for word: ${alarmText(sign)}`);
  if (!sign && !mayTellPatient(text)) throw new BadCall("The answer sounds like comfort, a promise, a diagnosis or a medicine. Say only that the doctor has to see them, or hand the message to the doctor.");
}

export type Done = { said: string; href?: string; refresh: boolean };
const PAST: Record<string, string> = { book_visit: "نوبت ثبت شد.", change_visit: "نوبت جابه‌جا شد.", cancel_visit: "نوبت لغو شد.", add_payment: "پرداخت ثبت شد.", add_charge: "هزینه به حساب بیمار اضافه شد.", add_return: "پیگیری ثبت شد.", add_expense: "هزینه‌ی مطب ثبت شد.", add_patient: "پرونده باز شد.", reply_message: "پاسخ فرستاده شد.", hand_message: "پیام سپرده شد.", close_message: "پیام بسته شد.", add_message: "پیام ثبت شد.", join_club: "عضو باشگاه شد.", give_credit: "اعتبار داده شد.", add_day_off: "تعطیلی ثبت شد.", close_day: "حساب روز بسته شد.", add_note: "در پرونده ثبت شد.", add_treatment: "درمان ثبت شد.", write_plan: "برنامه در صفحه‌ی بیمار است.", cross_out: "خط خورد.", give_discount: "تخفیف ثبت شد.", refund_payment: "برگشت پول ثبت شد.", add_bill_item: "به صورت‌حساب اضافه شد.", take_payment: "پرداخت ثبت شد.", make_instalments: "قسط‌ها ثبت شد.", move_cash: "جابه‌جایی ثبت شد.", match_bank_line: "کنار هم گذاشته شد.", set_money_goals: "ذخیره شد.", close_month: "ماه بسته شد." };
const PLACE: Partial<Record<Tool["area"], string>> = { messages: "/clinic/messages", money: "/clinic/money", club: "/clinic/club", growth: "/clinic/growth?view=letters", settings: "/clinic/settings" };
/** Runs what was shown, for the person who pressed the button, if it still is what was shown. */
export async function carryOut(db: Db, s: Staff, x: { tool: string; input: Record<string, unknown>; lines: [string, string][] }, through: string): Promise<Done> {
  const now = await prepare(db, s, x.tool, x.input).catch((e) => { throw e instanceof BadCall ? new Refused(cardWhy.changed) : e; });
  if (JSON.stringify(now.lines) !== JSON.stringify(x.lines)) throw new Refused(cardWhy.changed);
  const t = toolsHere(s).find((y) => y.name === x.tool)!;
  const out = (await doAs(db, s, t, now.input, through).catch((e) => { throw e instanceof Refused && !/[آ-ی]/.test(e.message) ? new Refused(cardWhy.failed) : e; })) as { booked?: { day: string }; visit?: { day: string }; patient_id?: string; refresh?: boolean } | undefined;
  const day = out?.booked?.day ?? out?.visit?.day, who = now.input.patient_id ?? out?.patient_id;
  // Above this person's share it is a request and not yet done, and it is said so.
  return { said: (out as { waits_for_the_doctor?: boolean } | undefined)?.waits_for_the_doctor ? "از حد شما بیشتر است. بعد از تأیید پزشک ثبت می‌شود." : PAST[t.name] ?? `${t.title}: انجام شد.`, refresh: out?.refresh ?? false, href: day ? (day === today() ? "/clinic" : `/clinic/calendar?day=${day}`) : who ? `/clinic/patients/${String(who)}` : PLACE[t.area] };
}
