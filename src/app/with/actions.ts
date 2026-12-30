"use server";

import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { after } from "next/server";
import type { State } from "@/app/clinic/actions";
import { at, asLang } from "@/content/lang";
import { problem } from "@/content/messages";
import { hasDb, pool } from "@/lib/db";
import { note } from "@/lib/note";
import { deliver } from "@/lib/notify";
import { acceptPair, declinePair } from "@/lib/pairs";
import { Refused } from "@/lib/refused";
import { allow, visitorKey } from "@/lib/staff";

const text = (f: FormData, k: string, max = 200) => { const v = f.get(k); return typeof v === "string" ? v.slice(0, max) : ""; };
let turn = 0;
async function tried(f: FormData, work: () => Promise<State>): Promise<State> {
  const lang = asLang(f.get("lang"));
  try {
    if (!hasDb() || !(await allow(pool(), `pair:${visitorKey(await headers())}`, 40, 60))) return { error: problem("rate", lang), n: ++turn };
    return await work();
  } catch (e) {
    unstable_rethrow(e);
    if (!(e instanceof Refused)) note("An answer to an invitation was not kept", e);
    return { error: problem(e instanceof Refused ? e.message : "server", lang), n: ++turn };
  }
}
/** Yes: a visit of one's own, and the page of that visit. Its address is for this person alone, so the invitation never shows it. */
export async function comeAlong(_: State, f: FormData): Promise<State> {
  return tried(f, async () => {
    const got = await acceptPair(pool(), text(f, "key", 40), { name: text(f, "name"), mobile: text(f, "mobile"), email: text(f, "email"), news: false });
    after(() => deliver(pool()));
    redirect(at(got.lang, `/visit/${got.visit}`));
  });
}
export async function notThisTime(_: State, f: FormData): Promise<State> {
  return tried(f, async () => { await declinePair(pool(), text(f, "key", 40)); after(() => deliver(pool())); redirect(`/with/${text(f, "key", 40)}`); });
}
