/** Nobody who works here is shown the inside of the machine: no file, no setting's name, no hosting word. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const INSIDE = /[A-Z]{2,}_[A-Z_]{2,}|README|\.(?:md|env|json|ts)\b|ورسل|Vercel|Blob|Webhook|Callback|OpenRouter|Resend|\bAPI\b|\bURL\b|پایگاه داده|متغیر|توکن|دیپلوی|سرور(?!های خارج)/;
it("shows nothing technical on any screen, in any guide or in any refusal", () => {
  const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "src/app", "src/content", "src/lib", "src/components"], { encoding: "utf8" }).split("\n").filter((f) => /\.tsx?$/.test(f) && !/(exam|demo|prompt)/.test(f));
  const bad: string[] = [];
  for (const f of files) {
    const code = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    // Sentences between tags and inside quotes, when they are written for people; and a bare name set apart on the screen.
    for (const m of code.matchAll(/>([^<>{}]*[آ-ی][^<>{}]*)<|"([^"\n]*[آ-ی][^"\n]*)"|`([^`\n]*[آ-ی][^`\n]*)`|<bdi[^>]*>([A-Z][A-Z_]{4,})<\/bdi>/g)) {
      const words = (m[1] ?? m[2] ?? m[3] ?? m[4] ?? "").replace(/\$\{[^}]*\}/g, "");
      if (!/=>|\bconst |;\s|&&|\)\./.test(words) && INSIDE.test(words)) bad.push(`${f}: ${words.trim().slice(0, 90)}`);
    }
  }
  expect(bad).toEqual([]);
});
