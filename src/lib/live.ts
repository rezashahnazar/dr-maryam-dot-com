/**
 * One open line to each screen that is being looked at, so that what happens shows up within two seconds.
 *
 * Why this and not the alternatives: an outside service for live messages would be one more company that sees when a
 * patient writes. Postgres can call out by itself (LISTEN), but only over a line of its own, which a pooled Neon address
 * does not give and which would keep the database awake for every server. So each server asks one small question of two
 * numbers in memory, every second and a half, for all of its open lines together: ten screens cost what one costs, and
 * without an open screen nothing is asked and the database may sleep. A line ends after four and a half minutes, before
 * the host would cut it, and the browser opens the next one by itself. A screen nobody has touched for half an hour closes
 * its line and goes back to asking slowly, as every screen does where a line cannot be held (lib of the page: ui/live.tsx).
 */
import { many, one, pool, type Q } from "./db";
import { demo } from "./mode";
import { DUE, tick } from "./notify";

const EVERY = 1_500, LASTS = 270_000, PRESENCE = 30_000, CHECK = 60_000, MOST = 400;
export const version = () => process.env.VERCEL_DEPLOYMENT_ID ?? process.env.NEXT_DEPLOYMENT_ID ?? "here";
/** The demo on the internet keeps its practice in a file store, which is no place to ask every second. */
export const liveHere = () => !(demo() && process.env.VERCEL);

type Line = { ref: string; /** Also hears that anything at all has changed in the clinic. */ all: boolean; still: () => Promise<boolean>; say: (name: string, data: object) => void; end: () => void; t: string; from: number; checked: number };
type Hall = { lines: Set<Line>; timer?: ReturnType<typeof setTimeout>; n: string; told: string; again: number; present: number; misses: number };
const shared = globalThis as unknown as { clinicHall?: Hall };
const hall = (shared.clinicHall ??= { lines: new Set(), n: "", told: "", again: 0, present: 0, misses: 0 });

/** The two numbers that move, whether something is due, and nothing else. */
export const pulseOf = async (q: Q) => (await one<{ n: string; told: string; due: boolean }>(q, `select (select last_value from clinic.pulse)::text as n, (select last_value from clinic.told)::text as told, ${DUE} as due`))!;
const marks = async (q: Q, refs: string[]) => new Map((await many<{ person: string; t: string }>(q, "select person, max(touched)::text as t from clinic.notices where person = any($1) group by 1", [refs])).map((r) => [r.person, r.t]));
/** Remembers who has the app in front of them, so that their phone does not ring for what they can see. */
export const present = (q: Q, refs: readonly string[]) => q.query("insert into clinic.notice_prefs (person, here_at) select unnest($1::text[]), now() on conflict (person) do update set here_at = now()", [[...new Set(refs)]]);

async function round() {
  const h = hall, db = pool(), now = Date.now();
  try {
    const p = await pulseOf(db), moved = h.n !== "" && p.n !== h.n, told = p.told !== h.told;
    h.misses = 0; h.n = p.n; h.told = p.told;
    // The number moves a moment before the change can be read, so it is looked at twice more.
    if (told) h.again = 3;
    if (h.again > 0) { h.again--; const seen = await marks(db, [...new Set([...h.lines].map((l) => l.ref))]); for (const l of h.lines) { const t = seen.get(l.ref) ?? "0"; if (t !== l.t) { l.t = t; l.say("told", { t }); } } }
    if (moved) for (const l of h.lines) if (l.all) l.say("pulse", { n: p.n });
    if (p.due) void tick(db, 1_000);
    if (now - h.present > PRESENCE) { h.present = now; if (h.lines.size) await present(db, [...h.lines].map((l) => l.ref)); }
  } catch (e) {
    // The database is away. Every screen goes back to asking by itself, which is also how it finds out that the line is down.
    if (++h.misses >= 3) { console.error("Open lines were closed", e instanceof Error ? e.message.slice(0, 80) : ""); for (const l of [...h.lines]) l.end(); }
  }
  for (const l of [...h.lines]) {
    if (now - l.from > LASTS) l.end();
    else if (now - l.checked > CHECK) { l.checked = now; void l.still().then((ok) => { if (!ok) { l.say("out", {}); l.end(); } }, () => {}); }
  }
  h.timer = h.lines.size ? setTimeout(round, EVERY) : undefined;
}

/** `still` says whether this person may still listen: a closed account hears nothing more after a minute. */
export function openLine(o: { ref: string; all: boolean; t: string; n: string; still: () => Promise<boolean>; signal: AbortSignal }): Response {
  if (!liveHere() || hall.lines.size >= MOST) return new Response(null, { status: 204 });
  const text = new TextEncoder();
  let line: Line | undefined, quiet: ReturnType<typeof setInterval> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      const put = (s: string) => { try { c.enqueue(text.encode(s)); } catch { line?.end(); } };
      line = {
        ref: o.ref, all: o.all, still: o.still, t: o.t, from: Date.now(), checked: Date.now(),
        say: (name, data) => put(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`),
        end: () => { if (!hall.lines.delete(line!)) return; clearInterval(quiet); try { c.close(); } catch { /* it is closed already */ } },
      };
      hall.lines.add(line);
      put("retry: 1500\n\n");
      line.say("hello", { n: o.n, v: version(), t: o.t });
      // Something in between keeps proxies from thinking that the line is dead.
      quiet = setInterval(() => put(": \n\n"), 25_000);
      o.signal.addEventListener("abort", () => line?.end());
      if (!hall.timer) { hall.n = o.n; hall.told = ""; hall.timer = setTimeout(round, 200); }
    },
    cancel() { line?.end(); },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "private, no-store, no-transform", "X-Accel-Buffering": "no", Connection: "keep-alive" } });
}
export const openLines = () => hall.lines.size;
