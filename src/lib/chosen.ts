/** What the field on the public site asks a model, when a sentence was too free for the visitor's own browser. */
import type { Slug } from "@/content/lexicon";
import { treatments } from "@/content/treatments";
import { anonymous } from "./ai";
import { needs, understand, type Found, type Need } from "./concierge";
import { decide } from "./model";

const NEEDS: Record<Need | "none", string> = {
  price: "What something costs here.", time: "Getting, or asking for, an appointment.", place: "Where an office is, its days, hours or phone number.", treatment: "A skin or hair concern, or a treatment, and what is done for it here.",
  before: "What to prepare, avoid or tell the doctor before a treatment, including pregnancy and medicines.", result: "How good, sure or lasting a result is.", pay: "How to pay.", mine: "Their own existing appointment, record, plan, membership card or credit.", doctor: "Who the doctor is, her training and licence.",
  none: "Something else, or it cannot be told.",
};
/** What a sentence is about, chosen by a model from what this practice does. Below this it is a guess, and a person should answer. */
const ENOUGH = 0.45;
export async function chosen(text: string): Promise<Found | null> {
  const got = await decide("find", anonymous(text), {
    need: { type: "choice", instructions: "A visitor typed this on the website of a dermatologist in Iran, in Persian, English, or Persian written with Latin letters. What do they want to know?", criteria: NEEDS },
    about: { type: "choice", instructions: "Which of the treatments or concerns of this practice is the sentence about? Choose none when it names or describes none of them.", criteria: { ...Object.fromEntries(treatments.map((t) => [t.slug, `${t.english}. ${t.name}. ${t.line}`])), none: "None of these, or it cannot be told." } },
  });
  if (!got) return null;
  const need = got.need.sure >= ENOUGH && needs.includes(got.need.choice as Need) ? (got.need.choice as Need) : null, about = got.about.sure >= ENOUGH && got.about.choice !== "none" ? [got.about.choice as Slug] : [];
  if (!need && !about.length) return null;
  const near = understand(text);
  return { need: need ?? "treatment", about: about.length ? about : (near?.about ?? []), ...(near?.office && { office: near.office }), ...(near?.day && { day: near.day }), sure: true };
}
