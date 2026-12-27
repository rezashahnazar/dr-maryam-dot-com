import type { MetadataRoute } from "next";
import { factsChecked, officeIds } from "@/content/practice";
import { treatments } from "@/content/treatments";
import { readPrices } from "@/lib/prices";
import { ORIGIN } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["/", "/treatments", ...(readPrices() ? ["/prices"] : []), ...treatments.map((t) => `/treatments/${t.slug}`), ...officeIds.map((o) => `/offices/${o}`), "/book", "/privacy"];
  return paths.map((path) => ({ url: `${ORIGIN}${path}`, lastModified: factsChecked }));
}
