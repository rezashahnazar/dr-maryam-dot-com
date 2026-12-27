import type { MetadataRoute } from "next";
import { factsChecked, officeIds } from "@/content/practice";
import { treatments } from "@/content/treatments";
import { currentPrices } from "@/lib/pricebook";
import { ORIGIN } from "@/lib/site";

export const revalidate = 600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const paths = ["/", "/treatments", ...((await currentPrices()) ? ["/prices"] : []), ...treatments.map((t) => `/treatments/${t.slug}`), ...officeIds.map((o) => `/offices/${o}`), "/book", "/privacy"];
  return paths.map((path) => ({ url: `${ORIGIN}${path}`, lastModified: factsChecked }));
}
