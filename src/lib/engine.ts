/**
 * The model behind the assistant. Like model.ts, this is a door: only providers that keep nothing are asked, every call
 * goes out through line.ts, and another model takes over when the first is out of order. In the demo a stand-in answers
 * here and nothing leaves.
 */
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { APICallError, StreamProviderError, type LanguageModel } from "ai";
import type { Why } from "@/content/assistant";
import { doctor } from "@/content/practice";
import { LineDown, lineTo, whyOf } from "./line";
import { demo } from "./mode";
import { modelName, NEXT, PRIVATE } from "./model";
import type { Ended } from "./runs";
import { standIn } from "./standin";

/** The one that also writes everything else, unless AI_ASSISTANT names another. To compare: `pnpm ai:test <model> <model> assistant`. */
export const mindName = (second = false) => (demo() ? "sample" : second && !process.env.AI_MODEL ? NEXT : process.env.AI_ASSISTANT || modelName());
/** For one step: the thinking that comes first, and then what it writes. */
export const ROOM = 5_000;
/** `second` is for trying again after the first one broke in the middle. */
export function mind(second = false): Exclude<LanguageModel, string> {
  if (demo()) return standIn;
  const name = mindName(second);
  return createOpenRouter({
    apiKey: process.env.OPENROUTER_API_KEY, baseURL: (process.env.OPENROUTER_URL || "https://openrouter.ai/api/v1/chat/completions").replace(/\/chat\/completions$/, ""), headers: { "X-Title": doctor.latin },
    fetch: lineTo("models chat/completions", { wait: 25_000, total: 40_000, tries: 2, stream: true }),
    // What came before the last message is the same in every step, so the provider reads it from its short memory.
    extraBody: { provider: PRIVATE, cache_control: { type: "ephemeral" }, ...(!process.env.AI_MODEL && name !== NEXT && { models: [NEXT] }) },
  })(name, { reasoning: { effort: "low" }, parallelToolCalls: true });
}
/** Why a step ended badly: for the book of runs, and for the sentence the person reads. */
export function whyEnded(e: unknown): { run: Ended; why: Why } {
  const say = (run: Ended): { run: Ended; why: Why } => ({ run, why: run === "slow" ? "slow" : run === "busy" ? "busy" : "broken" });
  for (let x: unknown = e, i = 0; x && i < 4; x = (x as { cause?: unknown }).cause, i++) {
    if (x instanceof LineDown) return say(x.why);
    if (APICallError.isInstance(x) || StreamProviderError.isInstance(x)) { if (x.statusCode) return say(whyOf(x.statusCode)); }
    if ((x as Error).name === "TimeoutError") return say("slow");
  }
  return say("broken");
}
