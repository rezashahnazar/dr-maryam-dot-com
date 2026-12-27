import { describe, expect, it } from "vitest";
import { nextDays, today, weekdayOf } from "@/lib/days";

// 2026-12-26 is a Saturday.
const saturday = new Date("2026-12-26T08:00:00Z");

describe("days", () => {
  it("counts the day in Tehran, not on the server", () => {
    expect(today(new Date("2026-12-26T21:00:00Z"))).toBe("2026-12-27");
    expect(weekdayOf("2026-12-26")).toBe("Sat");
  });
  it("offers each office's own days, from tomorrow", () => {
    expect(nextDays("karaj", 4, saturday)).toEqual(["2026-12-27", "2026-12-29", "2027-01-02", "2027-01-03"]);
    expect(nextDays("tehran", 3, saturday)).toEqual(["2026-12-28", "2026-12-30", "2027-01-04"]);
  });
});
