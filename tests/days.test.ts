import { describe, expect, it } from "vitest";
import { addDays, addPersianMonths, fromPersian, nextDays, persianMonth, shortDay, today, weekdayOf } from "@/lib/days";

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

describe("the Persian calendar", () => {
  it("reads and writes its dates", () => {
    expect(fromPersian("۱۴۰۵/۱۰/۶")).toBe("2026-12-27");
    expect(fromPersian("1405-01-01")).toBe("2026-03-21");
    expect(fromPersian("1403/12/30")).toBe("2025-03-20");
    expect(fromPersian("1404/12/30")).toBeNull();
    expect(fromPersian("1405/13/1")).toBeNull();
    for (let d = "2026-01-01"; d < "2028-04-01"; d = addDays(d, 5)) expect(fromPersian(shortDay(d))).toBe(d);
  });
  it("knows its months", () => {
    expect(persianMonth("2026-12-27")).toEqual(["2026-12-22", "2027-01-20"]);
    expect(addPersianMonths("2026-12-27", 3)).toBe("2027-03-26");
    expect(addPersianMonths("2026-09-22", 6)).toBe("2027-03-20");
  });
});
