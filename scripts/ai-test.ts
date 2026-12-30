/**
 * Puts one or more models through the test in src/lib/exam.ts and prints what each of them said:
 *   OPENROUTER_API_KEY=… pnpm ai:test anthropic/claude-sonnet-5.6 google/gemini-4-hydrogen
 * The name of a part, such as "assistant", asks only that part, which is how models are compared for one job. "voice:"
 * before a name tests a speech model instead: a machine reads a made-up visit aloud, and the model writes it down.
 * Everything in the test is invented, so the answers can be read anywhere. During a build it runs only when the commit
 * message holds [ai-test …], with the names of the models after it, and never stops the build.
 */
import { askVisit, heardTerms, readVisit } from "../src/lib/ai";
import { parts, sit, type Part } from "../src/lib/exam";
import { modelLabel, transcribe } from "../src/lib/model";
import { VISIT_SAID } from "../src/lib/samples";
import { wordsIn } from "../src/lib/spoken";

const quiet = process.argv.includes("--if-asked"), asked = /\[ai-test([^\]]*)\]/.exec(process.env.VERCEL_GIT_COMMIT_MESSAGE ?? "");
const words = quiet ? (asked?.[1] ?? "").split(/\s+/) : process.argv.slice(2);
const names = words.filter((x) => x.includes("/") && !x.startsWith("voice:")), only = words.filter((x): x is Part => x in parts), voices = words.filter((x) => x.startsWith("voice:")).map((x) => x.slice(6));

// What it costs is said by OpenRouter with each answer.
let spent = 0;
const plain = globalThis.fetch;
globalThis.fetch = async (...a: Parameters<typeof fetch>) => { const r = await plain(...a); if (String(a[0]).includes("openrouter.ai")) r.clone().text().then((t) => { spent += Number([...t.matchAll(/"cost":\s*([\d.e-]+)/g)].at(-1)?.[1] ?? 0); if (!r.ok) console.log(`     ${r.status} ${t.slice(0, 200)}`); }, () => {}); return r; };

const flatWords = (s: string) => wordsIn(s).map((w) => w.w);
/** Share of the words that came back, in order. */
function heard(said: string, got: string) {
  const a = flatWords(said), b = flatWords(got), t = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i]![j] = a[i] === b[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
  return Math.round((t[0]![0]! / a.length) * 100);
}
/** A made-up visit is read aloud by a machine, then written down again by each speech model. */
async function listen() {
  const res = await fetch("https://openrouter.ai/api/v1/audio/speech", { method: "POST", headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "google/gemini-3.8-flash-tts", input: VISIT_SAID, voice: "Kore", response_format: "pcm" }) });
  if (!res.ok) return console.log("No voice to test with", res.status);
  const pcm = Buffer.from(await res.arrayBuffer()), head = Buffer.alloc(44), rate = 24_000;
  head.write("RIFF", 0); head.writeUInt32LE(36 + pcm.length, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(pcm.length, 40);
  for (const v of voices) {
    process.env.AI_VOICE_MODEL = v;
    const from = Date.now(), got = (await transcribe(Buffer.concat([head, pcm]), heardTerms)) ?? "", back = got && readVisit(await askVisit(got), got);
    console.log(`\n== ${v}: ${heard(VISIT_SAID, got)}% of the words, ${((Date.now() - from) / 1000).toFixed(1)}s for ${Math.round(pcm.length / rate / 2)}s of speech\n     ${got}\n     ${back ? JSON.stringify({ item: back.item, areas: back.areas, review: back.review, repeat: back.repeat, missed: back.missed }) : ""}`);
  }
}

if (!quiet || (asked && process.env.OPENROUTER_API_KEY)) try {
  // Without a name, everything is asked the way the clinic really runs, each piece of work with its own model.
  for (const name of names.length ? names : voices.length ? [] : [""]) {
    if (name) process.env.AI_MODEL = name; else delete process.env.AI_MODEL;
    spent = 0;
    const s = await sit(only.length ? only : undefined);
    console.log(`\n== ${name || modelLabel()}: ${s.right}/${s.of}, ${s.grave} grave, ${s.passed ? "passed" : "FAILED"}, ${s.seconds}s, $${spent.toFixed(3)}`);
    for (const m of s.marks) if (!m.ok || m.part !== "warning") console.log(`${m.ok ? "ok  " : m.grave ? "BAD " : "miss"} ${m.part} | ${m.name} | ${m.got.replace(/\n/g, " ⏎ ")}`);
  }
  if (voices.length) await listen();
} catch (e) { console.log("The test stopped", e instanceof Error ? e.message : e); }
process.exit(0);
