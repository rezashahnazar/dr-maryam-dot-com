/**
 * Keeps an answer of the assistant alive while people come and go. The work belongs to a row and not to a request: what it
 * shows is written down in small numbered pieces, so a locked phone, a page opened again or a second device asks for
 * everything after the last piece it has. Each finished step is written down too, so work that was cut off goes on from
 * there. A card leaves 'open' exactly once, so nothing is ever done twice.
 */
import { randomUUID } from "node:crypto";
import type { ModelMessage } from "ai";
import { cardWhy, NAME, type Card, type CardState, type Part, type Turn, type TurnState, type Why } from "@/content/assistant";
import { mayOpen } from "./access";
import { runTool } from "./agents";
import { may } from "./ai";
import { asking, converse, history, SECONDS, situation, Stop, type Hands } from "./assistant";
import { clockNow } from "./days";
import { isId, many, one, type Db, type Q } from "./db";
import { mind, mindName, whyEnded } from "./engine";
import { note as logged } from "./note";
import { clinicalOn, demo } from "./mode";
import { patientOf } from "./patients";
import { carryOut, prepare, type Done } from "./prepare";
import { Refused } from "./refused";
import { keepRun, moneyLeft, type Run } from "./runs";
import { allow, sha, type Staff } from "./staff";
import { through } from "./through";
import { toolsHere } from "./tools";
import { Veil, type Marks } from "./veil";
import { alarmIn, alarmText } from "./warning";

/** In milliseconds: how often a worker says that it is alive, when it is taken for dead, how long pieces are gathered. */
const BEAT = 1_500, DEAD = 15_000, GATHER = 90;
const CARD_HOURS = 2, MOST_CARDS = 6, MOST_WORDS = 1_200;
/** How much one person may ask in ten minutes and in a day. */
export const OFTEN = 30, DAILY = 300;

const shared = globalThis as unknown as { clinicTurns?: Map<string, AbortController>; clinicWaits?: Map<string, Set<() => void>> };
/** The answers being made in this very process, for stopping one at once. */
const live = (shared.clinicTurns ??= new Map()), waits = (shared.clinicWaits ??= new Map());
const wake = (turn: string) => { for (const f of waits.get(turn) ?? []) f(); };
class Halted extends Error {}
/** Someone else took this work over, or the conversation was thrown away. Nothing more is written. */
class LetGo extends Error {}

/** What this person may do here, as one word. When it changes, a new conversation begins. */
const rights = (s: Staff) => `${s.role} ${[...s.offices].sort().join(" ")} ${clinicalOn() ? 1 : 0}`;
type TurnRow = { id: string; thread_id: string; state: TurnState; why: Why | null; asked: string; place: string; said: ModelMessage[]; steps: number; at: Date };
const OWN = "from clinic.turns u join clinic.threads h on h.id = u.thread_id where u.id = $1 and h.staff_id = $2";

/* asking */
export type Asked = { turn: string; thread: string; work?: Promise<void> } | { why: Why; turn?: string; thread?: string };
export async function ask(db: Db, s: Staff, x: { id: string; thread?: string | null; text: string; place: string }): Promise<Asked> {
  const text = x.text.replace(/\s+/g, " ").trim().slice(0, MOST_WORDS);
  if (!isId(x.id) || !text) return { why: "mixed" };
  // The same press, sent twice.
  const same = await one<{ thread: string }>(db, `select u.thread_id as thread ${OWN}`, [x.id, s.id]);
  if (same) return { turn: x.id, thread: same.thread };
  const no = await closed(db);
  if (no) return { why: no };
  if (!demo()) { if (!(await allow(db, `assistant:${s.id}`, OFTEN, 10))) return { why: "often" }; if (!(await allow(db, `assistant-day:${s.id}`, DAILY, 1440))) return { why: "day" }; }
  await forgetOld(db);
  const old = isId(x.thread) ? await one<{ id: string }>(db, "update clinic.threads set used_at = now() where id = $1 and staff_id = $2 and may = $3 returning id", [x.thread, s.id, rights(s)]) : undefined;
  const thread = old?.id ?? randomUUID(), worker = randomUUID();
  if (!old) await db.query("insert into clinic.threads (id, staff_id, may) values ($1, $2, $3)", [thread, s.id, rights(s)]);
  const now = await one<{ id: string }>(db, "select id from clinic.turns where thread_id = $1 and state = 'running'", [thread]);
  if (now && !(await mend(db, now.id))) return { why: "other", turn: now.id, thread };
  try {
    await db.query("insert into clinic.turns (id, thread_id, asked, place, worker) values ($1, $2, $3, $4, $5)", [x.id, thread, text, /^\/clinic[\w/-]*$/.test(x.place) ? x.place.slice(0, 120) : "/clinic", worker]);
  } catch (e) {
    if (!/unique|duplicate/i.test((e as Error).message)) throw e;
    // This very press came in twice at once, and the first one has made its conversation already.
    const same = await one<{ thread: string }>(db, `select u.thread_id as thread ${OWN}`, [x.id, s.id]);
    if (same) { if (!old && same.thread !== thread) await db.query("delete from clinic.threads where id = $1", [thread]); return { turn: x.id, thread: same.thread }; }
    // The other device was quicker by a moment.
    const first = await one<{ id: string }>(db, "select id from clinic.turns where thread_id = $1 and state = 'running'", [thread]);
    if (!first) throw e;
    return first.id === x.id ? { turn: x.id, thread } : { why: "other", turn: first.id, thread };
  }
  return { turn: x.id, thread, work: work(db, s, x.id, worker) };
}
/** Why nothing may be asked just now, whoever asks. */
async function closed(db: Q): Promise<Why | null> { return !(await may(db, "assistant")) ? "off" : !(await moneyLeft(book(db))) ? "day" : null; }
/** The demo costs nothing and writes no book. */
const book = (db: Q) => (demo() ? undefined : db), note = (db: Q, r: Omit<Run, "kind">) => keepRun({ kind: "assistant", ...r }, book(db));
/** Goes on with an answer that broke off or was stopped, from its last finished step. */
export async function goOn(db: Db, s: Staff, id: string): Promise<Asked> {
  const t = isId(id) ? await one<{ thread: string; may: string; last: string }>(db, `select u.thread_id as thread, h.may, (select id from clinic.turns where thread_id = h.id order by at desc limit 1) as last ${OWN}`, [id, s.id]) : undefined;
  if (!t || t.may !== rights(s) || t.last !== id) return { why: "lost" };
  const no = await closed(db);
  if (no) return { why: no };
  await mend(db, id);
  const worker = randomUUID(), mine = await one(db, "update clinic.turns set state = 'running', why = null, stop = false, worker = $2, beat_at = now(), ended_at = null where id = $1 and state in ('failed', 'stopped') returning id", [id, worker]);
  return { turn: id, thread: t.thread, ...(mine ? { work: work(db, s, id, worker) } : {}) };
}
export async function stop(db: Db, s: Staff, id: string) {
  const row = isId(id) ? await one(db, "update clinic.turns u set stop = true from clinic.threads h where u.id = $1 and h.id = u.thread_id and h.staff_id = $2 and u.state = 'running' returning u.id", [id, s.id]) : undefined;
  if (row) live.get(id)?.abort(new Halted());
}
/** Throws a conversation away, with everything in it. Work that is still going on finds nothing to write to and ends. */
export async function forget(db: Db, s: Staff, thread: string) {
  if (!isId(thread)) return;
  for (const t of await many<{ id: string }>(db, "select u.id from clinic.turns u join clinic.threads h on h.id = u.thread_id where h.id = $1 and h.staff_id = $2 and u.state = 'running'", [thread, s.id])) live.get(t.id)?.abort(new LetGo());
  await db.query("delete from clinic.threads where id = $1 and staff_id = $2", [thread, s.id]);
}
export const forgetOld = (q: Q) => q.query("delete from clinic.threads where used_at < now() - interval '1 day'");

/** An answer whose worker has gone silent is said to be broken off. True when nobody is working on it. */
async function mend(db: Db, id: string) {
  const dead = await one(db, "update clinic.turns set state = 'failed', why = 'cut', worker = null, ended_at = now() where id = $1 and state = 'running' and beat_at < now() - make_interval(secs => $2) returning id", [id, DEAD / 1000]);
  if (dead) await addParts(db, id, null, [{ t: "end", state: "failed", why: "cut" }]);
  return Boolean(dead) || !(await one(db, "select 1 from clinic.turns where id = $1 and state = 'running'", [id]));
}
/** Pieces take the next numbers, and only from whoever still has this work. */
const addParts = async (q: Q, id: string, worker: string | null, parts: readonly Part[]) => Boolean(await one(q, `insert into clinic.turn_parts (turn_id, n, part) select u.id, (select coalesce(max(n), 0) from clinic.turn_parts where turn_id = u.id) + x.i, x.p
  from clinic.turns u, jsonb_array_elements($3::jsonb) with ordinality x(p, i) where u.id = $1 and u.worker is not distinct from $2::uuid returning 1`, [id, worker, JSON.stringify(parts)]));

/* working */
async function work(db: Db, s: Staff, id: string, worker: string): Promise<void> {
  const stopper = new AbortController(), limit = AbortSignal.timeout(SECONDS * 1000), signal = AbortSignal.any([stopper.signal, limit]), from = Date.now();
  live.set(id, stopper);
  let queue: Part[] = [], tail: Promise<unknown> = Promise.resolve(), clock: ReturnType<typeof setTimeout> | undefined;
  const flush = () => { clearTimeout(clock); clock = undefined; const now = queue; queue = []; if (now.length) tail = tail.then(async () => { if (!(await addParts(db, id, worker, now))) stopper.abort(new LetGo()); wake(id); }).catch((e: Error) => { logged("A piece of an answer was not kept", e); stopper.abort(new LetGo()); }); return tail; };
  const emit = (p: Part) => { queue.push(p); clock ??= setTimeout(() => void flush(), GATHER); };
  const beat = setInterval(() => void one<{ stop: boolean }>(db, "update clinic.turns set beat_at = now() where id = $1 and worker = $2 and state = 'running' returning stop", [id, worker]).then((r) => { if (!r) stopper.abort(new LetGo()); else if (r.stop) stopper.abort(new Halted()); }, () => {}), BEAT);
  let end: { state: TurnState; why?: Why } = { state: "failed", why: "broken" };
  try {
    const t = (await one<TurnRow & { marks: Marks }>(db, "select u.*, h.marks from clinic.turns u join clinic.threads h on h.id = u.thread_id where u.id = $1", [id]))!;
    const veil = new Veil(db, s, t.marks), before = await many<{ said: ModelMessage[] }>(db, "select said from clinic.turns where thread_id = $1 and at < $2 order by at", [t.thread_id, t.at]);
    const place = /^\/clinic\/patients\/([0-9a-f-]{36})$/.exec(t.place)?.[1], open = place ? await mayOpen(db, s, place).then(() => patientOf(db, place), () => undefined) : undefined;
    const at = situation(s, t.place, clockNow(), clinicalOn(), open && veil.person(open.id, open.name));
    let said = t.said.slice(1), steps = t.steps;
    const again = t.said.length > 0, question: ModelMessage = t.said[0] ?? (await questionOf(db, t, veil));
    if (!again) {
      const sign = alarmIn(t.asked);
      if (sign) emit({ t: "warn", words: alarmText(sign) });
      await save([question], 0, 0);
    }
    async function save(all: ModelMessage[], n: number, tokens: number) {
      // One statement, so an answer that goes on later never finds a mark that nobody wrote down.
      const kept = await one(db, "with m as (update clinic.threads set marks = $5, used_at = now() where id = $6) update clinic.turns set said = $3, steps = $4, tokens = tokens + $7 where id = $1 and worker = $2 returning id", [id, worker, JSON.stringify(all), n, JSON.stringify(veil.marks), t.thread_id, tokens]);
      if (!kept) { stopper.abort(new LetGo()); throw new LetGo(); }
    }
    const hands = handsOf(db, s, id);
    for (let attempt = 0; ; attempt++) {
      if (again || attempt) { await db.query("delete from clinic.turn_cards where turn_id = $1 and step >= $2 and state = 'open'", [id, steps]); emit({ t: "back", i: steps }); }
      const model = mindName(attempt > 0), began = Date.now();
      let last = began;
      try {
        const out = await converse({
          model: mind(attempt > 0), at, veil, hands, emit, signal, before: [...history(before.map((b) => b.said)), question], said, steps,
          may: async () => (await closed(db)) ?? (await changed(db, s)),
          // The pieces of a step are written before the step itself: whoever goes on from it finds them all.
          keep: async (x) => { said = x.said; steps = x.steps; await flush(); await save([question, ...x.said], x.steps, x.tokens); last = Date.now(); await note(db, { model, ok: true, ms: x.ms, tokens: x.tokens, usd: x.usd }); },
        });
        end = { state: "done", ...out };
        if (out.why) end.state = "failed";
        break;
      } catch (e) {
        if (stopper.signal.aborted) throw stopper.signal.reason;
        if (e instanceof Stop) { end = { state: "failed", why: e.why }; break; }
        const x = limit.aborted ? ({ run: "slow", why: "slow" } as const) : whyEnded(e);
        await note(db, { model, ok: false, why: x.run, ms: Date.now() - last });
        console.error("An answer broke off", x.run, e instanceof Error ? e.name : "");
        end = { state: "failed", why: x.why };
        // Once more, with the other model, from the last finished step and without what the first one thought.
        if (attempt || limit.aborted || x.run === "resting" || Date.now() - from > (SECONDS - 15) * 1000) break;
        said = history([said], Infinity);
      }
    }
  } catch (e) {
    if (e instanceof LetGo) { clearInterval(beat); clearTimeout(clock); live.delete(id); return; }
    if (e instanceof Halted) end = { state: "stopped" };
    else { logged("An answer failed", e); end = { state: "failed", why: "broken" }; }
  }
  clearInterval(beat);
  await flush();
  if (end.state === "done" && (await one(db, "select 1 from clinic.turn_cards where turn_id = $1 and state = 'open'", [id]).catch(() => undefined))) end.state = "waiting";
  // The last piece and the new state in one statement: nobody sees one without the other.
  await db.query(`with u as (update clinic.turns set state = $3, why = $4, worker = null, ended_at = now() where id = $1 and worker = $2 returning id)
    insert into clinic.turn_parts (turn_id, n, part) select id, (select coalesce(max(n), 0) + 1 from clinic.turn_parts where turn_id = $1), $5 from u`, [id, worker, end.state, end.why ?? null, JSON.stringify({ t: "end", ...end })]).catch((e) => logged("An answer was not closed", e));
  live.delete(id); wake(id);
}
/** What the person typed, with every name in it hidden, and what became of the cards since they last wrote. */
async function questionOf(db: Db, t: TurnRow, veil: Veil): Promise<ModelMessage> {
  const pressed = await many<{ tool: string; state: CardState; lines: [string, string][] }>(db, "select k.tool, k.state, k.lines from clinic.turn_cards k join clinic.turns u on u.id = k.turn_id where u.thread_id = $1 and k.closed_at > coalesce((select max(at) from clinic.turns where thread_id = $1 and at < $2), '-infinity') order by k.closed_at", [t.thread_id, t.at]);
  const since = await Promise.all(pressed.map(async (k) => `${k.tool}: ${k.state === "done" ? "the person pressed it and it is done" : k.state === "failed" ? "the person pressed it and it did not work" : "no longer on offer"} (${String(await veil.hide(k.lines.map(([a, b]) => `${a} ${b}`).join("، ")))})`));
  return asking(veil, t.asked, since);
}
/** Whether this person was signed out, or may do something else than when they asked. */
async function changed(db: Q, s: Staff): Promise<Why | null> { const now = await one<Staff>(db, "select id, name, role, offices from clinic.staff where id = $1 and active", [s.id]); return !now ? "out" : rights(now) !== rights(s) ? "lost" : null; }
function handsOf(db: Db, s: Staff, turn: string): Hands {
  const sure = async () => { const no = await changed(db, s); if (no) throw new Stop(no); };
  return {
    tools: toolsHere(s),
    look: async (t, input) => { await sure(); return through.run({ agent: NAME }, () => runTool(db, s, t, input)); },
    card: async (t, input, step) => {
      await sure();
      const p = await prepare(db, s, t.name, input), mark = sha(JSON.stringify([p.tool, p.lines]));
      if ((await one<{ n: number }>(db, "select count(*)::int as n from clinic.turn_cards where turn_id = $1 and mark <> $2", [turn, mark]))!.n >= MOST_CARDS) throw new Refused("Six cards are on the screen already. Ask the person to look at those first.");
      // The very same card may be there already: its state is what the person has made of it.
      await db.query("insert into clinic.turn_cards (turn_id, tool, input, lines, mark, step, until) values ($1, $2, $3, $4, $5, $6, now() + make_interval(hours => $7)) on conflict (turn_id, mark) do nothing", [turn, p.tool, JSON.stringify(p.input), JSON.stringify(p.lines), mark, step, CARD_HOURS]);
      const row = (await one<{ id: string; state: CardState }>(db, "select id, state from clinic.turn_cards where turn_id = $1 and mark = $2", [turn, mark]))!;
      return { clash: p.lines.some(([a]) => a === "هم‌زمان با"), card: { id: row.id, title: p.title, lines: p.lines, state: row.state, about: p.about, ...(p.danger && { danger: true as const }) } satisfies Card };
    },
  };
}

/* watching */
const turnOf = async (q: Q, s: Staff, id: string) => (isId(id) ? one<{ state: TurnState }>(q, `select u.state ${OWN}`, [id, s.id]) : undefined);
export type Numbered = { n: number; part: Part };
/** Everything after a piece, as it comes, until the answer has ended or nobody listens any more. Null now and then, for keeping the line open. */
export async function* follow(db: Db, s: Staff, id: string, after: number, signal: AbortSignal): AsyncGenerator<Numbered | null> {
  let last = after, quiet = Date.now(), looked = Date.now();
  while (!signal.aborted) {
    // The state is read before the pieces: an answer that has ended has written all of them.
    const t = await turnOf(db, s, id);
    if (!t) return;
    const rows = await many<Numbered>(db, "select n, part from clinic.turn_parts where turn_id = $1 and n > $2 order by n", [id, last]);
    for (const r of rows) { yield r; last = r.n; quiet = Date.now(); }
    if (t.state !== "running") return;
    if (Date.now() - looked > 5_000) { looked = Date.now(); if (await mend(db, id)) continue; }
    if (Date.now() - quiet > 10_000) { quiet = Date.now(); yield null; }
    // Woken at once by a worker in this process, and otherwise looking again by itself.
    await new Promise<void>((ok) => { const set = waits.get(id) ?? new Set(), done = () => { clearTimeout(timer); set.delete(done); if (!set.size) waits.delete(id); signal.removeEventListener("abort", done); ok(); }, timer = setTimeout(done, live.has(id) ? 1_000 : 350); set.add(done); waits.set(id, set); signal.addEventListener("abort", done, { once: true }); });
  }
}
export type Snapshot = { thread: string; turns: Turn[] };
/** The conversation as it stands, for a page that was opened again. Without its number: the last one of this person, wherever it was held. */
export async function snapshot(db: Db, s: Staff, thread: string | null): Promise<Snapshot | null> {
  // In the demo everyone is the same four people, so there a conversation is found only by whoever knows its number.
  if (!isId(thread) && demo()) return null;
  const h = await one<{ id: string }>(db, `select id from clinic.threads where staff_id = $1 and may = $2 and ($3::uuid is null or id = $3) and used_at > now() - interval '12 hours' order by used_at desc limit 1`, [s.id, rights(s), isId(thread) ? thread : null]);
  if (!h) return null;
  const rows = await many<Pick<TurnRow, "id" | "asked" | "state" | "why" | "at">>(db, "select id, asked, state, why, at from clinic.turns where thread_id = $1 order by at desc limit 20", [h.id]);
  for (const r of rows) if (r.state === "running" && (await mend(db, r.id))) Object.assign(r, { state: "failed", why: "cut" });
  const ids = rows.map((r) => r.id), [parts, cards] = await Promise.all([many<{ turn_id: string } & Numbered>(db, "select turn_id, n, part from clinic.turn_parts where turn_id = any($1) order by n", [ids]), many<{ id: string; state: CardState; said: string | null; href: string | null; late: boolean }>(db, "select id, state, said, href, until < now() as late from clinic.turn_cards where turn_id = any($1)", [ids])]);
  const now = (p: Part): Part => { const k = p.t === "card" && cards.find((c) => c.id === p.c.id); return p.t === "card" && k ? { t: "card", c: { ...p.c, state: k.state === "open" && k.late ? "gone" : k.state, ...(k.said ? { said: k.said } : k.late && k.state === "open" ? { said: cardWhy.late } : {}), ...(k.href && { href: k.href }) } } : p; };
  return { thread: h.id, turns: rows.reverse().map((r) => ({ id: r.id, asked: r.asked, state: r.state, ...(r.why && { why: r.why }), at: r.at.getTime(), parts: parts.filter((p) => p.turn_id === r.id).map((p) => [p.n, now(p.part)] as [number, Part]) })) };
}

/* pressing */
/** Does what a card says, once, for the person it was made for. The same press sent again hears what became of the first. */
export async function press(db: Db, s: Staff, id: string): Promise<Done> {
  if (!isId(id)) throw new Refused(cardWhy.late);
  const mine = "k.id = $1 and u.id = k.turn_id and h.id = u.thread_id and h.staff_id = $2";
  const c = await one<{ turn: string; tool: string; input: Record<string, unknown>; lines: [string, string][]; fresh: boolean; may: string }>(db, `update clinic.turn_cards k set state = 'doing', closed_at = now() from clinic.turns u, clinic.threads h where ${mine} and k.state = 'open' returning u.id as turn, k.tool, k.input, k.lines, k.until > now() as fresh, h.may`, [id, s.id]);
  if (!c) {
    const k = await one<{ state: CardState; said: string | null; href: string | null; old: boolean }>(db, `select k.state, k.said, k.href, k.closed_at < now() - interval '40 seconds' as old from clinic.turn_cards k, clinic.turns u, clinic.threads h where ${mine}`, [id, s.id]);
    if (k?.state === "done") return { said: k.said ?? cardWhy.twice, href: k.href ?? undefined, refresh: false };
    throw new Refused(!k ? cardWhy.late : k.state === "doing" ? (k.old ? cardWhy.unknown : "این کار همین حالا در حال انجام است.") : k.said ?? cardWhy.late);
  }
  const close = (state: CardState, said: string, href?: string) => db.query("with k as (update clinic.turn_cards set state = $2, said = $3, href = $4, closed_at = now() where id = $1) update clinic.turns set state = 'done' where id = $5 and state = 'waiting' and not exists (select 1 from clinic.turn_cards where turn_id = $5 and state = 'open' and id <> $1)", [id, state, said, href ?? null, c.turn]);
  const no = async (said: string, state: CardState = "failed"): Promise<never> => { await close(state, said); throw new Refused(said); };
  if (!c.fresh) return no(cardWhy.late, "gone");
  if (c.may !== rights(s)) return no(cardWhy.mine, "gone");
  let out: Done;
  try { out = await carryOut(db, s, c, NAME); } catch (e) {
    if (e instanceof Refused) return no(e.message, e.message === cardWhy.changed ? "gone" : "failed");
    // It broke somewhere in the middle, so nobody can say what was done.
    logged(`A card failed: ${c.tool}`, e);
    return no(cardWhy.unknown);
  }
  await close("done", out.said, out.href);
  return out;
}
