"use server";

import { dayDate, faDigits, near } from "@/lib/days";
import { pool } from "@/lib/db";
import { findPatients } from "@/lib/patients";
import { need } from "./session";

export type Hit = { id: string; name: string; mobile: string; shown: string; visits: string; last: string; next: string };
export async function search(words: string): Promise<Hit[]> {
  const s = await need();
  return (await findPatients(pool(), s, String(words).slice(0, 80))).map((p) => ({
    id: p.id, name: p.name, mobile: p.mobile, shown: faDigits(`${p.mobile.slice(0, 4)} ${p.mobile.slice(4, 7)} ${p.mobile.slice(7)}`),
    visits: p.visits ? `${faDigits(p.visits)} ویزیت` : "هنوز ویزیت نشده", last: p.last ? `آخرین: ${dayDate(p.last)}` : "", next: p.next ? `نوبت: ${near(p.next)}` : "",
  }));
}
