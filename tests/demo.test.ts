import { expect, it } from "vitest";
import { attention } from "@/lib/attention";
import { demoDb, demoStaff, DEMO_PASS } from "@/lib/demo";
import { holder } from "@/lib/passes";

it("fills the demo with an invented practice", async () => {
  process.env.CLINIC_DEMO = "1";
  const db = await demoDb();
  expect(await holder(db, DEMO_PASS)).toBeTruthy();
  const list = await attention(db, demoStaff.doctor);
  expect(list.length).toBeGreaterThan(5);
  expect(list[0]!.tone).toBe("alarm");
  console.log(list.map((x) => `${x.tone} ${x.title} | ${x.detail}`).join("\n"));
}, 60_000);
