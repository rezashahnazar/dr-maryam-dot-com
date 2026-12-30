"use server";

import { headers } from "next/headers";
import { hasDb, pool } from "@/lib/db";
import { choose } from "@/lib/notice-room";
import { Refused } from "@/lib/refused";
import { allow, visitorKey } from "@/lib/staff";

/** One switch on the page of choices. Whoever holds the key from a letter may turn it, and nothing else. */
export async function setChoice(key: string, group: string, medium: string, on: boolean): Promise<{ error?: string }> {
  try {
    if (!hasDb() || !(await allow(pool(), `choice:${visitorKey(await headers())}`, 60, 15))) return { error: "کمی بعد دوباره امتحان کنید." };
    await choose(pool(), String(key), String(group), String(medium), on === true);
    return {};
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    console.error("A choice was not kept", e instanceof Error ? e.name : e);
    return { error: "ذخیره نشد. دوباره امتحان کنید." };
  }
}
