"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { hasDb, pool } from "@/lib/db";
import { clinicalOn } from "@/lib/mode";
import { tellDoctor } from "@/lib/notify";
import { checkIn, holder } from "@/lib/passes";
import { allow, visitorKey } from "@/lib/staff";

export type Told = { how?: "fine" | "question" | "warning"; urgent?: boolean; saved?: boolean; error?: string };
export async function tell(_: Told, f: FormData): Promise<Told> {
  const text = (k: string) => { const v = f.get(k); return typeof v === "string" ? v : ""; };
  const marked = f.getAll("sign").filter((x): x is string => typeof x === "string");
  try {
    const who = hasDb() && clinicalOn() ? await holder(pool(), text("token")) : undefined;
    if (!who) return { error: "این صفحه دیگر باز نیست. با مطب تماس بگیرید." };
    // Too many messages are not saved again, but someone with a warning sign is still told what to do.
    if (!(await allow(pool(), `tell:${visitorKey(await headers())}`, 12, 60))) return marked.length ? { how: "warning", urgent: true } : { error: "پیام‌های زیادی فرستاده شد. با مطب تماس بگیرید." };
    const told = await checkIn(pool(), who.id, text("feeling"), marked, text("body"));
    if (told.how === "warning") after(tellDoctor);
    return { ...told, saved: true };
  } catch (e) {
    console.error("Check-in failed", e instanceof Error ? e.message : e);
    return marked.length ? { how: "warning", urgent: true } : { error: "فرستاده نشد. با مطب تماس بگیرید." };
  }
}
