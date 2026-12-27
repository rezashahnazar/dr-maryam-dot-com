"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { askEmail, askReset, codesOn, newPassword, passCode, sendAgain, sendCode, trusted } from "@/lib/codes";
import { hasDb, pool } from "@/lib/db";
import { normalMobile, readEmail, tidyName, validName } from "@/lib/input";
import { demo } from "@/lib/mode";
import { Refused } from "@/lib/refused";
import { allow, firstAccount, join, knownBy, log, openSession, secret, signOut, visitorKey } from "@/lib/staff";
import type { State } from "./actions";
import { deviceToken, endSession, endStep, holder, homeFrom, open, setDevice, setStep, stepHere, token } from "./session";

/* Everything that happens before someone is inside. */
const text = (f: FormData, k: string, max = 300) => { const v = f.get(k); return typeof v === "string" ? v.slice(0, max) : ""; };
let turn = 0;
const MANY = "تلاش‌های زیادی انجام شد. پانزده دقیقه بعد دوباره امتحان کنید.";
const slow = async (what: string, max: number, minutes = 15) => { if (!(await allow(pool(), `${what}:${visitorKey(await headers())}`, max, minutes))) throw new Refused(MANY); };
/** A refusal becomes a sentence next to the form. */
async function tried(work: () => Promise<void | State>): Promise<State> {
  if (demo() || !hasDb()) redirect("/clinic");
  try { return (await work()) ?? {}; } catch (e) {
    if (e instanceof Refused) return { error: e.message, n: ++turn };
    throw e;
  }
}

export async function login(_: State, f: FormData): Promise<State> {
  return tried(async () => {
    const db = pool(), raw = text(f, "who").trim(), name = readEmail(raw) ?? normalMobile(raw);
    await slow("login", 10);
    if (name && !(await allow(db, `login:${name}`, 10, 15))) throw new Refused(MANY);
    const who = await knownBy(db, name, text(f, "password"));
    if (!who) throw new Refused("ایمیل یا رمز درست نیست.");
    if (codesOn() && who.verified && who.email && !(await trusted(db, who.id, await deviceToken()))) {
      await setStep("enter", await sendCode(db, who.id, "enter", who.email));
      redirect("/clinic/code");
    }
    // Someone whose email is not proved yet gets no further than the page that asks for it.
    await open(await openSession(db, who.id));
    await log(db, who.id, "signin");
    redirect(await homeFrom());
  });
}
export async function logout() {
  const t = await token();
  if (t && !demo()) await signOut(pool(), t);
  await endSession();
  redirect(demo() ? "/clinic" : "/clinic/login");
}
export async function setup(_: State, f: FormData): Promise<State> {
  return tried(async () => {
    const name = tidyName(text(f, "name")), mobile = normalMobile(text(f, "mobile")), email = readEmail(text(f, "email"));
    await slow("setup", 8);
    if (!validName(name) || !mobile) throw new Refused("نام و شماره‌ی موبایل را درست وارد کنید.");
    if (!email && (codesOn() || text(f, "email").trim())) throw new Refused("نشانی ایمیل درست نیست.");
    await open(await firstAccount(pool(), text(f, "key"), { name, mobile, email, role: text(f, "role") === "admin" ? "admin" : "doctor", offices: [] }, text(f, "password")));
    revalidatePath("/", "layout");
    redirect(await homeFrom());
  });
}
export async function accept(_: State, f: FormData): Promise<State> {
  return tried(async () => {
    if (text(f, "password") !== text(f, "again")) throw new Refused("دو رمز یکی نیستند.");
    const name = tidyName(text(f, "name")), mobile = normalMobile(text(f, "mobile")), fresh = f.has("mobile");
    if (fresh && (!validName(name) || !mobile)) throw new Refused("نام و نام خانوادگی و شماره‌ی موبایل را درست وارد کنید.");
    await slow("join", 20);
    await open(await join(pool(), text(f, "token"), text(f, "password"), fresh ? { name, mobile: mobile! } : undefined));
    revalidatePath("/", "layout");
    redirect(await homeFrom());
  });
}

/** Sends a code to the address someone wants to use, before they can go further. */
export async function proveEmail(_: State, f: FormData): Promise<State> {
  return tried(async () => {
    const s = await holder(), email = readEmail(text(f, "email"));
    if (!s) redirect("/clinic/login");
    if (s.verified) redirect(await homeFrom());
    if (!email) throw new Refused("نشانی ایمیل درست نیست.");
    await setStep("email", await askEmail(pool(), s, email));
    redirect("/clinic/code");
  });
}
export async function enterCode(_: State, f: FormData): Promise<State> {
  return tried(async () => {
    const step = await stepHere();
    if (!step) redirect("/clinic/login");
    await slow("code", 40);
    const p = await passCode(pool(), step.token, text(f, "code"), (await holder())?.id);
    if (p.kind === "reset") redirect("/clinic/code");
    await setDevice(p.device);
    if (p.session) await open(p.session);
    await endStep();
    // Booking on the site opens once the people who answer it are really here.
    if (p.first) revalidatePath("/", "layout");
    redirect(await homeFrom());
  });
}
export async function codeAgain(_: State, _f: FormData): Promise<State> {
  return tried(async () => {
    const step = await stepHere();
    if (!step) redirect("/clinic/login");
    await sendAgain(pool(), step.token);
    return { ok: "کد تازه فرستاده شد.", n: ++turn };
  });
}
export async function forgot(_: State, f: FormData): Promise<State> {
  return tried(async () => {
    const db = pool(), email = readEmail(text(f, "email")), t = secret();
    if (!email) throw new Refused("نشانی ایمیل درست نیست.");
    await slow("forgot", 8, 60);
    if (!(await allow(db, `forgot:${email}`, 4, 60))) throw new Refused("کد زیاد خواسته شد. یک ساعت بعد دوباره امتحان کنید.");
    await setStep("reset", t);
    // Done after the answer, so the time it takes says nothing either.
    after(() => askReset(db, email, t).catch((e: Error) => console.error("A code was not sent", e.message)));
    redirect("/clinic/code");
  });
}
export async function chooseNew(_: State, f: FormData): Promise<State> {
  return tried(async () => {
    const step = await stepHere();
    if (!step) redirect("/clinic/login");
    if (text(f, "password") !== text(f, "again")) throw new Refused("دو رمز یکی نیستند.");
    const p = await newPassword(pool(), step.token, text(f, "password"));
    await setDevice(p.device); await open(p.session); await endStep();
    redirect(await homeFrom());
  });
}
