/** Several people write these styles at the same time. A name that means two things breaks a screen that nobody was looking at. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

/** Said in two places on purpose: the second adds to the first. */
const TWICE = ["visit", "pick", "stack-panels", "help-at"];
it.each([[["src/app/clinic/clinic.css", "src/app/clinic/growth.css"]], [["src/app/me/me.css"]], [["src/app/(site)/site.css"]]])("%s: each name has one meaning", (files) => {
  const seen = new Map<string, number>(), again: string[] = [];
  let depth = 0;
  for (const [i, l] of files.map((f) => readFileSync(f, "utf8")).join("\n").split("\n").entries()) {
    const name = depth === 0 ? /^\.([a-z][a-z-]*)\{/.exec(l)?.[1] : undefined;
    if (name) { if (seen.has(name) && !TWICE.includes(name)) again.push(`.${name} in lines ${seen.get(name)} and ${i + 1}`); seen.set(name, i + 1); }
    depth += (l.match(/\{/g) ?? []).length - (l.match(/\}/g) ?? []).length;
  }
  expect(again).toEqual([]);
});
