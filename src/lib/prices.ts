import type { Lang } from "@/content/lang";
import { priceGroups, type PriceGroup } from "@/content/price-list";
import { dayIn } from "./days";

/** [Karaj, Tehran] in thousands of tomans; null where an office does not offer the item. */
type Pair = readonly [number | null, number | null];
export type Prices = { asOf: string; figures: Readonly<Record<string, Pair>> };

const isPair = (v: unknown): v is Pair =>
  Array.isArray(v) && v.length === 2 && v.every((n) => n === null || (Number.isInteger(n) && n > 0)) && v.some((n) => n !== null);

/**
 * PRICE_LIST is `{"asOf":"YYYY-MM-DD","t":{"<item id>":[karaj,tehran]}}`.
 * Without it, or if it cannot be read, the site shows no prices at all.
 */
export function readPrices(raw: string | undefined = process.env.PRICE_LIST): Prices | null {
  if (!raw) return null;
  try {
    const { asOf, t } = JSON.parse(raw) as { asOf?: unknown; t?: Record<string, unknown> };
    if (typeof asOf !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(asOf) || !t) return null;
    const figures: Record<string, Pair> = {};
    for (const item of priceGroups.flatMap((g) => g.items)) {
      const pair = t[item.id];
      if (isPair(pair)) figures[item.id] = pair;
    }
    return Object.keys(figures).length ? { asOf, figures } : null;
  } catch {
    return null;
  }
}

/** The groups, keeping only rows that have a figure (and, if asked, belong to one treatment). */
export function priced(prices: Prices, treatment?: string): PriceGroup[] {
  return priceGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => prices.figures[i.id] && (!treatment || i.for?.includes(treatment))) }))
    .filter((g) => g.items.length);
}

const number = new Intl.NumberFormat("fa-IR");
const plain = new Intl.NumberFormat("en-US");
export const toman = (thousands: number, lang: Lang = "fa") => (lang === "fa" ? number : plain).format(thousands * 1000);

const date = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const faDate = (iso: string) => date.format(new Date(`${iso}T00:00:00Z`));
export const dateIn = (lang: Lang, iso: string) => (lang === "fa" ? faDate(iso) : dayIn.withYear(iso));
