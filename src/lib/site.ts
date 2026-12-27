import { hasDb, pool } from "./db";
import { everyOfficeStaffed } from "./staff";

/** Her own address. Canonical links, the sitemap and structured data always use it. */
export const ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.dr-maryam.com").replace(/\/$/, "");
/** Where this build can be reached now. Share pictures use it, so they work on a copy too. */
export const HOST = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";

let known: { open: boolean; until: number } | undefined;
/**
 * Online booking opens only when a request can be saved and someone at that office can read it.
 * Until then the site asks people to phone and collects nothing.
 */
export async function bookingOpen() {
  if (!hasDb()) return false;
  if (known && known.until > Date.now()) return known.open;
  const open = await everyOfficeStaffed(pool()).catch((e: Error) => (console.error("Could not read the staff list", e.message), false));
  known = { open, until: Date.now() + 30_000 };
  return open;
}
export const forgetBooking = () => { known = undefined; };
