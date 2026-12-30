/**
 * One line in the log about something that went wrong: what was being done, what kind of trouble, and where in the code.
 * Never the words of the error itself. A database repeats the name or the number it did not like, and an address that could
 * not be reached can hold a key. The same words give the same short mark, so two lines can still be told apart.
 */
import { createHash } from "node:crypto";

export function kindOf(e: unknown): string {
  if (!e || typeof e !== "object") return typeof e === "number" ? String(e) : "";
  const x = e as { name?: unknown; code?: unknown; message?: unknown; stack?: unknown; cause?: { code?: unknown } };
  const word = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(v) ? v : typeof v === "number" ? String(v) : "");
  // Only lines that name a place in the code. The first lines of a stack are the error's own words.
  const place = typeof x.stack === "string" ? (/^\s+at (?:async )?(?:[^\n(]*\()?[^\n()]*?((?:src|\.next)\/[^\s()?]+:\d+:\d+)\)?$/m.exec(x.stack)?.[1] ?? "") : "";
  const mark = createHash("sha256").update(String(x.message ?? "")).digest("hex").slice(0, 8);
  return [word(x.name) || "Error", word(x.code) || word(x.cause?.code), place, `#${mark}`].filter(Boolean).join(" ");
}
export const note = (what: string, e?: unknown) => console.error(what, kindOf(e));
