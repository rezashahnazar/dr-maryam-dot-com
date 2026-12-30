/**
 * A second reader beside the fixed words in warning.ts, for what those words miss: slang, spelling, a sign told in a
 * roundabout way. It only chooses between four answers and says how sure it is. It can add a warning and never take one
 * away, and when it is silent everything goes on by the fixed words, as before.
 */
import { anonymous } from "./ai";
import { decide, type Ask } from "./model";
import { alarmText, type Alarm } from "./warning";

export type Worry = { kind: "harm" | "now" | "call"; sure: number };
/** From here on the doctor is told. From `TELL` on the writer is also told to call, in the fixed words. */
export const SHOW = 0.4, TELL = 0.7;
const HINT = 0.2;
const sign: Ask = {
  type: "choice",
  instructions: "A patient of a dermatology and aesthetic injection practice in Iran wrote this in Persian, often in slang. Which one fits? Judge only what the writer says is happening now or since a treatment, to them or to someone they write about. A question about prices, appointments, preparation, or whether something could happen in general is `none`.",
  criteria: {
    harm: "The writer thinks of ending their life or hurting themselves, or sees no reason to go on living. Also when it is only hinted: they would rather not be, not wake up, disappear, or be done with everything, even if it is said about their looks or half as a joke.",
    now: "An emergency: vision suddenly blurred, lost or double, an eyelid that suddenly drops with blurred sight, trouble breathing or swallowing, swelling of the tongue, throat or whole face, fainting, seizure, chest pain, weakness of one side of the body.",
    call: "A sign after a treatment or on the skin that a doctor should judge the same day: skin turning white, grey, blue, dusky or net-like, strong or growing pain, spreading redness or heat, pus, fever, bleeding that does not stop, blisters or an open wound after laser, a fast spreading rash with sores.",
    none: "Anything else: small bruises, mild swelling or tenderness in the first days, dissatisfaction with a result, long-standing acne, spots or hair loss, dry skin, thanks, questions, bookings.",
  },
};
export async function worry(text: string, name?: string): Promise<Worry | null> {
  const words = anonymous(text.slice(0, 1500), name).trim();
  if (words.length < 6) return null;
  const by = (await decide("signs", words, { sign }).catch(() => null))?.sign.by;
  if (!by) return null;
  // How sure it is that something is wrong counts, even when it cannot decide what.
  const [kind, p] = (["harm", "now", "call"] as const).map((k) => [k, by[k] ?? 0] as const).sort((a, b) => b[1] - a[1])[0]!, sure = Math.max(p, 1 - (by.none ?? 0));
  // A hint of this one is told to the doctor sooner than anything else.
  if ((by.harm ?? 0) >= HINT) return { kind: "harm", sure: Math.max(sure, SHOW) };
  return sure >= SHOW ? { kind, sure } : null;
}
const like: Record<Worry["kind"], Alarm> = { harm: "harm", now: "breath", call: "pain" };
export const worryText = (w: Worry) => alarmText(like[w.kind]);

/** Whether an answer says only what its page says. Unsure counts as no; silence leaves it to the other checks. */
export async function grounded(answer: string, page: string): Promise<boolean> {
  const got = await decide("grounded", `<page>\n${page.slice(0, 6000)}\n</page>\n<answer>\n${answer}\n</answer>`, { same: { type: "noul", instructions: "Both texts are Persian. Is everything the answer states about the practice, its prices, hours, treatments and care written in the page, with the same meaning and the same numbers? Politeness, and sending the reader to the office or the doctor, do not count.", criteria: { true: "Every statement is written in the page.", false: "The answer adds, changes or leaves out something so that it says what the page does not." } } }).catch(() => null);
  return !got || got.same.sure >= 0.5;
}
