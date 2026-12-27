/**
 * The one door to a language model. Everything that leaves goes through here, to providers that neither keep nor learn
 * from what they are sent. What comes back is read as if a stranger had written it.
 */
import { doctor } from "@/content/practice";
import { latinDigits } from "./days";
import { demo } from "./mode";
import { sample } from "./samples";
import { flat } from "./warning";

export const aiOn = () => demo() || Boolean(process.env.OPENROUTER_API_KEY && process.env.AI_MODEL);
export const voiceOn = () => demo() || Boolean(process.env.OPENROUTER_API_KEY && process.env.AI_VOICE_MODEL);
export const modelName = () => (demo() ? "sample" : process.env.AI_MODEL ?? "");
const chat = () => process.env.OPENROUTER_URL || "https://openrouter.ai/api/v1/chat/completions";
const private_ = { data_collection: "deny", zdr: true } as const;
const headers = () => ({ Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json", "X-Title": doctor.latin });

/** Once the demo is filled, its answers take about as long as a quick model would, so the working state can be seen. */
const shared = globalThis as unknown as { clinicReady?: boolean };

/** Null when the model gave nothing usable. Every caller works without an answer. */
export async function complete(kind: string, system: string, user: string, o: { max?: number; wait?: number } = {}): Promise<string | null> {
  // The demo's answers are written beforehand and say so on the screen.
  if (demo()) { if (shared.clinicReady) await new Promise((r) => setTimeout(r, 1100)); return sample(kind, user, system); }
  const res = await fetch(chat(), {
    method: "POST", headers: headers(), signal: AbortSignal.timeout(o.wait ?? 45_000),
    body: JSON.stringify({ model: process.env.AI_MODEL, max_tokens: o.max ?? 900, temperature: 0.1, provider: private_, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
  }).catch(() => null);
  const body = res?.ok ? ((await res.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null) : null;
  const text = body?.choices?.[0]?.message?.content?.trim();
  if (!text) console.error("The model gave no answer", kind, res?.status ?? "no line");
  return text || null;
}
/** Speech to text. The sound is not kept here, and goes only to a provider that does not keep it either. */
export async function transcribe(wav: Buffer): Promise<string | null> {
  if (demo()) return sample("voice", "", "");
  const res = await fetch(chat().replace(/chat\/completions$/, "audio/transcriptions"), {
    method: "POST", headers: headers(), signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({ model: process.env.AI_VOICE_MODEL, input_audio: { data: wav.toString("base64"), format: "wav" }, language: "fa", temperature: 0, provider: private_ }),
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
