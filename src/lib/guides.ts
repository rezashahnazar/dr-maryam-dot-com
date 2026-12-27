/** Who is shown what, what they have finished, and the first steps that are still to be done here. */
import { officeIds } from "@/content/practice";
import { guideOf, guides, type Guide } from "@/content/guides";
import { many, one, type Db, type Q } from "./db";
import { clinicalOn } from "./mode";
import { aiOn } from "./model";
import { mailOn } from "./mail";
import { hoursOf, onlineOn } from "./schedule";
import { offices } from "@/content/practice";
import type { Staff } from "./staff";

export type Shown = { welcomed?: string; hidden?: boolean; done?: Record<string, string> };
export const shownTo = async (q: Q, s: Staff): Promise<Shown> => (await one<{ guides: Shown }>(q, "select guides from clinic.staff where id = $1", [s.id]))?.guides ?? {};
export type Note = { welcomed?: true; hidden?: boolean; done?: string };
/** Only what is known is kept, whatever a browser sends. */
export async function noteShown(db: Db, s: Staff, n: Note) {
  const add: Shown = { ...(n.welcomed && { welcomed: new Date().toISOString() }), ...(typeof n.hidden === "boolean" && { hidden: n.hidden }) };
  if (n.done && !guideOf(n.done)) delete n.done;
  await db.query("update clinic.staff set guides = guides || $2::jsonb || case when $3::text is null then '{}'::jsonb else jsonb_build_object('done', coalesce(guides->'done', '{}'::jsonb) || jsonb_build_object($3::text, now())) end where id = $1", [s.id, JSON.stringify(add), n.done ?? null]);
}

/** The guides that fit this person and what is switched on, with real addresses in them. */
export async function guidesFor(q: Q, s: Staff): Promise<Guide[]> {
  const on = { clinical: clinicalOn(), ai: aiOn(), mail: mailOn() };
  const fit = guides.filter((g) => (!g.roles || g.roles.includes(s.role)) && (!g.needs || on[g.needs]));
  const p = s.role !== "admin" ? await one<{ id: string }>(q, "select patient_id as id from clinic.visits where patient_id is not null and office = any($1) order by updated_at desc limit 1", [s.offices]) : undefined;
  const card = await one<{ code: string }>(q, "select code from clinic.cards where kind = 'member' and state = 'blank' order by number limit 1");
  const camp = s.role === "assistant" ? undefined : await one<{ id: string }>(q, "select id from clinic.campaigns where state = 'draft' order by updated_at desc limit 1");
  const real: Record<string, string> = { "{campaign}": camp ? `/clinic/campaigns?id=${camp.id}` : "/clinic/campaigns", "{patient}": p ? `/clinic/patients/${p.id}` : "/clinic/patients", "{card}": card ? `/clinic/card/${card.code}` : "/clinic/club?view=cards" };
  return fit.map((g) => ({ ...g, steps: g.steps.map((x) => ({ ...x, path: real[x.path] ?? x.path })) }));
}

export type Start = { id: string; title: string; line: string; done: boolean; guide: string };
/** The first things to do here, ticked by what is really there and not by who says so. */
export async function firstSteps(q: Q, s: Staff): Promise<Start[]> {
  const mine = async (sql: string, args: unknown[] = [s.id]) => Boolean(await one(q, `select 1 from ${sql} limit 1`, args));
  const key = { id: "passkey", title: "ورود با چهره یا اثر انگشت", line: "دیگر رمز و کد لازم نیست", done: await mine("clinic.passkeys where staff_id = $1"), guide: "account" };
  if (s.role === "assistant") {
    const [visit, pay, talk, box, close] = await Promise.all([mine("clinic.visit_events where staff_id = $1"), mine("clinic.payments where staff_id = $1"), mine("clinic.messages where closed_by = $1"), mine("clinic.batches where created_by = $1"), mine("clinic.closes where staff_id = $1")]);
    return [
      { id: "visit", title: "اولین نوبت را ثبت کنید", line: "یا درخواستی را قطعی کنید", done: visit, guide: "today" },
      { id: "pay", title: "اولین پرداخت", line: "در پرونده‌ی همان بیمار", done: pay, guide: "pay" },
      { id: "talk", title: "به یک پیام جواب بدهید", line: "ایمیل و پیام‌رسان در یک فهرست", done: talk, guide: "messages" },
      { id: "box", title: "یک بسته را وارد انبار کنید", line: "با خواندن کد روی جعبه", done: box, guide: "stock" },
      { id: "close", title: "حساب یک روز را ببندید", line: "آخر شب، دو دقیقه", done: close, guide: "pay" },
      key,
    ];
  }
  const [hours, prices, team, hears, online] = await Promise.all([
    hoursOf(q), mine("clinic.prices", []), mine("clinic.staff where role = 'assistant' and active and password is not null", []),
    many<{ o: string }>(q, "select distinct unnest(alerts) as o from clinic.staff where active and password is not null"), onlineOn(q),
  ]);
  const setup: Start[] = [
    { id: "hours", title: "ساعت کار هر دو مطب", line: "وقت‌های سایت از روی آن ساخته می‌شود", done: officeIds.every((o) => offices[o].days.every((d) => hours[o][d])), guide: "hours" },
    { id: "prices", title: "قیمت‌ها را تأیید کنید", line: "با تاریخ امروز در سایت می‌آید", done: prices, guide: "prices" },
    { id: "team", title: "دستیارها را دعوت کنید", line: "با ایمیل؛ خودشان ثبت‌نام می‌کنند", done: team, guide: "team" },
    ...(mailOn() ? [{ id: "alerts", title: "چه کسی خبردار شود", line: "هشدارها و درخواست‌های هر مطب", done: ["doctor", ...officeIds].every((o) => hears.some((h) => h.o === o)), guide: "alerts" }] : []),
  ];
  const own: Start[] = s.role === "doctor" ? [
    ...(clinicalOn() ? [{ id: "record", title: "اولین ویزیت را ثبت کنید", line: "یادداشت، درمان و تاریخ برگشت با هم", done: await mine("clinic.notes where staff_id = $1"), guide: "record" }] : []),
    ...(aiOn() ? [{ id: "exam", title: "از مدل آزمون بگیرید", line: "پیش از جواب دادن به بیماران", done: await mine("clinic.exams where passed", []), guide: "ai" }] : []),
  ] : [];
  return [...setup, ...own, key, { id: "online", title: "رزرو آنلاین را باز کنید", line: "وقتی همه‌چیز آماده بود", done: online, guide: "online" }];
}
