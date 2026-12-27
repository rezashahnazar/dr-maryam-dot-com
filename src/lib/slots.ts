import type { OfficeId } from "@/content/practice";
import { today } from "./days";
import { openDaysOf, type Closure } from "./schedule";

/** The days the desk can book: today if the office is open, then the coming working days. Closed days are left out. */
export const deskDays = (office: OfficeId, closed: readonly Closure[] = [], now = new Date()) => openDaysOf(office, closed, today(now), 30);
