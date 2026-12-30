/**
 * The ways something can reach a person, each with the same few answers: does it work here, can it reach this one, and
 * what became of it. A new one, such as an SMS service, is one more of these and nothing else: it then stands in the
 * settings beside the others, obeys the same rules and is counted in the same lists. tests/notify.test.ts adds one.
 */
import { events, patientBell, staffBell, fill, type EventId, type Facts, type Kind, type Letter, type MediumId, type Why } from "@/content/notices";
import type { Lang } from "@/content/lang";
import type { OfficeId } from "@/content/practice";
import type { Q } from "./db";
import { mailOn } from "./mail";
import { pushOn, ring } from "./push";
import type { Span } from "./notice-rules";
import type { Alert, Role } from "./staff";

/** What someone chose: for staff "push.visit.asked", for a patient "push.care". Nothing here means they never said. */
export type Prefs = { set?: Record<string, boolean | "summary">; quiet?: Span | null; /** False when even a warning may not ring at night. */ wakes?: boolean };
export type Person = {
  ref: string;
  staff: { id: string; role: Role; offices: OfficeId[]; alerts: Alert[] } | null;
  patient: string | null; visit: string | null;
  name: string; lang: Lang; email: string | null; bounced: boolean; mobile: string | null; devices: number;
  /** They have a page of their own to read it on. */
  page: boolean;
  news: boolean; newsKey: string | null; told: number; prefs: Prefs; here: boolean;
  /** Where one press ends what they asked for, if that is not the page of a patient's choices. */
  stop?: string;
};
export type Parcel = { id: string; notice: string; event: EventId; kind: Kind; person: Person; office: OfficeId | null; title: string; line: string; href: string; letter: Letter | null; at: Date; until: Date | null; campaign: string | null };
/** `usd` is what it cost, where each one has a price. */
export type Outcome = { state: "sent"; ref?: string; usd?: number } | { state: "again"; why: Why; wait?: number } | { state: "failed"; why: Why };
export type Medium = {
  id: MediumId; name: string;
  /** Lights up a phone, so quiet hours hold it back. */
  loud: boolean;
  works: () => boolean;
  reach: (p: Person) => Why | null;
  /** Hands it over, outside any transaction. May be asked twice for the same id after a crash. */
  send?: (q: Q, x: Parcel, now: Date) => Promise<Outcome>;
  /** Or writes it into a queue of its own, in the same transaction as the change it tells about. */
  queue?: (q: Q, x: Parcel) => Promise<unknown>;
};

/** What a locked phone shows. For a patient always the same sentence; for staff a line of the catalogue, never a name. */
export function bellOf(event: EventId, p: Pick<Person, "staff" | "lang">, office: Facts["office"]) {
  if (!p.staff) return patientBell[p.lang];
  return { title: staffBell, body: fill(events[event].bell ?? "خبر تازه در برنامه‌ی مطب", { office }).replace(/، مطب\s*$/, "") };
}
const names = { karaj: "کرج", tehran: "تهران" } as const;

const app: Medium = { id: "app", name: "در برنامه", loud: false, works: () => true, reach: (p) => (p.staff || p.page ? null : "no-page") };
const email: Medium = {
  id: "email", name: "ایمیل", loud: false, works: () => mailOn(), reach: (p) => (!p.email ? "no-address" : p.bounced ? "bounced" : null),
  // The outbox hands it over, tries again and takes it back. Its row has the same id as ours.
  queue: (q, x) => q.query("insert into clinic.outbox (id, kind, visit_id, email, subject, body, send_at, lang, campaign_id, choices) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) on conflict (id) do nothing",
    [x.id, events[x.event].outbox ?? "notice", x.person.visit, x.person.email, x.letter!.subject, x.letter!.body, x.at, x.person.lang, x.campaign, x.letter!.choices ?? null]),
};
const push: Medium = {
  id: "push", name: "اعلان", loud: true, works: () => pushOn(), reach: (p) => (p.devices ? null : "no-device"),
  async send(q, x, now) {
    const b = bellOf(x.event, x.person, x.office ? names[x.office] : ""), e = events[x.event];
    const r = await ring(q, { staff: x.person.staff?.id, patient: x.person.patient, visit: x.person.visit }, {
      t: b.title, b: b.body, k: x.id, l: x.person.lang, u: x.href,
      // One line on a patient's phone, however many things wait inside. For staff one line for each kind of thing.
      g: x.person.staff ? (e.join ? `${x.event}${x.office ?? ""}` : x.notice) : "matab",
    }, { until: x.until, urgent: e.kind === "now" ? "high" : e.kind === "news" ? "low" : "normal" }, now);
    return r.ok ? { state: "sent" } : r.wait !== null ? { state: "again", why: "unreachable", wait: r.wait } : { state: "failed", why: r.gone ? "gone" : "no-device" };
  },
};

/** In the order in which they are tried. */
export const media = new Map<MediumId, Medium>([app, push, email].map((m) => [m.id, m]));
export const addMedium = (m: Medium) => void media.set(m.id, m);
export const mediumName = (id: string) => media.get(id)?.name ?? id;
