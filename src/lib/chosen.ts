/** What the field on the public site asks a model, when a sentence was too free for the visitor's own browser. */
import type { Slug } from "@/content/lexicon";
import { treatments } from "@/content/treatments";
import { anonymous } from "./ai";
import { subject, understand, type Found, type Topic } from "./concierge";
import { decide, type Decided } from "./model";

/** The same subjects the browser knows, each in words a model can choose by. */
const SUBJECTS = {
  "price": "What a treatment or service costs here, or the price list.", "price.visit": "What a visit or examination itself costs.", "time": "Getting an appointment, or when one is free.",
  "place.address": "Where the office is, its address, or how to get there.", "place.phone": "The phone number of the office, or how to call it.", "place.hours": "On which days or hours the office is open, or when the doctor is there.", "place.day": "Whether an office is open, or in which city the doctor is, on one certain day such as today.", "place.else": "Whether there is an office in a city other than Karaj or Tehran.",
  "treatment": "A skin or hair concern of theirs, or a treatment: whether it is done here and what it is for.", "services": "Which treatments are done here in general.", "before": "What to prepare, avoid or tell the doctor before a treatment, including pregnancy and medicines.", "after": "What to do or avoid after a treatment, and how recovery goes.", "result": "Whether a result is guaranteed, permanent, or how long it lasts.",
  "ask": "A medical question whose answer depends on the person: pain, side effects, risks, number of sessions, which treatment suits them, why something happens, or a mark that is changing.",
  "pay": "How to pay: card, cash or transfer.", "pay.parts": "Paying in instalments.", "mine": "Their own existing appointment, record, plan, membership card or credit.",
  "doctor.studied": "Where the doctor studied, graduated or was trained.", "doctor.board": "Whether she is a specialist, board-certified or qualified, or looking for a dermatologist.", "doctor.who": "Who the doctor is, in general.", "doctor.years": "Her years of experience or her age.", "doctor.number": "Her medical council or licence number.", "doctor.insta": "Her Instagram page.", "doctor.woman": "Whether the doctor is a woman.",
  "other.parking": "Parking.", "other.insurance": "Insurance.", "other.online": "A consultation online or by phone or video.", "other.messenger": "WhatsApp, Telegram or email.", "other.gift": "Gift cards.", "other.lift": "An elevator or wheelchair access.", "other.kids": "Treating babies or children.",
  "other.unlisted": "Whether something is done here that is not among skin injections, CO2 laser, subcision, moles, skin tags, biopsy, acne, melasma or hair loss, such as laser hair removal, hair transplant, facials, tattoos or nose surgery.",
  "other": "Another practical or personal question about this practice or this doctor.",
} satisfies Partial<Record<Topic, string>>;
/** What a sentence is about, chosen by a model from what this practice does. Below this it is a guess, and a person should answer. */
const ENOUGH = 0.45;
/** The likeliest side of the likeliest subject. A vote split between "what a visit costs" and "what it costs" is still about money. What the site does not say is counted one by one: parking and children have nothing in common. */
export function likeliest(got: Decided): Topic | null {
  const by = Object.entries(got.by ?? { [got.choice ?? ""]: got.sure }).filter(([k]) => Object.hasOwn(SUBJECTS, k)) as [Topic, number][], sum = new Map<string, number>();
  const group = (k: Topic) => (k.startsWith("other") ? k : subject(k));
  for (const [k, n] of by) sum.set(group(k), (sum.get(group(k)) ?? 0) + n);
  const [first] = [...sum].sort((a, b) => b[1] - a[1]);
  if (!first || first[1] < ENOUGH || first[1] <= (got.by?.none ?? 0)) return null;
  return by.filter(([k]) => group(k) === first[0]).sort((a, b) => b[1] - a[1])[0]![0];
}
/** Null when it is about nothing here, and undefined when no answer came at all. */
export async function chosen(text: string): Promise<Found | null | undefined> {
  const got = await decide("find", anonymous(text), {
    topic: { type: "choice", instructions: "A visitor typed this on the website of a dermatologist in Iran, in Persian, English, or Persian written with Latin letters. What do they want to know?", criteria: { ...SUBJECTS, none: "It has nothing to do with this practice, or it cannot be told." } },
    about: { type: "choice", instructions: "Which of the treatments or concerns of this practice is the sentence about? Choose none when it names or describes none of them.", criteria: { ...Object.fromEntries(treatments.map((t) => [t.slug, `${t.english}. ${t.name}. ${t.line}`])), none: "None of these, or it cannot be told." } },
  });
  if (!got) return undefined;
  const topic = likeliest(got.topic), about = got.about.sure >= ENOUGH && got.about.choice !== "none" ? [got.about.choice as Slug] : [];
  if (!topic && !about.length) return null;
  const near = understand(text);
  return { topic: topic ?? "treatment", about: about.length ? about : (near?.about ?? []), ...(near?.office && { office: near.office }), ...(near?.day && { day: near.day }), sure: true };
}
