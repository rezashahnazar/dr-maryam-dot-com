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

/** Files that one page loads together. A bare name in one of them must not already mean something in another. */
const TOGETHER = { site: ["src/app/(site)/site.css", "src/app/(site)/together.css", "src/components/share.css"], clinic: ["src/app/clinic/clinic.css", "src/app/clinic/growth.css", "src/app/clinic/ui/community/community.css", "src/components/share.css"], me: ["src/app/me/me.css", "src/app/one.css", "src/components/share.css"] };
it.each(Object.entries(TOGETHER))("the styles of %s do not share a bare name between files", (_, files) => {
  const first = new Map<string, string>(), twice: string[] = [];
  for (const file of files) {
    let depth = 0;
    for (const l of readFileSync(file, "utf8").split("\n")) { const name = depth === 0 ? /^\.([a-z][a-z-]*)\{/.exec(l)?.[1] : undefined; if (name) { if (first.has(name) && first.get(name) !== file && !TWICE.includes(name)) twice.push(`.${name} in ${first.get(name)} and ${file}`); first.set(name, file); } depth += (l.match(/\{/g) ?? []).length - (l.match(/\}/g) ?? []).length; }
  }
  expect(twice).toEqual([]);
});
/** Only the open typeface decides whether figures are set apart (src/app/base.css). */
it("sets figures through the one variable", () => {
  for (const file of [...new Set(Object.values(TOGETHER).flat())]) expect(readFileSync(file, "utf8"), file).not.toMatch(/tabular-nums/);
});
