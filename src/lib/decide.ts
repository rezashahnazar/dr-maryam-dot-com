/** What the doctor has settled, what is next for her, and what she asked to have changed. */
import { questionOf, questions, mayAnswer, type Question, type Stage, type Topic } from "@/content/start";
import { bySlug } from "@/content/treatments";
import { priceGroups } from "@/content/price-list";
import { clubRules, saveRules } from "./club";
import { latinDigits } from "./days";
import { readDays } from "./followups";
import { many, one, transaction, type Db, type Q } from "./db";
import { demo } from "./mode";
import { mailOn, tellAdmins } from "./mail";
import { aiOn } from "./model";
import { currentPrices, savePrices } from "./pricebook";
import { Refused } from "./refused";
import { onlineOn, setOnline } from "./schedule";
import { log, type Staff } from "./staff";

export type Decision = { topic: Topic; choice: string; note: string | null; at: Date; handled_at: Date | null; by: string | null };
export const decisions = (q: Q) => many<Decision>(q, "select d.topic, d.choice, d.note, d.at, d.handled_at, s.name as by from clinic.decisions d left join clinic.staff s on s.id = d.staff_id");
/** `open` waits for an answer, `noted` waits for the change she asked for, `again` has been changed and wants another look. */
export type State = "open" | "done" | "noted" | "again";
export type Step = Question & { state: State; note: string | null; choice: string | null };

/** Every question this person sees, with where each one stands. What is really there counts, not only what was pressed. */
export async function stepsFor(q: Q, s: Staff): Promise<Step[]> {
  if (s.role === "assistant") return [];
  const [rows, team, key, online, club, hours, exam] = await Promise.all([
    decisions(q), one(q, "select 1 from clinic.staff where role = 'assistant' and active and password is not null union all select 1 from clinic.invites where role = 'assistant' limit 1"),
    one(q, "select 1 from clinic.passkeys where staff_id = $1 limit 1", [s.id]), onlineOn(q), clubRules(q), one(q, "select 1 from clinic.audit a join clinic.staff p on p.id = a.staff_id where a.action = 'hours.save' and p.role = 'doctor' limit 1"),
    one(q, "select 1 from clinic.settings where key = 'guide' and value->>'stage' <> 'off'"),
  ]);
  const real: Partial<Record<Topic, unknown>> = { team, phone: key, online, club: club.on, hours, answers: exam };
  return questions.filter((x) => x.id !== "answers" || aiOn()).map((x) => {
    const d = rows.find((r) => r.topic === x.id);
    const state: State = d?.choice === "note" ? (d.handled_at ? "again" : "noted") : d || real[x.id] ? "done" : "open";
    return { ...x, state, note: d?.note ?? null, choice: d?.choice ?? null };
  });
}
export const waits = (x: Step) => x.state === "open" || x.state === "again";
/** The part she is in: the beginning, then what patients meet. What can wait for ever is never counted as left. */
export function nowOf(steps: readonly Step[]): { stage: Stage; next: Step; of: number; done: number } | null {
  for (const stage of ["begin", "patients"] as const) {
    const part = steps.filter((x) => x.stage === stage), next = part.find(waits);
    if (next) return { stage, next, of: part.length, done: part.filter((x) => !waits(x)).length };
  }
  const back = steps.find((x) => x.state === "again");
  return back ? { stage: "anytime", next: back, of: 1, done: 0 } : null;
}
/** The question after this one that still waits: the rest of its own part first, then from the top. */
export function after(steps: readonly Step[], id: string): Step | undefined {
  const i = steps.findIndex((x) => x.id === id), stage = steps[i]?.stage, order = [...steps.slice(i + 1), ...steps.slice(0, Math.max(0, i))];
  return order.find((x) => x.stage === stage && waits(x));
}

/** The items of the price list that are injected, for one rule over all of them. */
const injected = priceGroups.flatMap((g) => g.items).filter((x) => { const slug = x.for?.[0]; return slug && bySlug(slug)?.care === "injection"; }).map((x) => x.id);
export const checkDays = async (q: Q) => (await one<{ d: number[] }>(q, "select check_days as d from clinic.rules where item = $1", [injected[0]]))?.d ?? [];

/** Her answer. Whatever it switches on is switched on here, in the same breath. */
export async function decide(db: Db, s: Staff, topic: string, choice: string, extra: { note?: string; days?: string } = {}) {
  const x = questionOf(topic);
  if (!x || !mayAnswer(x, s.role)) throw new Refused(x ? "این را پزشک تصمیم می‌گیرد." : "پیدا نشد.");
  if (!["yes", "no", "note"].includes(choice)) throw new Refused("یکی را انتخاب کنید.");
  const note = (extra.note ?? "").trim().slice(0, 2000) || null;
  if (choice === "note" && !note) throw new Refused("بنویسید چه چیزی عوض شود.");
  if (topic === "prices" && choice === "yes") { const p = await currentPrices(); if (p) await savePrices(db, s, p.figures); }
  if (topic === "online" && choice !== "note") await setOnline(db, s, choice === "yes");
  if (topic === "club" && choice !== "note") { const r = await clubRules(db); if (r.on !== (choice === "yes")) await saveRules(db, s, { ...r, on: choice === "yes" }); }
  if (topic === "checks" && choice !== "note") {
    const days = choice === "yes" ? readDays(latinDigits(extra.days ?? "")) : [];
    if (choice === "yes" && !days.length) throw new Refused("روزها را با عدد بنویسید، مثلاً ۲ و ۱۴.");
    await transaction(db, async (c) => { for (const item of injected) await c.query("insert into clinic.rules (item, review_days, repeat_days, check_days) values ($1, null, null, $2) on conflict (item) do update set check_days = excluded.check_days", [item, days]); });
  }
  await db.query("insert into clinic.decisions (topic, choice, note, staff_id) values ($1, $2, $3, $4) on conflict (topic) do update set choice = excluded.choice, note = excluded.note, staff_id = excluded.staff_id, at = now(), handled_at = null, handled_by = null", [topic, choice, note, s.id]);
  await log(db, s.id, "decide", { detail: { name: x.name } });
  if (choice === "note" && s.role === "doctor" && mailOn() && !demo()) await tellAdmins(db, `یادداشت پزشک درباره‌ی «${x.name}»`, note!);
}
/** The change she asked for is made. She is asked to look once more. */
export async function handled(db: Db, s: Staff, topic: string) {
  if (s.role !== "admin") throw new Refused("این کار با مدیر سیستم است.");
  if (!(await one(db, "update clinic.decisions set handled_at = now(), handled_by = $2 where topic = $1 and choice = 'note' and handled_at is null returning 1", [topic, s.id]))) throw new Refused("پیدا نشد.");
  await log(db, s.id, "decide.handled", { detail: { name: questionOf(topic)?.name ?? "" } });
}
/** For the administrator: what the doctor asked to have changed. */
export const asked = async (q: Q) => (await decisions(q)).filter((d) => d.choice === "note" && !d.handled_at);
