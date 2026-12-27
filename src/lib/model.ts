/**
 * The one door to a language model. Everything that leaves goes through here, to providers that neither keep nor learn
 * from what they are sent. What comes back is read as if a stranger had written it.
 */
import { doctor } from "@/content/practice";
import { latinDigits } from "./days";
import { demo } from "./mode";
import { sample } from "./samples";
import { flat } from "./warning";

/**
 * The key is all that has to be set. These are used unless AI_MODEL or AI_VOICE_MODEL names another. Each was offered on
 * 27 December 2026 by a provider that keeps nothing at all; many others hold on to messages for safety checks. Before
 * changing one, look at openrouter.ai/api/v1/endpoints/zdr (`safety_retention` must be false) and run the test in Settings.
 */
const MODEL = "anthropic/claude-sonnet-5.6", NEXT = "anthropic/claude-sonnet-5.5", VOICE = "elevenlabs/scribe-v3";
export const aiOn = () => demo() || Boolean(process.env.OPENROUTER_API_KEY);
export const voiceOn = aiOn;
export const modelName = () => (demo() ? "sample" : aiOn() ? process.env.AI_MODEL || MODEL : "");
export const voiceName = () => process.env.AI_VOICE_MODEL || VOICE;
const chat = () => process.env.OPENROUTER_URL || "https://openrouter.ai/api/v1/chat/completions";
const private_ = { data_collection: "deny", zdr: true } as const;
const headers = () => ({ Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json", "X-Title": doctor.latin });

/** Once the demo is filled, its answers take about as long as a quick model would, so the working state can be seen. */
const shared = globalThis as unknown as { clinicReady?: boolean };

/** These models think before they write, and the thinking counts against the limit, so it is given its own room. */
const THINKING = 6000;
/** Null when the model gave nothing usable. Every caller works without an answer. */
export async function complete(kind: string, system: string, user: string, o: { max?: number; wait?: number; think?: "low" | "medium" } = {}): Promise<string | null> {
  // The demo's answers are written beforehand and say so on the screen.
  if (demo()) { if (shared.clinicReady) await new Promise((r) => setTimeout(r, 1100)); return sample(kind, user, system); }
  const res = await fetch(chat(), {
    method: "POST", headers: headers(), signal: AbortSignal.timeout(o.wait ?? 45_000),
    body: JSON.stringify({ model: modelName(), ...(process.env.AI_MODEL ? {} : { models: [NEXT] }), max_tokens: (o.max ?? 900) + THINKING, reasoning: { effort: o.think ?? "low", exclude: true }, provider: private_, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
  }).catch(() => null);
  const body = res?.ok ? ((await res.json().catch(() => null)) as { choices?: { finish_reason?: string; message?: { content?: string } }[] } | null) : null;
  const first = body?.choices?.[0], text = first?.finish_reason === "length" ? "" : first?.message?.content?.trim();
  if (!text) console.error("The model gave no answer", kind, first?.finish_reason ?? res?.status ?? "no line");
  return text || null;
}
/** Speech to text. The sound is not kept here, and goes only to a provider that does not keep it either. `terms` are names it should expect. */
export async function transcribe(wav: Buffer, terms: readonly string[] = []): Promise<string | null> {
  if (demo()) return sample("voice", "", "");
  const res = await fetch(chat().replace(/chat\/completions$/, "audio/transcriptions"), {
    method: "POST", headers: headers(), signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({ model: voiceName(), input_audio: { data: wav.toString("base64"), format: "wav" }, language: "fa", provider: private_, ...(voiceName().startsWith("elevenlabs/") && terms.length ? { keyterms: terms.slice(0, 100) } : {}) }),
  }).catch(() => null);
  const text = res?.ok ? ((await res.json().catch(() => null)) as { text?: string } | null)?.text?.trim() : null;
  if (!text) console.error("Speech was not understood", res?.status ?? "no line");
  return text || null;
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
