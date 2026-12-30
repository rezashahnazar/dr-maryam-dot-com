"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { after } from "next/server";
import { askEmail, askReset, codesOn, knownDevice, newPassword, passCode, sendAgain, sendCode, trusted } from "@/lib/codes";
import { hasDb, pool } from "@/lib/db";
import { normalMobile, readEmail, tidyName, validName } from "@/lib/input";
import { demo } from "@/lib/mode";
import { Refused } from "@/lib/refused";
import { allow, firstAccount, giveBack, join, knownBy, log, openSession, renew, secret, sha, signOut, staffOf, visitorKey } from "@/lib/staff";
import { inviteLetter } from "@/lib/letters";
import { sendNow } from "@/lib/mail";
import { note } from "@/lib/note";
import { ORIGIN } from "@/lib/origin";
import { saidOf } from "@/lib/trouble";
import type { State } from "./actions";
import { quietHere } from "@/app/quiet";
import { deviceToken, endSession, endStep, holder, homeFrom, open, setDevice, setStep, stepHere, token } from "./session";

/* Everything that happens before someone is inside. */
const text = (f: FormData, k: string, max = 300) => { const v = f.get(k); return typeof v === "string" ? v.slice(0, max) : ""; };
let turn = 0;
const MANY = "تلاش‌های زیادی انجام شد. پانزده دقیقه بعد دوباره امتحان کنید.";
/** Counts a try from this address, and gives its key, to be handed back when the try was right. */
const slow = async (what: string, max: number, minutes = 15) => { const key = `${what}:${visitorKey(await headers())}`; if (!(await allow(pool(), key, max, minutes))) throw new Refused(MANY); return key; };
/** A refusal becomes a sentence next to the form. */
async function tried(work: () => Promise<void | State>): Promise<State> {
  if (demo() || !hasDb()) redirect("/clinic");
  try { return (await work()) ?? {}; } catch (e) {
    if (e instanceof Refused) return { error: e.message, n: ++turn };
    unstable_rethrow(e);
    note("Someone could not come in", e);
    return { error: saidOf(e), n: ++turn };
  }
}

export async function login(_: State, f: FormData): Promise<State> {
  return tried(async () => {
    const db = pool(), raw = text(f, "who").trim(), name = readEmail(raw) ?? normalMobile(raw);
    // A browser that has shown a code for this name is counted by itself: strangers behind the same address cannot shut it out.
    const own = await deviceToken(), known = Boolean(name && (await knownDevice(db, name, own))), keys = known ? [`login:own:${sha(own!)}`] : [`login:${name ?? "nobody"}`, await slow("login", 10)];
    if (name && !(await allow(db, keys[0]!, 10, 15))) throw new Refused(MANY);
    const who = await knownBy(db, name, text(f, "password"));
    if (!who) throw new Refused("ایمیل یا رمز درست نیست.");
    await giveBack(db, ...keys);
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
  await quietHere("staff");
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
    const name = tidyName(text(f, "name")), mobile = normalMobile(text(f, "mobile")), fresh = f.has("mobile");
    if (fresh && (!validName(name) || !mobile)) throw new Refused("نام و نام خانوادگی و شماره‌ی موبایل را درست وارد کنید.");
    const key = await slow("join", 20), session = await join(pool(), text(f, "token"), text(f, "password"), fresh ? { name, mobile: mobile! } : undefined), who = await staffOf(pool(), session);
    await giveBack(pool(), key);
    await open(session);
    revalidatePath("/", "layout");
    // The address is already known, so its code is sent at once. If that fails, the next page asks for it by hand.
    if (codesOn() && who?.email && !who.verified) {
      const sent = await askEmail(pool(), who, who.email).catch((e) => { if (e instanceof Refused) return null; throw e; });
      if (sent) { await setStep("email", sent); redirect("/clinic/code"); }
    }
    redirect(await homeFrom());
  });
}

/** A new link for an invitation whose week has passed. It goes to the invited address, never to whoever asks. */
export async function renewInvite(_: State, f: FormData): Promise<State> {
  return tried(async () => {
    await slow("renew", 5, 60);
    const who = await renew(pool(), text(f, "token"));
    if (!who || !(await sendNow(who.email, ...inviteLetter({ ...who, link: `${ORIGIN}/clinic/join/${who.token}` })))) throw new Refused("فرستاده نشد. از کسی که دعوتتان کرده یک لینک تازه بخواهید.");
    return { ok: "فرستاده شد.", n: ++turn };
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
    const key = await slow("code", 40), p = await passCode(pool(), step.token, text(f, "code"), (await holder())?.id);
    await giveBack(pool(), key);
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
    await slow("forgot", 30, 60);
    if (!(await allow(db, `forgot:${email}`, 4, 60)) || !(await allow(db, `forgot-day:${email}`, 8, 1440))) throw new Refused("کد زیاد خواسته شد. بعداً دوباره امتحان کنید.");
    await setStep("reset", t);
    // Done after the answer, so the time it takes says nothing either.
    after(() => askReset(db, email, t).catch((e) => note("A code was not sent", e)));
    redirect("/clinic/code");
  });
}
export async function chooseNew(_: State, f: FormData): Promise<State> {
  return tried(async () => {
    const step = await stepHere();
    if (!step) redirect("/clinic/login");
    const p = await newPassword(pool(), step.token, text(f, "password"));
    await setDevice(p.device); await open(p.session); await endStep();
    redirect(await homeFrom());
  });
}
