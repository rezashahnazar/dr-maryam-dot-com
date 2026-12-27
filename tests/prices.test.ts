import { describe, expect, it } from "vitest";
import { priceGroups } from "../src/content/price-list";
import { treatments } from "../src/content/treatments";
import { faDate, priced, readPrices, toman } from "../src/lib/prices";

// Made-up figures: the real ones are not in this repository.
const list = (t: unknown, asOf = "2026-12-27") => JSON.stringify({ asOf, t });

describe("price list", () => {
  it("has unique ids and only names real treatment pages", () => {
    const items = priceGroups.flatMap((g) => g.items);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    const slugs = new Set(treatments.map((t) => t.slug));
    expect(items.flatMap((i) => i.for ?? []).filter((s) => !slugs.has(s))).toEqual([]);
  });

  it("shows nothing when the list is missing or unreadable", () => {
    for (const raw of [undefined, "", "{", list({}), list({ "botox-face": [1, 2] }, "today"), list({ "botox-face": [null, null] })]) {
      expect(readPrices(raw)).toBeNull();
    }
  });

  it("keeps the rows that have a figure, by treatment too", () => {
    const prices = readPrices(list({ "botox-face": [1, 2], "filler-alcaresa": [3, null], unknown: [9, 9], "co2-face": [0, 1] }))!;
    expect(priced(prices).flatMap((g) => g.items.map((i) => i.id))).toEqual(["botox-face", "filler-alcaresa"]);
    expect(priced(prices, "botox").flatMap((g) => g.items.map((i) => i.id))).toEqual(["botox-face"]);
  });

  it("writes tomans and Persian dates", () => {
    expect(toman(1500)).toBe("۱٬۵۰۰٬۰۰۰");
    expect(faDate("2026-12-27")).toBe("۶ دی ۱۴۰۵");
  });
});
