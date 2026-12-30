/**
 * How someone finds the clinic. A few kinds of place, never an address: the site counts them by the day, a booking keeps
 * the one it came from, and a patient keeps the first.
 */
export const sources = {
  reel: "لینک ریل", instagram: "اینستاگرام", google: "گوگل", friend: "دوست و آشنا", letter: "ایمیل مطب", share: "لینک اشتراکی", messenger: "پیام‌رسان",
  map: "نقشه", doctor: "پزشک دیگر", passer: "از جلوی مطب", site: "سایت دیگر", other: "راه دیگر", straight: "مستقیم",
} as const;
export type Source = keyof typeof sources;
export const isSource = (x: unknown): x is Source => typeof x === "string" && Object.hasOwn(sources, x);
/** What someone may say at the desk. The rest is only ever seen by the site. */
export const atDesk = ["instagram", "google", "friend", "doctor", "map", "passer", "other"] as const satisfies readonly Source[];
/** Typed the address, or came from somewhere that does not say so. As an answer to "how did you find us" it says nothing. */
export const says = (x: Source | null | undefined): x is Exclude<Source, "straight"> => Boolean(x) && x !== "straight";

/** What is counted, in the order people do it. `ask` is a question to the site's own field, by the treatment it was about. */
export const steps = ["visit", "view", "open", "time", "sent", "ask"] as const;
export type Step = (typeof steps)[number];
export const isStep = (x: unknown): x is Step => (steps as readonly unknown[]).includes(x);

const places: readonly [RegExp, Source][] = [
  [/(^|\.)instagram\.com$|^com\.instagram\./, "instagram"], [/(^|\.)google\.[a-z.]{2,6}$|^com\.google\.|(^|\.)bing\.com$|(^|\.)duckduckgo\.com$|(^|\.)yandex\.[a-z]+$/, "google"],
  [/(^|\.)(t\.me|telegram\.(org|me)|whatsapp\.com|wa\.me|bale\.ai|ble\.ir|eitaa\.com|rubika\.ir)$|^org\.telegram\.|^com\.whatsapp/, "messenger"], [/(^|\.)(neshan\.org|balad\.ir|maps\.app\.goo\.gl)$/, "map"],
];
/** The kind of place a visitor came from, by the name of the site before this one. The rest of that address is never looked at. */
export function placeOf(host: string, own: string): Source | null {
  const h = host.toLowerCase().replace(/^www\./, "");
  if (!h) return "straight";
  if (h === own.toLowerCase().replace(/^www\./, "")) return null;
  // Google's maps say so in their own name.
  if (/^maps\.google\./.test(h)) return "map";
  return places.find(([r]) => r.test(h))?.[1] ?? "site";
}
