/** The numbers on the first screen: today at a glance, and how full the coming week is. */
import type { OfficeId } from "@/content/practice";
import { returnsDue } from "./care";
import { addDays, today, weekdayOf } from "./days";
import { many, one, type Q } from "./db";
import { closedOn, hoursOf, type Closure } from "./schedule";
import type { Staff } from "./staff";
import { offices } from "@/content/practice";

const mins = (c: string) => Number(c.slice(0, 2)) * 60 + Number(c.slice(3, 5));
export type Board = { taken: number; before: number; asks: number; msgs: number; due: number; full: number | null; free: { day: string; office: OfficeId; hours: number } | null };

export async function board(q: Q, s: Staff, closed: readonly Closure[], day = today()): Promise<Board> {
  const last = addDays(day, 6);
  const [row, due, hours, used] = await Promise.all([
    one<{ taken: number; before: number; asks: number; msgs: number }>(q, `select
      (select coalesce(sum(toman), 0) from clinic.payments where office = any($1) and day = $2 and void_at is null and method <> 'credit') as taken,
      (select coalesce(sum(toman), 0) from clinic.payments where office = any($1) and day = $2::date - 7 and void_at is null and method <> 'credit') as before,
      (select count(*) from clinic.visits where status = 'new' and office = any($1) and day >= $2::date - 7)::int as asks,
      (select count(*) from clinic.messages where status = 'open' and (office is null or office = any($1)) and need = $3)::int as msgs`, [s.offices, day, s.role === "doctor" ? "doctor" : "assistant"]),
    returnsDue(q, s.offices, last, day), hoursOf(q),
    many<{ office: OfficeId; day: string; minutes: number }>(q, "select office, day, sum(minutes)::int as minutes from clinic.visits where office = any($1) and day between $2 and $3 and status in ('confirmed', 'arrived', 'done') group by 1, 2", [s.offices, day, last]),
  ]);
  // Time that is open to patients, against time that is already given.
  let open = 0, given = 0;
  let free: Board["free"] = null;
  for (let i = 0; i < 7; i++) for (const o of s.offices) {
    const d = addDays(day, i), h = hours[o][weekdayOf(d)];
    if (!offices[o].days.includes(weekdayOf(d)) || !h || closedOn(closed, o, d)) continue;
    const span = mins(h.closes) - mins(h.opens), taken = Math.min(span, used.find((u) => u.office === o && u.day === d)?.minutes ?? 0);
    open += span; given += taken;
    if (i > 0 && (!free || (span - taken) / 60 > free.hours)) free = { day: d, office: o, hours: Math.round((span - taken) / 60) };
  }
  return { ...row!, due: due.filter((r) => !r.booked).length, full: open ? Math.round((given / open) * 100) : null, free };
}
