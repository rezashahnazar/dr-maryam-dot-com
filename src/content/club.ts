/** What the club is made of. Every figure is only a starting point; the clinic sets its own, and nothing counts until it is switched on. */
import { priceGroups } from "./price-list";

export type Level = { name: string; visits: number; plus: number };
export type Quiet = { office: string; weekday: string; from: string; to: string };
export type ClubRules = {
  on: boolean;
  /** Percent of what was paid that comes back, by the part of the price list it was paid for. */
  rates: Record<string, number>;
  /** Extra percent in the hours that are usually empty. */
  quiet: { plus: number; hours: Quiet[] };
  /** Days until credit can be used, and months until it ends. */
  opens: number; months: number;
  /** The largest share of a bill that credit may pay, and the most one visit can earn. */
  share: number; cap: number;
  welcome: number; birthday: number;
  /** Coming back for the check or the repeat near its day. */
  back: number;
  friend: { giver: number; guest: number };
  /** By visits kept in the last twelve months, never by money spent. */
  levels: Level[];
};
export const OTHER = "other";
export const rateGroups: readonly { id: string; name: string }[] = [...priceGroups.map((g) => ({ id: g.id, name: g.name })), { id: OTHER, name: "ویزیت و بقیه" }];
export const START: ClubRules = {
  on: false,
  rates: { injections: 3, gels: 3, meso: 5, laser: 3, surgery: 0, [OTHER]: 0 },
  quiet: { plus: 0, hours: [] },
  opens: 1, months: 12, share: 20, cap: 1_000_000,
  welcome: 0, birthday: 200_000, back: 150_000,
  friend: { giver: 0, guest: 0 },
  levels: [{ name: "همراه", visits: 0, plus: 0 }, { name: "همراه نقره‌ای", visits: 4, plus: 1 }, { name: "همراه طلایی", visits: 8, plus: 2 }],
};
export const creditKinds = { visit: "از پرداخت", welcome: "خوش‌آمد", birthday: "تولد", friend: "معرفی", return: "مراجعه‌ی به‌موقع", gift: "هدیه‌ی مطب", card: "کارت هدیه", campaign: "پیشنهاد" } as const;
export type CreditKind = keyof typeof creditKinds;

/** The faces a card can have. Print colors are in millimetres and CMYK in src/lib/cardprint.ts. */
export const designs = [
  { id: "wine", name: "شرابی", base: "#651d32", ink: "#dfbe9b" },
  { id: "paper", name: "کاغذی", base: "#f3efea", ink: "#651d32" },
  { id: "night", name: "شب", base: "#1c1618", ink: "#d8b48e" },
] as const;
export type DesignId = (typeof designs)[number]["id"];
