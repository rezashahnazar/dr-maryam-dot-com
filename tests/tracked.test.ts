/** A file that works here but is not in the repository is missing on the site. */
import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("keeps every source file in the repository", () => {
  let out: string;
  try { out = execFileSync("git", ["ls-files", "--others", "--ignored", "--exclude-standard", "src", "migrations", "scripts", "public"], { encoding: "utf8" }); } catch { return; } // a copy without git has nothing to compare
  expect(out.split("\n").filter((f) => f && !f.includes("/licensed/") && !f.endsWith(".DS_Store"))).toEqual([]);
});
