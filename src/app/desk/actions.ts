"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isOfficeId } from "@/content/practice";
import { latinDigits } from "@/lib/days";
import { pool } from "@/lib/db";
import { HOURS, signIn, signOut, visitorKey } from "@/lib/desk";
import { normalMobile, tidyName, validName } from "@/lib/input";
import { allow, createRequest, move, type Status, type View } from "@/lib/visits";
import { deskDays } from "./days";
import { configured, COOKIE, cookieOptions, requireDesk } from "./session";

const text = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.slice(0, 200) : "";
};
const viewOf = (f: FormData): View => (["waiting", "coming", "past"] as const).find((v) => v === text(f, "view")) ?? "waiting";
const clockOf = (f: FormData) => latinDigits(text(f, "clock")).slice(0, 5);

export async function login(form: FormData) {
  if (!configured()) redirect("/desk/login");
  const p = pool();
  if (!(await allow(p, `login:${visitorKey(await headers())}`, 8, 15))) redirect("/desk/login?m=rate");
  const token = await signIn(p, text(form, "password"));
  if (!token) redirect("/desk/login?m=wrong");
  (await cookies()).set(COOKIE, token, { ...cookieOptions, maxAge: HOURS * 3600 });
  redirect("/desk");
}

export async function logout() {
  const desk = await requireDesk();
  await signOut(pool(), desk.token);
  (await cookies()).set(COOKIE, "", { ...cookieOptions, maxAge: 0 });
  redirect("/desk/login");
}

export async function update(form: FormData) {
  const desk = await requireDesk();
  const ok = await move(pool(), desk.offices, desk.scope, text(form, "id"), text(form, "to") as Status, clockOf(form) || null);
  redirect(`/desk?view=${viewOf(form)}${ok ? "" : "&m=failed"}`);
}

/** A visit taken over the phone. With a time, it is confirmed at once. */
export async function add(form: FormData) {
  const desk = await requireDesk();
  const office = text(form, "office"), day = text(form, "day"), name = tidyName(text(form, "name")), mobile = normalMobile(text(form, "mobile")), clock = clockOf(form);
  const bad = !isOfficeId(office) || !desk.offices.includes(office) || !deskDays(office).includes(day) || !validName(name) || !mobile || (clock !== "" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(clock));
  if (bad) redirect("/desk?m=bad");
  const made = await createRequest(pool(), { office, day, name, mobile }, "phone");
  if (!made.ok) redirect("/desk?m=failed");
  if (clock && !made.repeat) await move(pool(), desk.offices, desk.scope, made.id, "confirmed", clock);
  redirect(`/desk?view=${clock ? "coming" : "waiting"}&m=${made.repeat ? "repeat" : "added"}`);
}
