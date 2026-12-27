import { cache } from "react";
import { codesOn } from "./codes";
import { hasDb, pool } from "./db";
import { hoursOf, onlineOn, type Hours } from "./schedule";
import { everyOfficeStaffed } from "./staff";

export { ORIGIN } from "./origin";
/** Where this build can be reached now. Share pictures use it, so they work on a copy too. */
export const HOST = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";

/**
 * Online booking is opened by hand in the clinic app, and works only while someone at every office can read a request.
 * Until then the site asks people to phone and collects nothing.
 */
const takesRequests = async () => (await onlineOn(pool())) && everyOfficeStaffed(pool(), codesOn());
export const bookingOpen = cache(async () => (hasDb() ? takesRequests().catch((e: Error) => (console.error("Could not read the staff list", e.message), false)) : false));

/** The hours written in the clinic app. Empty until then, and pages show the days alone. */
export const publicHours = cache(async (): Promise<Hours> => {
  const none: Hours = { karaj: {}, tehran: {} };
  return hasDb() ? hoursOf(pool()).catch(() => none) : none;
});
