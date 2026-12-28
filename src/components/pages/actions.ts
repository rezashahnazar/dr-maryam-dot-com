"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { at, isLang } from "@/content/lang";
import { hasDb, isId, pool } from "@/lib/db";
import { deliver } from "@/lib/notify";
import { take } from "@/lib/sooner";
import { giveUp } from "@/lib/visits";

const langOf = (f: FormData) => { const lang = f.get("lang"); return isLang(lang) ? lang : "fa"; };

/** Gives a visit up, from the link in the letter about it. */
export async function leave(f: FormData) {
  const id = f.get("id"), lang = langOf(f);
  if (!hasDb() || !isId(id)) redirect(at(lang, "/book"));
  if (await giveUp(pool(), id)) after(() => deliver(pool()));
  redirect(at(lang, `/visit/${id}`));
}

/** Takes an earlier time, from the letter that offered it. */
export async function claim(f: FormData) {
  const id = f.get("id"), time = f.get("time"), lang = langOf(f);
  if (!hasDb() || !isId(id) || !isId(time)) redirect(at(lang, "/book"));
  const visit = await take(pool(), id, time);
  after(() => deliver(pool()));
  redirect(at(lang, visit ? `/visit/${visit}` : `/sooner/${id}?time=${time}`));
}
