import type { MetadataRoute } from "next";
import { ORIGIN } from "@/lib/site";

/** Search engines and AI answer engines are welcome on every public page. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/clinic", "/my/", "/how/", "/visit/", "/sooner/", "/en/visit/", "/en/sooner/", "/api/"] }, sitemap: `${ORIGIN}/sitemap.xml`, host: ORIGIN };
}
