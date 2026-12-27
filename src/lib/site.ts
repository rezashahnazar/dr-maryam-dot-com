import { everyOfficeHasDesk } from "./desk";

/** Her own address. Canonical links, the sitemap and structured data always use it. */
export const ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.dr-maryam.com").replace(/\/$/, "");
/** Where this build can be reached now. Share pictures use it, so they work before the domain moves here. */
export const HOST = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";
/**
 * Online booking opens only when a request can be saved and someone at that office can read it.
 * Until then the site asks people to phone and collects nothing.
 */
export const bookingOpen = () => Boolean(process.env.DATABASE_URL) && everyOfficeHasDesk();
