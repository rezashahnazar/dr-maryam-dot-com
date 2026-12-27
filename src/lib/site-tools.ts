/** What a visitor's own agent can do for them, without a key: read what the site says and ask for a visit, under the site's own rules. */
import { faq } from "@/content/faq";
import { doctor, officeIds, offices, type OfficeId } from "@/content/practice";
import { care, fillerWarning, treatments } from "@/content/treatments";
import type { Done } from "./agents";
import { longDay } from "./days";
import type { Db } from "./db";
import { readRequest } from "./input";
import type { McpTool } from "./mcp";
import { tellOffice } from "./mail";
import { ORIGIN } from "./origin";
import { priced } from "./prices";
import { savedPrices } from "./pricebook";
import { Refused } from "./refused";
import { hoursOf, offers } from "./schedule";
import { wrongWith, type Shape } from "./schema-check";
import { bookingOpen } from "./site";
import { allow } from "./staff";
import { createRequest } from "./visits";
import { dayIn } from "./tools";

const s = (description: string, maxLength = 120) => ({ type: "string", description, maxLength }) as const;
const shape = (properties: Shape["properties"], required: readonly string[] = []): Shape => ({ type: "object", properties, required, additionalProperties: false });
export const siteTools: readonly McpTool[] = [
  { name: "clinic", title: "مطب", kind: "read", about: "Who the doctor is, both offices with address, map, working days and hours, phones, and common questions.", input: shape({}) },
  { name: "treatments", title: "درمان‌ها", kind: "read", about: "What the clinic does, in general words, and what to tell the doctor beforehand. Not medical advice: an examination decides.", input: shape({ slug: s("One treatment in full", 60) }) },
  { name: "prices", title: "قیمت‌ها", kind: "read", about: "Today's prices at each office, in tomans, with the date they were set.", input: shape({ words: s("Only items with these words, in Persian") }) },
  { name: "open_times", title: "وقت‌های خالی", kind: "read", about: "Days and start times that can be asked for now.", input: shape({ office: { type: "string", enum: officeIds, description: "Which office" } }) },
  { name: "request_visit", title: "درخواست نوبت", kind: "write", about: "Asks for a visit for a person who has agreed to it. It is a request: the office phones to confirm. Ask the person for their full name in Persian and their own Iranian mobile; never make them up, and never ask about their illness.", input: shape({ office: { type: "string", enum: officeIds, description: "Which office" }, day: s("From open_times, 2026-12-29 or 1405/10/08", 20), time: s("From open_times, such as 16:30", 5), name: s("Full name in Persian", 80), mobile: s("Their Iranian mobile", 20), email: s("Optional, for confirmation and reminder") }, ["office", "day", "name", "mobile"]) },
];
export async function useSiteTool(db: Db, name: string, input: unknown, visitor: string, later: (work: () => Promise<unknown>) => void): Promise<Done> {
  const t = siteTools.find((x) => x.name === name)!, bad = wrongWith(t.input, input ?? {}), x = (input ?? {}) as Record<string, string | undefined>;
  if (bad) return { ok: false, why: bad };
  if (!(await allow(db, `site-agent:${visitor}`, 60, 5))) return { ok: false, why: "Too many calls. Wait a few minutes." };
  try {
    if (name === "clinic") { const h = await hoursOf(db); return { ok: true, value: { doctor: doctor.latin, name_fa: doctor.name, specialty: doctor.specialty, offices: officeIds.map((o) => ({ office: o, name: offices[o].name, address: offices[o].address, map: offices[o].map, days: offices[o].daysEn, days_fa: offices[o].daysText, hours: h[o], phone: offices[o].tel })), online_booking_open: await bookingOpen(), questions: faq(true).map((q) => ({ q: q.q, a: q.a })), site: ORIGIN } }; }
    if (name === "treatments") {
      if (!x.slug) return { ok: true, value: { treatments: treatments.map((y) => ({ slug: y.slug, name: y.name, english: y.english, line: y.line, page: `${ORIGIN}/treatments/${y.slug}` })) } };
      const y = treatments.find((z) => z.slug === x.slug);
      if (!y) return { ok: false, why: `Unknown treatment. One of: ${treatments.map((z) => z.slug).join(", ")}` };
      return { ok: true, value: { name: y.name, line: y.line, steps: y.steps, tell_the_doctor_first: care[y.care].before, should_not_wait: [care[y.care].urgent, ...(y.slug === "filler" ? [fillerWarning] : [])], page: `${ORIGIN}/treatments/${y.slug}`, note: "General information, not advice for one person." } };
    }
    if (name === "prices") {
      const p = await savedPrices(db);
      if (!p) return { ok: true, value: { prices: null, note: "Prices are not published. Phone the office." } };
      const w = (x.words ?? "").split(/\s+/).filter(Boolean);
      return { ok: true, value: { as_of: p.asOf, as_of_fa: longDay(p.asOf), currency: "toman", items: priced(p).flatMap((g) => g.items.filter((i) => w.every((k) => `${i.name} ${i.note ?? ""} ${g.name}`.includes(k))).map((i) => ({ name: i.name, note: i.note, group: g.name, karaj: (p.figures[i.id]?.[0] ?? 0) * 1000 || null, tehran: (p.figures[i.id]?.[1] ?? 0) * 1000 || null }))), page: `${ORIGIN}/prices` } };
    }
    const open = await bookingOpen(), call = `Online booking is closed. Phone the office: ${officeIds.map((o) => `${o} ${offices[o].tel}`).join(", ")}.`;
    if (name === "open_times") { if (!open) return { ok: true, value: { open: false, note: call } }; const all = await offers(db); return { ok: true, value: { open: true, offices: officeIds.filter((o) => !x.office || o === x.office).map((o) => ({ office: o, days: all[o].map((d) => ({ day: d.day, day_fa: longDay(d.day), times: d.times })) })) } }; }
    if (!open) return { ok: false, why: call };
    if (!(await allow(db, `site-agent-book:${visitor}`, 6, 60))) return { ok: false, why: "Too many requests from here. Phone the office." };
    const read = readRequest({ ...x, day: dayIn(x.day), clock: x.time }, new Date(), await offers(db));
    if (!read.ok) return { ok: false, why: { office: "The office is not right.", day: "That day is not on offer. See open_times.", clock: "That time is not on offer. See open_times.", name: "Give the full name in Persian.", mobile: "The mobile is not right; it looks like 09121234567.", email: "The email is not right." }[read.why] };
    const made = await createRequest(db, read.value, "web");
    if (!made.ok) return { ok: false, why: made.why === "taken" ? "Someone has just taken that time. See open_times." : "This number already has three open requests. Phone the office." };
    if (!made.repeat) later(() => tellOffice(db, read.value.office, read.value.day));
    const o = offices[read.value.office as OfficeId];
    return { ok: true, value: { status: "requested_not_confirmed", code: made.code, day: read.value.day, day_fa: longDay(read.value.day), time: read.value.clock ?? null, office: o.name, next: `The office will phone ${read.value.mobile} to confirm. Office phone: ${o.tel}.` } };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, why: e.message };
    console.error("A visitor's tool failed", name, e instanceof Error ? e.message : e);
    return { ok: false, why: `It did not work. The person can use ${ORIGIN}/book or phone the office.` };
  }
}
