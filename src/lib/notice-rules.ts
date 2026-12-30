/**
 * Whether one thing goes to one person by one medium, when, and why not. Nothing here reads a database or a clock, so
 * every rule can be tried by writing the case down. The order is part of the rule: what the practice decided comes before
 * what the person chose, that before what is possible, and the hour comes last.
 */
import type { Event, Why } from "@/content/notices";
import { addDays, clockNow, today } from "./days";

/** "22:00" to "09:00" passes midnight. The same hour twice means never. */
export type Span = { from: string; to: string };
/** Tehran, which has kept one offset all year since 2022. */
const moment = (day: string, clock: string) => new Date(`${day}T${clock}:00+03:30`);
export const within = (s: Span, at: Date) => { const c = clockNow(at); return s.from === s.to ? false : s.from < s.to ? c >= s.from && c < s.to : c >= s.from || c < s.to; };
/** The end of a span that holds this moment. */
export const endOf = (s: Span, at: Date) => { const d = today(at), end = moment(d, s.to); return end > at ? end : moment(addDays(d, 1), s.to); };

export type Case = {
  event: Pick<Event, "kind" | "to" | "wakes">;
  /** A loud medium lights up a phone. A letter waits quietly, whatever the hour. */
  loud: boolean;
  /** The medium works here at all. */
  connected: boolean;
  /** The practice sends this event this way. */
  on: boolean;
  practice: { quiet: Span; news: Span & { max: number; days: number; off?: boolean }; /** Whether an office is open now, and if not, when one opens next. */ opens: Date | null };
  person: {
    /** Why this medium cannot reach them, or null. */
    reach: Why | null;
    /** What they chose for this event and this medium; undefined when they never said. */
    choice: boolean | "summary" | undefined;
    /** What holds when they never said. */
    usual: boolean;
    /** Their yes to news and offers. */
    news: boolean;
    /** How many pieces of news they were told in the days that count, in all media together. */
    told: number;
    quiet: Span | null;
    /** They agreed to be woken for a warning. */
    wakes: boolean;
    /** The app is open in front of them. */
    here: boolean;
  };
  now: Date; at: Date; until: Date | null;
};
export type Verdict = { go: true; at: Date; why: Why | null } | { go: false; why: Why };
/** Long enough to see it on the screen that is already open. */
export const GLANCE = 45_000;

export function decide(c: Case): Verdict {
  const no = (why: Why): Verdict => ({ go: false, why }), { event: e, person: p, practice: r } = c, news = e.kind === "news";
  if (!c.connected) return no("unconnected");
  if (!c.on) return no("event-off");
  if (news && r.news.off) return no("paused");
  if (news && !p.news) return no("no-consent");
  if (p.choice === "summary") return no("in-summary");
  if (p.choice === false) return no("chose-off");
  if (p.choice === undefined && !p.usual) return no("not-chosen");
  if (p.reach) return no(p.reach);
  if (news && p.told >= r.news.max) return no("ceiling");

  let at = c.at > c.now ? c.at : c.now, why: Why | null = null;
  const later = (to: Date, because: Why) => { if (to > at) { at = to; why = because; } };
  const rings = c.loud && !(e.wakes && p.wakes);
  // One wait can end inside another, so they are looked at until nothing moves.
  for (let i = 0, was = 0; i < 6 && was !== at.getTime(); i++) {
    was = at.getTime();
    if (news && !within(r.news, at)) later(endOf({ from: r.news.to, to: r.news.from }, at), "daytime");
    if (rings && e.to !== "patient" && e.kind === "know" && r.opens) later(r.opens, "closed");
    if (rings && p.quiet && within(p.quiet, at)) later(endOf(p.quiet, at), "quiet");
  }
  if (c.loud && p.here && at.getTime() - c.now.getTime() < GLANCE) later(new Date(c.now.getTime() + GLANCE), "here");
  if (c.until && at >= c.until) return no("late");
  return { go: true, at, why };
}

/** How long to wait before the next try: a minute, then twice as long each time, up to an hour. */
export const nextTry = (tries: number, asked = 0) => Math.max(asked, Math.min(60, 2 ** Math.max(0, tries - 1)) * 60_000);
