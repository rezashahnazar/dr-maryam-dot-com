/**
 * The browser's side of the assistant: one conversation, kept in step with the server over lines that break. Every piece
 * of an answer has a number. When the line is lost it is taken up again after the last one, so nothing is missed and
 * nothing comes twice; a question goes out with its own key, so sending it again is not asking twice.
 */
import type { Block, Card, CardState, Part, Piece, Turn, TurnState, Why } from "@/content/assistant";

export type Item = { k: "text"; ps: Piece[][] } | { k: "block"; b: Block } | { k: "card"; c: Card } | { k: "warn"; words: string };
export type Said = { id: string; asked: string; at: number; state: TurnState; why?: Why; items: Item[]; /** What it is looking at now. */ looks: string[] };
export type Talk = { thread: string | null; turns: Said[]; /** Whether what is on the server is known yet. */ known: boolean; /** The line is being taken up again. */ lost: boolean };

const WAITS = [400, 900, 1_800, 3_500, 6_000, 10_000, 15_000], KEY = "clinic.ask";
const store = { get: (k: string) => { try { return sessionStorage.getItem(`${KEY}.${k}`); } catch { return null; } }, set: (k: string, v: string | null) => { try { if (v) sessionStorage.setItem(`${KEY}.${k}`, v); else sessionStorage.removeItem(`${KEY}.${k}`); } catch { /* it then lasts as long as the page */ } } };
export const draft = { read: () => store.get("draft") ?? "", keep: (t: string) => store.set("draft", t) };

/** Pieces in their order, made into what stands on the screen. */
export function put(parts: readonly Part[], live: boolean): Pick<Said, "items" | "looks" | "state" | "why"> {
  let step = 0, next = false, all: { step: number; i: Item; br?: true }[] = [], looks: string[] = [], state: TurnState = "running", why: Why | undefined;
  for (const p of parts) {
    // What it looked at stays said until something comes of it: the reading takes longer than the finding.
    if (p.t === "text" || p.t === "block" || p.t === "card" || p.t === "back" || p.t === "end") looks = [];
    if (p.t === "step") { step = p.i; next = true; }
    else if (p.t === "back") { all = all.filter((x) => x.step < p.i); step = p.i; state = "running"; why = undefined; }
    else if (p.t === "unsay") all = all.filter((x) => x.step !== p.i || x.i.k !== "text");
    else if (p.t === "look") { looks = [...(next ? [] : looks.filter((x) => x !== p.words)), p.words]; next = false; }
    else if (p.t === "text") all.push({ step, i: { k: "text", ps: [[...p.s]] }, br: p.br });
    else if (p.t === "block") all.push({ step, i: { k: "block", b: p.b } });
    else if (p.t === "warn") all.push({ step: -1, i: { k: "warn", words: p.words } });
    else if (p.t === "card") { const same = all.find((x) => x.i.k === "card" && x.i.c.id === p.c.id); if (same) same.i = { k: "card", c: p.c }; else all.push({ step, i: { k: "card", c: p.c } }); }
    else if (p.t === "end") { state = p.state; why = p.why; }
  }
  // Sentences are joined only now: until here any step may still be taken back.
  const items = all.reduce<Item[]>((out, { i, br }) => {
    const last = out.at(-1);
    if (i.k !== "text" || last?.k !== "text") out.push(i); else if (br) last.ps.push(...i.ps); else last.ps.at(-1)!.push(" ", ...i.ps[0]!);
    return out;
  }, []);
  return { items, looks: live ? looks : [], state, why };
}

type Raw = { id: string; asked: string; at: number; parts: Map<number, Part>; last: number; state?: TurnState; why?: Why; /** It was told to stop and has not answered yet. */ halt?: true };
let raw: Raw[] = [], talk: Talk = { thread: null, turns: [], known: false, lost: false }, lost = false, known = false, thread: string | null = null;
const cards = new Map<string, { state: CardState; said?: string; href?: string }>(), hears = new Set<() => void>(), listening = new Set<string>();
let gone: (href: string) => void = () => {};

const view = (r: Raw): Said => {
  const v = put([...r.parts].sort(([a], [b]) => a - b).map(([, p]) => p), true);
  return { id: r.id, asked: r.asked, at: r.at, ...v, ...(r.state && { state: r.state, why: r.why }), ...(r.halt && { looks: ["در حال توقف"] }), items: v.items.map((i) => (i.k === "card" && cards.has(i.c.id) ? { k: "card", c: { ...i.c, ...cards.get(i.c.id)! } } : i)) };
};
function tell() {
  const turns = raw.map(view), seen = new Set<string>();
  // Of two open cards about the same thing the later one stands.
  for (const t of [...turns].reverse()) for (const i of [...t.items].reverse()) if (i.k === "card") { if (i.c.state === "open" && seen.has(i.c.about)) i.c = { ...i.c, state: "gone" }; seen.add(i.c.about); }
  talk = { thread, turns, known, lost };
  for (const h of hears) h();
}
export const now = () => talk;
export const hear = (h: () => void) => { hears.add(h); return () => { hears.delete(h); }; };
export const onGo = (f: (href: string) => void) => { gone = f; };
const rest = (ms: number) => new Promise<void>((ok) => { const done = () => { clearTimeout(t); removeEventListener("online", done); document.removeEventListener("visibilitychange", seen); ok(); }, seen = () => { if (!document.hidden) done(); }, t = setTimeout(done, ms); addEventListener("online", done); document.addEventListener("visibilitychange", seen); });
const end = (r: Raw, why: Why, state: TurnState = "failed") => { r.state = state; r.why = why; tell(); };

/** The server says something every ten seconds, if only that it is still there. A line that is silent for longer has died without saying so. */
const SILENT = 25_000;
async function knock(url: string, init: RequestInit = {}, wait = SILENT): Promise<Response> {
  const c = new AbortController(), clock = setTimeout(() => c.abort(), wait);
  try { return await fetch(url, { cache: "no-store", ...init, signal: c.signal }); } finally { clearTimeout(clock); }
}
/** Reads one answer from an open line. True when it was heard to its end. */
async function drink(r: Raw, res: Response): Promise<boolean> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  for (let text = ""; ;) {
    let clock: ReturnType<typeof setTimeout> | undefined;
    const { done, value } = await Promise.race([reader.read(), new Promise<never>((_, no) => { clock = setTimeout(() => no(new Error("silent")), SILENT); })]).finally(() => clearTimeout(clock)).catch((e) => { void reader.cancel().catch(() => {}); throw e; });
    if (done) return false;
    text += value;
    let cut: number, over = false, changed = false;
    while ((cut = text.indexOf("\n\n")) >= 0) {
      const lines = text.slice(0, cut).split("\n"), data = lines.find((l) => l.startsWith("data: "))?.slice(6), id = Number(lines.find((l) => l.startsWith("id: "))?.slice(4));
      text = text.slice(cut + 2);
      if (!data) continue;
      if (!id) { const t = JSON.parse(data) as { thread?: string }; if (t.thread && t.thread !== thread) { thread = t.thread; store.set("thread", thread); } continue; }
      if (r.parts.has(id)) continue;
      const p = JSON.parse(data) as Part;
      r.parts.set(id, p); r.last = Math.max(r.last, id); changed = true; over = p.t === "end";
      if (p.t === "go") gone(p.href);
    }
    if (changed) { lost = false; delete r.state; delete r.why; tell(); }
    if (over) return true;
  }
}
/** Stays with an answer until its end, taking the line up again as often as it helps. `ask` opens it the first time. */
async function stay(r: Raw, ask?: () => Promise<Response>) {
  if (listening.has(r.id)) return;
  listening.add(r.id);
  try {
    for (let miss = 0; ; ) {
      const had = r.last;
      try {
        const res = await (ask ?? (() => knock(`/clinic/ask?turn=${r.id}&after=${r.last}`)))();
        if (res.status === 401) return end(r, "out");
        if (!res.ok) throw new Error();
        if (res.headers.get("content-type")?.includes("json")) {
          const no = (await res.json()) as { why: Why; turn?: string; thread?: string };
          // Another window has the floor: its answer is shown here too.
          if (no.why === "other" && no.thread) { thread = no.thread; store.set("thread", thread); }
          return end(r, no.why);
        }
        ask = undefined;
        if (await drink(r, res)) return;
        // It ended without a last word: the answer is not there any more.
        if (r.last === had && !r.parts.size && ++miss > 3) return end(r, "lost");
      } catch { /* the line broke; what follows takes it up again */ }
      if (!raw.includes(r)) return;
      if (r.last > had) miss = 0;
      // Without internet it simply waits: nothing is wrong with the question.
      if (!navigator.onLine) { lost = true; tell(); await rest(60_000); continue; }
      if (miss >= WAITS.length) return end(r, r.parts.size ? "cut" : "offline");
      lost = miss > 0; if (lost) tell();
      await rest(WAITS[miss++]!);
    }
  } finally { listening.delete(r.id); lost = false; tell(); }
}
const post = (body: object) => knock("/clinic/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export const busy = () => { const t = talk.turns.at(-1); return t?.state === "running" ? t.id : null; };

/** What the server has, for a page that was just opened, and for one that slept. */
export async function load() {
  const res = await knock(`/clinic/ask${(thread ??= store.get("thread")) ? `?thread=${thread}` : ""}`, {}, 12_000).catch(() => null), s = res?.ok ? ((await res.json().catch(() => null)) as { thread?: string; turns?: Turn[] } | null) : null;
  known = true;
  if (!s) return tell();
  if (busy() && listening.size) return tell();
  if (s.thread) { thread = s.thread; store.set("thread", thread); cards.clear(); } else if (!raw.length) { thread = null; store.set("thread", null); }
  if (s.turns) raw = s.turns.map((t) => ({ id: t.id, asked: t.asked, at: t.at, parts: new Map(t.parts), last: Math.max(0, ...t.parts.map(([n]) => n)) }));
  tell();
  const last = s.turns?.at(-1), r = raw.at(-1);
  if (last?.state === "running" && r) void stay(r);
}
export function send(text: string, place: string) {
  const r: Raw = { id: crypto.randomUUID(), asked: text, at: Date.now(), parts: new Map(), last: 0 };
  // A question that never arrived is not kept beside the one that is asked now.
  raw = [...raw.filter((x) => x.parts.size || !x.why), r]; tell();
  void stay(r, () => post({ do: "ask", turn: r.id, thread, text, place }));
}
/** Asks again with the same key, or goes on with an answer that broke off. */
export function again(id: string, place: string) {
  const r = raw.find((x) => x.id === id);
  if (!r) return;
  const fresh = !r.parts.size;
  delete r.state; delete r.why; delete r.halt; if (!fresh) r.state = "running"; tell();
  void stay(r, () => post(fresh ? { do: "ask", turn: r.id, thread, text: r.asked, place } : { do: "on", turn: r.id, after: r.last }));
}
export function stop() {
  const id = busy(), r = raw.find((x) => x.id === id);
  if (!r) return;
  r.halt = true; tell();
  void post({ do: "stop", turn: r.id }).catch(() => { delete r.halt; tell(); });
}
export function fresh() { const old = thread; stop(); raw = []; thread = null; lost = false; cards.clear(); store.set("thread", null); if (old) void post({ do: "forget", thread: old }).catch(() => {}); tell(); }
/** Shows the answer another window is waiting for. */
export const other = () => { raw = []; void load(); };
export const setCard = (id: string, c: { state: CardState; said?: string; href?: string }) => { cards.set(id, c); tell(); };
