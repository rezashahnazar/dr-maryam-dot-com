import type { OfficeId } from "@/content/practice";
import { offices } from "@/content/practice";
import { nextDays, today, weekdayOf } from "@/lib/days";

/** The days the desk can book: today if the office is open, then the coming working days. */
export function deskDays(office: OfficeId, now = new Date()) {
  const t = today(now);
  return [...(offices[office].days.includes(weekdayOf(t)) ? [t] : []), ...nextDays(office, 14, now)];
}
