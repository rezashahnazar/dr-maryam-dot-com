"use server";

import { grant, readAsk, refuse } from "@/lib/agents";
import { pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { Refused } from "@/lib/refused";
import { need } from "@/app/clinic/session";

/** The answer to a request for access. The request is read and checked again here, not taken from the page. */
export async function decide(query: string, areas: string[], write: boolean, yes: boolean): Promise<{ to?: string; error?: string }> {
  const s = await need();
  if (demo()) return { error: "در نسخه‌ی نمایشی وصل نمی‌شود." };
  const a = await readAsk(pool(), Object.fromEntries(new URLSearchParams(String(query).slice(0, 4000))));
  if ("error" in a) return { error: a.error };
  try { return { to: yes ? await grant(pool(), s, a, areas.map(String), write) : refuse(a) }; } catch (e) { if (e instanceof Refused) return { error: e.message }; throw e; }
}
