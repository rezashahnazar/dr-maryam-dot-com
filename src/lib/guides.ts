/** Who is shown what, what they have finished, and the first steps that are still to be done here. */
import { stages } from "@/content/start";
import { guideOf, guides, type Guide } from "@/content/guides";
import { one, type Db, type Q } from "./db";
import { clinicalOn } from "./mode";
import { aiOn } from "./model";
import { mailOn } from "./mail";
import { nowOf, stepsFor } from "./decide";
import { today } from "./days";
import type { Staff } from "./staff";

export type Shown = { welcomed?: string; hidden?: boolean; /** The day on which the reminder on the first screen was put off. */ rest?: string; done?: Record<string, string> };
export const shownTo = async (q: Q, s: Staff): Promise<Shown> => (await one<{ guides: Shown }>(q, "select guides from clinic.staff where id = $1", [s.id]))?.guides ?? {};
export type Note = { welcomed?: true; hidden?: boolean; rest?: true; done?: string };
/** Only what is known is kept, whatever a browser sends. */
export async function noteShown(db: Db, s: Staff, n: Note) {
  const add: Shown = { ...(n.welcomed && { welcomed: new Date().toISOString() }), ...(typeof n.hidden === "boolean" && { hidden: n.hidden }), ...(n.rest && { rest: today() }) };
  if (n.done && !guideOf(n.done)) delete n.done;
  await db.query("update clinic.staff set guides = guides || $2::jsonb || case when $3::text is null then '{}'::jsonb else jsonb_build_object('done', coalesce(guides->'done', '{}'::jsonb) || jsonb_build_object($3::text, now())) end where id = $1", [s.id, JSON.stringify(add), n.done ?? null]);
}

/** The guides that fit this person and what is switched on, with real addresses in them. */
export async function guidesFor(q: Q, s: Staff): Promise<Guide[]> {
  const on = { clinical: clinicalOn(), ai: aiOn(), mail: mailOn() };
  const fit = guides.filter((g) => (!g.roles || g.roles.includes(s.role)) && (!g.needs || on[g.needs]));
  const p = s.role !== "admin" ? await one<{ id: string }>(q, "select patient_id as id from clinic.visits where patient_id is not null and office = any($1) order by updated_at desc limit 1", [s.offices]) : undefined;
  const card = await one<{ code: string }>(q, "select code from clinic.cards where kind = 'member' and state = 'blank' order by number limit 1");
  const camp = s.role === "assistant" ? undefined : await one<{ id: string }>(q, "select id from clinic.campaigns where state = 'draft' and not standing order by updated_at desc limit 1");
  const real: Record<string, string> = { "{campaign}": camp ? `/clinic/campaigns?id=${camp.id}` : "/clinic/growth?view=letters", "{patient}": p ? `/clinic/patients/${p.id}` : "/clinic/patients", "{card}": card ? `/clinic/card/${card.code}` : "/clinic/club?view=cards" };
  return fit.map((g) => ({ ...g, steps: g.steps.map((x) => ({ ...x, path: real[x.path] ?? x.path })) }));
}

export type Start = { id: string; title: string; line: string; done: boolean; guide: string };
/** The first things to do at a desk, ticked by what is really there and not by who says so. */
export async function firstSteps(q: Q, s: Staff): Promise<Start[]> {
  if (s.role !== "assistant") return [];
  const mine = async (sql: string) => Boolean(await one(q, `select 1 from ${sql} limit 1`, [s.id]));
  const [visit, pay, talk, box, close, key] = await Promise.all([mine("clinic.visit_events where staff_id = $1"), mine("clinic.payments where staff_id = $1"), mine("clinic.messages where closed_by = $1"), mine("clinic.batches where created_by = $1"), mine("clinic.closes where staff_id = $1"), mine("clinic.passkeys where staff_id = $1")]);
  return [
    { id: "visit", title: "اولین نوبت را ثبت کنید", line: "یا درخواستی را قطعی کنید", done: visit, guide: "today" },
    { id: "pay", title: "اولین پرداخت را ثبت کنید", line: "در پرونده‌ی همان بیمار", done: pay, guide: "pay" },
    { id: "talk", title: "به یک پیام جواب بدهید", line: "ایمیل و پیام‌رسان در یک فهرست", done: talk, guide: "messages" },
    { id: "box", title: "یک بسته را وارد انبار کنید", line: "با خواندن کد روی جعبه", done: box, guide: "stock" },
    { id: "close", title: "حساب یک روز را ببندید", line: "آخر شب، دو دقیقه", done: close, guide: "pay" },
    { id: "passkey", title: "ورود با چهره یا اثر انگشت را روشن کنید", line: "دیگر رمز و کد لازم نیست", done: key, guide: "account" },
  ];
}

export type Next = { stage: string; title: string; href: string; done: number; of: number; again: boolean };
/** The one question that comes next for the doctor, or nothing. An administrator is never pressed for what is hers to settle. */
export async function nextFor(q: Q, s: Staff, shown: Shown): Promise<{ next: Next | null; rest: boolean }> {
  const n = s.role === "doctor" ? nowOf(await stepsFor(q, s)) : null;
  return { next: n && { stage: stages[n.stage].name, title: n.next.title, href: `/clinic/start?q=${n.next.id}`, done: n.done, of: n.of, again: n.next.state === "again" }, rest: shown.rest === today() };
}
