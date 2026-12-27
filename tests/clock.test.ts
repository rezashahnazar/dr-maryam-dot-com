import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("never asks the database what day it is: its day starts three and a half hours after Tehran's", () => {
  let found = "";
  try { found = execFileSync("grep", ["-rnE", "current_date|now\\(\\)::date", "src"], { encoding: "utf8" }); } catch { /* grep finds nothing */ }
  expect(found).toBe("");
});
