"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { hasDb, pool } from "@/lib/db";
import { followupAnswered, followupHolder } from "@/lib/followups";
import { clinicalOn } from "@/lib/mode";
import { deliver } from "@/lib/notify";
import { mine } from "@/app/me/session";
import { checkIn, intakeQuestions, saveIntake } from "@/lib/passes";
import { Refused } from "@/lib/refused";
import { allow, visitorKey } from "@/lib/staff";

/** By the private link, or by who is signed in. A card alone opens nothing about health. */
const owner = async (link: string) => { const m = await mine(link || undefined); return m?.scope === "full" ? m : undefined; };

export type Told = { how?: "fine" | "question" | "warning"; urgent?: boolean; saved?: boolean; error?: string };
export async function tell(_: Told, f: FormData): Promise<Told> {
  const text = (k: string) => { const v = f.get(k); return typeof v === "string" ? v : ""; };
  const marked = f.getAll("sign").filter((x): x is string => typeof x === "string");
  try {
    const letter = text("letter"), who = hasDb() && clinicalOn() ? await (letter ? followupHolder(pool(), letter) : owner(text("token"))) : undefined;
    if (!who) return marked.length ? { how: "warning", urgent: true } : { error: "این صفحه دیگر باز نیست. با مطب تماس بگیرید." };
    // Too many messages are not saved again, but someone with a warning sign is still told what to do.
    if (!(await allow(pool(), `tell:${visitorKey(await headers())}`, 12, 60))) return marked.length ? { how: "warning", urgent: true } : { error: "پیام‌های زیادی فرستاده شد. با مطب تماس بگیرید." };
    const told = await checkIn(pool(), who.id, text("feeling"), marked, text("body"));
    if (letter) await followupAnswered(pool(), letter);
    // Whoever has to know was written down together with the report.
    if (told.how !== "fine") after(() => deliver(pool()));
    return { how: told.how, urgent: told.urgent, saved: true };
  } catch (e) {
    console.error("Check-in failed", e instanceof Error ? e.message : e);
    return marked.length ? { how: "warning", urgent: true } : { error: "فرستاده نشد. با مطب تماس بگیرید." };
  }
}

export async function answer(_: { ok?: boolean; error?: string }, f: FormData): Promise<{ ok?: boolean; error?: string }> {
  const text = (k: string) => { const v = f.get(k); return typeof v === "string" ? v : ""; };
  try {
    const who = hasDb() && clinicalOn() ? await owner(text("token")) : undefined;
    if (!who || !(await allow(pool(), `intake:${who.id}`, 6, 60))) return { error: "ثبت نشد. با مطب تماس بگیرید." };
    await saveIntake(pool(), who.id, Object.fromEntries(Object.keys(intakeQuestions).map((k) => [k, text(k)])), text("note"));
    return { ok: true };
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    console.error("Answers were not saved", e instanceof Error ? e.message : e);
    return { error: "ثبت نشد. با مطب تماس بگیرید." };
  }
}
