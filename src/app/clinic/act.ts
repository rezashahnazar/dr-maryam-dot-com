/** What every action of the clinic app has in common: who does it, once for each press, and a plain sentence for what went wrong. */
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { pool } from "@/lib/db";
import { note } from "@/lib/note";
import { deliverAll } from "@/lib/notify";
import { once } from "@/lib/once";
import { Refused } from "@/lib/refused";
import type { Staff } from "@/lib/staff";
import { saidOf } from "@/lib/trouble";
import { me } from "./session";

export type State = { ok?: string; error?: string; /** Signed out: where to sign in again. */ out?: string; /** No answer came, so it may have been done. */ lost?: true; go?: string; link?: string; text?: string; id?: string; n?: number; data?: unknown };
let turn = 0;
export const said = (ok: string, more: Omit<State, "ok" | "n"> = {}): State => ({ ok, n: ++turn, ...more });

/** Runs an action for whoever is signed in. A refusal becomes a sentence next to the form. */
export function act(work: (s: Staff, f: FormData) => Promise<State>) {
  return async (_: State, f: FormData): Promise<State> => {
    try {
      // Whoever was signed out in the middle of writing stays on the page with their words, and is not sent away.
      const s = await me();
      if (!s) return { error: "از برنامه خارج شده‌اید. وارد شوید؛ نوشته‌هایتان برمی‌گردد.", out: "/clinic/login", n: ++turn };
      const out = await once(pool(), s.id, f.get("once"), () => work(s, f));
      revalidatePath("/clinic", "layout");
      // Letters this change made go out after the answer, so nobody waits for them.
      after(() => deliverAll(pool()).catch((e) => note("Letters stayed behind", e)));
      return out;
    } catch (e) {
      if (e instanceof Refused) return { error: e.message, n: ++turn };
      note("Clinic action failed", e);
      return { error: saidOf(e), n: ++turn };
    }
  };
}
export const again = () => ++turn;
