/** What a visitor's own agent can do for them, without a key: read what the site says and ask for a visit, under the site's own rules. */
import { priceGroupsEn, priceItemsEn, treatmentsEn } from "@/content/en";
import { faq } from "@/content/faq";
import { langs } from "@/content/lang";
import { doctor, officeIds, offices, type OfficeId } from "@/content/practice";
import { careIn, fillerWarningIn, officeIn, treatmentIn } from "@/content/said";
import { care, fillerWarning, treatments } from "@/content/treatments";
import type { Done } from "./agents";
import { longDay } from "./days";
import type { Db } from "./db";
import { factsOf } from "./facts";
import { readRequest } from "./input";
import type { McpTool } from "./mcp";
import { tellOffice } from "./mail";
import { ORIGIN } from "./origin";
import { priced } from "./prices";
import { savedPrices } from "./pricebook";
import { Refused } from "./refused";
import { closeness, siteAnswers } from "./questions";
import { hoursOf, offers } from "./schedule";
import { wrongWith, type Shape } from "./schema-check";
import { bookingOpen } from "./site";
import { note } from "./note";
import { allow, giveBack } from "./staff";
import { createRequest } from "./visits";
import { dayIn } from "./tools";

const s = (description: string, maxLength = 120) => ({ type: "string", description, maxLength }) as const;
const shape = (properties: Shape["properties"], required: readonly string[] = []): Shape => ({ type: "object", properties, required, additionalProperties: false });
export const siteTools: readonly McpTool[] = [
  { name: "clinic", title: "مطب", kind: "read", about: "Who the doctor is, both offices with address, map, working days and hours, phones, and common questions.", input: shape({}) },
  { name: "treatments", title: "درمان‌ها", kind: "read", about: "What the clinic does, in general words, and what to tell the doctor beforehand. Not medical advice: an examination decides.", input: shape({ slug: s("One treatment in full", 60) }) },
  { name: "answers", title: "پرسش و پاسخ", kind: "read", about: "Questions people asked on the site and the answers Dr. Hajibabaei wrote and signed, in Persian. General information, not advice for one person. Quote her with the page and the date.", input: shape({ words: s("Only answers near to these words, in Persian") }) },
  { name: "prices", title: "قیمت‌ها", kind: "read", about: "Today's prices at each office, in tomans, with the date they were set.", input: shape({ words: s("Only items with these words, in Persian or English") }) },
  { name: "open_times", title: "وقت‌های خالی", kind: "read", about: "Days and start times that can be asked for now.", input: shape({ office: { type: "string", enum: officeIds, description: "Which office" } }) },
  { name: "request_visit", title: "درخواست نوبت", kind: "write", about: "Asks for a visit for a person who has agreed to it. It is a request: the office phones to confirm. Ask the person for their full name, in Persian if they write it, and their own Iranian mobile; never make them up, and never ask about their illness.", input: shape({ office: { type: "string", enum: officeIds, description: "Which office" }, day: s("From open_times, 2026-12-29 or 1405/10/08", 20), time: s("From open_times, such as 16:30", 5), name: s("Full name, in Persian if they write it", 80), mobile: s("Their Iranian mobile", 20), email: s("Optional, for confirmation and reminder"), language: { type: "string", enum: langs, description: "What the letters about the visit are written in: fa (Persian, unless said otherwise) or en" } }, ["office", "day", "name", "mobile"]) },
];
export async function useSiteTool(db: Db, name: string, input: unknown, visitor: string, later: (work: () => Promise<unknown>) => void): Promise<Done> {
  const t = siteTools.find((x) => x.name === name)!, bad = wrongWith(t.input, input ?? {}), x = (input ?? {}) as Record<string, string | undefined>;
  if (bad) return { ok: false, why: bad };
  if (!(await allow(db, `site-agent:${visitor}`, 240, 5))) return { ok: false, why: "Too many calls. Wait a few minutes." };
  try {
    if (name === "clinic") { const h = await hoursOf(db), f = await factsOf(db); return { ok: true, value: { doctor: doctor.latin, name_fa: doctor.name, specialty: doctor.specialty, board: doctor.boardEn, board_fa: doctor.board, training: doctor.trainingEn, training_fa: doctor.training, medical_council_number: f.council, visit_fee_toman: f.visit, answers_in_english: f.english, offices: officeIds.map((o) => ({ office: o, name: offices[o].name, address: officeIn("fa", o, f.unit[o]).address, address_en: `${officeIn("en", o, f.unit[o]).address}, ${offices[o].nameEn}`, map: offices[o].map, days: offices[o].daysEn, days_fa: offices[o].daysText, hours: h[o], phone: offices[o].tel })), online_booking_open: await bookingOpen(), questions: faq(true).map((q) => ({ q: q.q, a: q.a })), questions_en: faq(true, {}, "en"), site: ORIGIN, site_en: `${ORIGIN}/en` } }; }
    if (name === "treatments") {
      if (!x.slug) return { ok: true, value: { treatments: treatments.map((y) => ({ slug: y.slug, name: y.name, english: treatmentIn("en", y).name, line: y.line, line_en: treatmentIn("en", y).line, page: `${ORIGIN}/treatments/${y.slug}`, page_en: `${ORIGIN}/en/treatments/${y.slug}` })) } };
      const y = treatments.find((z) => z.slug === x.slug);
      if (!y) return { ok: false, why: `Unknown treatment. One of: ${treatments.map((z) => z.slug).join(", ")}` };
      return { ok: true, value: { name: y.name, line: y.line, steps: y.steps, tell_the_doctor_first: care[y.care].before, should_not_wait: [care[y.care].urgent, ...(y.slug === "filler" ? [fillerWarning] : [])], page: `${ORIGIN}/treatments/${y.slug}`, english: { name: treatmentIn("en", y).name, line: treatmentIn("en", y).line, steps: treatmentIn("en", y).steps, tell_the_doctor_first: careIn("en", y.care).before, should_not_wait: [careIn("en", y.care).urgent, ...(y.slug === "filler" ? [fillerWarningIn("en")] : [])], page: `${ORIGIN}/en/treatments/${y.slug}` }, note: "General information, not advice for one person." } };
    }
    if (name === "answers") {
      const all = await siteAnswers(), w = (x.words ?? "").trim(), near = w ? all.map((a) => ({ a, n: closeness(w, `${a.title} ${a.answer.slice(0, 200)}`) + (a.title.includes(w) ? 1 : 0) })).filter((y) => y.n > 0.08).sort((p, q) => q.n - p.n).map((y) => y.a) : all;
      return { ok: true, value: { answered_by: doctor.name, answers: near.slice(0, w ? 8 : 40).map((a) => ({ question: a.title, ...(w ? { answer: a.answer } : {}), answered_on_fa: longDay(a.published_at.toISOString().slice(0, 10)), page: `${ORIGIN}/ask/${a.slug}` })), ...(!w && { note: "Send words to read the answers themselves." }) } };
    }
    if (name === "prices") {
      const p = await savedPrices(db);
      if (!p) return { ok: true, value: { prices: null, note: "Prices are not published. Phone the office." } };
      const w = (x.words ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      return { ok: true, value: { as_of: p.asOf, as_of_fa: longDay(p.asOf), currency: "toman", items: priced(p).flatMap((g) => g.items.filter((i) => w.every((k) => `${i.name} ${i.note ?? ""} ${g.name} ${priceItemsEn[i.id]?.name ?? ""} ${priceGroupsEn[g.id] ?? ""}`.toLowerCase().includes(k))).map((i) => ({ name: i.name, name_en: priceItemsEn[i.id]?.name, note: i.note, note_en: priceItemsEn[i.id]?.note, group: g.name, karaj: (p.figures[i.id]?.[0] ?? 0) * 1000 || null, tehran: (p.figures[i.id]?.[1] ?? 0) * 1000 || null }))), page: `${ORIGIN}/prices`, page_en: `${ORIGIN}/en/prices` } };
    }
    const open = await bookingOpen(), call = `Online booking is closed. Phone the office: ${officeIds.map((o) => `${o} ${offices[o].tel}`).join(", ")}.`;
    if (name === "open_times") { if (!open) return { ok: true, value: { open: false, note: call } }; const all = await offers(db); return { ok: true, value: { open: true, offices: officeIds.filter((o) => !x.office || o === x.office).map((o) => ({ office: o, days: all[o].map((d) => ({ day: d.day, day_fa: longDay(d.day), times: d.times })) })) } }; }
    if (!open) return { ok: false, why: call };
    // One company's assistants all call from a few addresses. Only what is saved counts here; each mobile has its own limit.
    const key = `site-agent-book:${visitor}`;
    if (!(await allow(db, key, 40, 60))) return { ok: false, why: "Too many requests from here. Phone the office." };
    const read = readRequest({ ...x, day: dayIn(x.day), clock: x.time, lang: x.language }, new Date(), await offers(db));
    if (!read.ok) return giveBack(db, key).then(() => ({ ok: false as const, why: { office: "The office is not right.", day: "That day is not on offer. See open_times.", clock: "That time is not on offer. See open_times.", name: "Give the full name, first and last.", mobile: "The mobile is not right; it looks like 09121234567.", email: "The email is not right." }[read.why] }));
    const made = await createRequest(db, read.value, "web");
    if (!made.ok || made.repeat) await giveBack(db, key);
    if (!made.ok) return { ok: false, why: made.why === "taken" ? "Someone has just taken that time. See open_times." : "This number already has three open requests. Phone the office." };
    if (!made.repeat) later(() => tellOffice(db, read.value.office, read.value.day, read.value.lang, made.id));
    const o = offices[read.value.office as OfficeId];
    return { ok: true, value: { status: "requested_not_confirmed", code: made.code, day: read.value.day, day_fa: longDay(read.value.day), time: read.value.clock ?? null, office: o.name, next: `The office will phone ${read.value.mobile} to confirm. Office phone: ${o.tel}.` } };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, why: e.message };
    note(`A visitor's tool failed: ${name}`, e);
    return { ok: false, why: `It did not work. The person can use ${ORIGIN}/book or phone the office.` };
  }
}
