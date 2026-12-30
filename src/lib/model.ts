/**
 * The one door to a language model. Everything that leaves goes through here, to providers that neither keep nor learn
 * from what they are sent. What comes back is read as if a stranger had written it.
 */
import { doctor } from "@/content/practice";
import { latinDigits } from "./days";
import { call, LineDown, whyOf, type Ways } from "./line";
import { demo } from "./mode";
import { keepRun, moneyLeft, type Ended } from "./runs";
import { sample, sampleDecision } from "./samples";
import { flat } from "./warning";

/**
 * The key is all that has to be set. These are used unless AI_MODEL, AI_VOICE_MODEL, AI_DECIDER or AI_RANKER names another.
 * Two write, one listens, one only chooses, and one puts texts in order. Each was offered on 28 December 2026 by a
 * provider that keeps nothing at all; many others hold on to messages for safety checks. Before changing one, look at
 * openrouter.ai/api/v1/endpoints/zdr (`safety_retention` must be false) and run the test in Settings.
 */
export const NEXT = "anthropic/claude-sonnet-5.5";
const MODEL = "anthropic/claude-sonnet-5.6", QUICK = "anthropic/claude-haiku-5.5", VOICE = "elevenlabs/scribe-v3", DECIDER = "typesafe/jev-1.16", RANKER = "cohere/rerank-5-fast";
export const aiOn = () => demo() || Boolean(process.env.OPENROUTER_API_KEY);
export const voiceOn = aiOn;
/** Short work that someone is waiting for. The quick model did it as well in the test, for a sixteenth of the cost. Records stay with the careful one. */
const quick = new Set(["guide", "triage"]);
/** What the test was passed with: both of them together. */
export const modelName = () => (demo() ? "sample" : aiOn() ? process.env.AI_MODEL || `${MODEL}, ${QUICK}` : "");
/** The careful one alone, as an address to send to. `modelName` is a label. */
export const writer = () => process.env.AI_MODEL || MODEL;
const modelFor = (kind: string) => process.env.AI_MODEL || (quick.has(kind) ? QUICK : MODEL);
export const voiceName = () => process.env.AI_VOICE_MODEL || VOICE;
const chat = () => process.env.OPENROUTER_URL || "https://openrouter.ai/api/v1/chat/completions";
export const PRIVATE = { data_collection: "deny", zdr: true } as const;
const headers = () => ({ Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json", "X-Title": doctor.latin });

/** Once the demo is filled, its answers take about as long as a quick model would, so the working state can be seen. */
const shared = globalThis as unknown as { clinicReady?: boolean };
const asIfThinking = (ms: number) => (shared.clinicReady ? new Promise((r) => setTimeout(r, ms)) : undefined);
const base = () => chat().replace(/\/?(?:chat\/completions)?$/, "/");

type Used = { usage?: { total_tokens?: number; input_tokens?: number; output_tokens?: number; cost?: number } };
/** Sends one piece of work, writes down how it went, and gives back what came, or null. Every caller works without an answer. */
async function work<T extends Used>(kind: string, model: string, path: string, body: object, ways: Ways, read: (b: T) => unknown | { ended: Ended }): Promise<T | null> {
  if (!(await moneyLeft())) { await keepRun({ kind, model, ok: false, why: "limit", ms: 0 }); return null; }
  const from = Date.now(); let why: Ended | null = null, out: T | null = null;
  try {
    const res = await call(`models ${path}`, `${base()}${path}`, { method: "POST", headers: headers(), body: JSON.stringify({ model, ...body, provider: PRIVATE }) }, ways);
    out = res.ok ? ((await res.json().catch(() => null)) as T | null) : null;
    if (!out) why = res.ok ? "broken" : whyOf(res.status);
    else { const r = read(out); if (!r) why = "empty"; else if (typeof r === "object" && "ended" in r) why = (r as { ended: Ended }).ended; }
  } catch (e) { why = e instanceof LineDown ? e.why : "broken"; }
  const u = out?.usage;
  await keepRun({ kind, model, ok: !why, why, ms: Date.now() - from, tokens: u ? (u.total_tokens ?? (u.input_tokens ?? 0) + (u.output_tokens ?? 0)) : null, usd: u?.cost });
  if (why) console.error("The model gave no answer", kind, why);
  return why ? null : out;
}

/** These models think before they write, and the thinking counts against the limit, so it is given its own room. */
const THINKING = 6000;
/** Null when the model gave nothing usable. */
export async function complete(kind: string, system: string, user: string, o: { max?: number; wait?: number; think?: "low" | "medium" } = {}): Promise<string | null> {
  // The demo's answers are written beforehand and say so on the screen.
  if (demo()) { await asIfThinking(1100); return sample(kind, user, system); }
  const wait = o.wait ?? 45_000, own = process.env.AI_MODEL ? {} : { models: [quick.has(kind) ? MODEL : NEXT] };
  const out = await work<Used & { choices?: { finish_reason?: string; message?: { content?: string } }[] }>(kind, modelFor(kind), "chat/completions",
    { ...own, max_tokens: (o.max ?? 900) + THINKING, reasoning: { effort: o.think ?? "low", exclude: true }, messages: [{ role: "system", content: system }, { role: "user", content: user }] },
    { wait, total: wait + 5_000, tries: 2 }, (b) => (b.choices?.[0]?.finish_reason === "length" ? { ended: "cut" as const } : b.choices?.[0]?.message?.content?.trim()));
  return out?.choices?.[0]?.message?.content?.trim() || null;
}
/** Speech to text. The sound is not kept here, and goes only to a provider that does not keep it either. `terms` are names it should expect. */
export async function transcribe(wav: Buffer, terms: readonly string[] = []): Promise<string | null> {
  if (demo()) return sample("voice", "", "");
  const out = await work<Used & { text?: string }>("voice", voiceName(), "audio/transcriptions",
    { input_audio: { data: wav.toString("base64"), format: "wav" }, language: "fa", ...(voiceName().startsWith("elevenlabs/") && terms.length ? { keyterms: terms.slice(0, 100) } : {}) },
    { wait: 60_000, total: 75_000, tries: 2 }, (b) => b.text?.trim());
  return out?.text?.trim() || null;
}

/* Deciding, not writing: these models answer only with one of the choices they were given, and how sure they are. */
export type Ask = { type: "choice"; instructions: string; criteria: Record<string, string> } | { type: "noul"; instructions: string; criteria?: { true: string; false: string } };
export type Decided = { choice?: string; sure: number; by?: Record<string, number> };
/** For yes or no, `sure` is how likely yes is. Null when nothing came, and the caller goes on as if it had not asked. */
export async function decide<K extends string>(kind: string, state: string, questions: Record<K, Ask>, wait = 2_500): Promise<Record<K, Decided> | null> {
  if (demo()) { await asIfThinking(350); return sampleDecision(kind, state, questions) as Record<K, Decided> | null; }
  type A = { type?: string; choice?: string; noul?: number; confidence?: number; probabilities?: Record<string, number> };
  const read = (b: { answers?: Record<string, A> }) => {
    const out = {} as Record<K, Decided>;
    for (const k of Object.keys(questions) as K[]) {
      const q = questions[k], a = b.answers?.[k];
      if (q.type === "noul") { if (typeof a?.noul !== "number" || !(a.noul >= 0 && a.noul <= 1)) return null; out[k] = { sure: a.noul }; }
      else { if (typeof a?.choice !== "string" || !Object.hasOwn(q.criteria, a.choice)) return null; out[k] = { choice: a.choice, sure: a.probabilities?.[a.choice] ?? a.confidence ?? 0, by: a.probabilities }; }
    }
    return out;
  };
  const got = await work<Used & { answers?: Record<string, A> }>(kind, process.env.AI_DECIDER || DECIDER, "decisions", { state, questions }, { wait, total: wait, tries: 2, pause: 120 }, (b) => read(b));
  return got && read(got);
}
/** Which of these texts bear on the question, the nearest first. Null when nothing came. There is no index to keep in step: the texts are few and change often. */
export async function nearest(kind: string, query: string, texts: readonly string[], top: number): Promise<number[] | null> {
  if (demo() || texts.length <= top) return null;
  const got = await work<Used & { results?: { index?: number; relevance_score?: number }[] }>(kind, process.env.AI_RANKER || RANKER, "rerank", { query, documents: texts, top_n: top }, { wait: 3_000, total: 3_500, tries: 2, pause: 120 }, (b) => b.results?.length);
  const at = got?.results?.map((r) => r.index).filter((i): i is number => Number.isInteger(i) && i! >= 0 && i! < texts.length);
  return at?.length ? [...new Set(at)] : null;
}

/** The object in an answer, whatever was written around it. */
export function objectIn(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try { const v = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { return null; }
}
export const str = (v: unknown, max = 400) => (typeof v === "string" ? v.trim().slice(0, max) : "");
export const list = (v: unknown) => (Array.isArray(v) ? v : []);

/* checks shared by everything a model writes */
export const numbersIn = (s: string) => latinDigits(s).replace(/(\d)[,٬،](?=\d{3})/g, "$1").replace(/٫/g, ".").match(/\d+(?:\.\d+)?/g) ?? [];
/** No number may appear that the material did not hold. */
export const onlyNumbersFrom = (text: string, material: string) => { const known = new Set(numbersIn(material)); return numbersIn(text).every((n) => known.has(n)); };
/** Sentences a machine may not say to a patient here, whatever it was given. */
const BANNED = /(?:نگران نباش|جای نگرانی|خطری? ?ندار|بی ?خطر|طبیعی (?:است|ه)|طبیعیه|چیزی نیست|تضمین|صد ?در ?صد|قطعا|حتما نتیجه|میلی ?گرم|انتی ?بیوتیک|مسکن|قرص|کپسول|مصرف کن|تشخیص (?:من|ما)|شما (?:مبتلا|دچار))/g;
/** With `material`, words the doctor herself wrote there may be repeated. */
export const mayTellPatient = (text: string, material = "") => { const own = flat(material); return (flat(text).match(BANNED) ?? []).every((w) => own.includes(w)) && !/[<>]/.test(text); };

/**
 * Reads a picture of a printed page. Only papers of the clinic itself come here, such as the bill for its electricity, and
 * never a picture of a person. The same providers as for text, which keep nothing.
 */
export async function see(kind: string, system: string, jpeg: Buffer, wait = 45_000): Promise<string | null> {
  if (demo()) { await asIfThinking(1400); return sample(kind, "", system); }
  const own = process.env.AI_MODEL ? {} : { models: [NEXT] };
  const out = await work<Used & { choices?: { finish_reason?: string; message?: { content?: string } }[] }>(kind, modelName(), "chat/completions",
    { ...own, max_tokens: 700 + THINKING, reasoning: { effort: "low", exclude: true }, messages: [{ role: "system", content: system }, { role: "user", content: [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${jpeg.toString("base64")}` } }] }] },
    { wait, total: wait + 5_000, tries: 2 }, (b) => (b.choices?.[0]?.finish_reason === "length" ? { ended: "cut" as const } : b.choices?.[0]?.message?.content?.trim()));
  return out?.choices?.[0]?.message?.content?.trim() || null;
}
