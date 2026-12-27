import type { MetadataRoute } from "next";
import { factsChecked, officeIds } from "@/content/practice";
import { treatments } from "@/content/treatments";
import { sitePairs } from "@/lib/gallery";
import { sitePieces } from "@/lib/pieces";
import { currentPrices } from "@/lib/pricebook";
import { ORIGIN } from "@/lib/site";

export const revalidate = 600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const paths = ["/", "/treatments", ...((await currentPrices()) ? ["/prices"] : []), ...((await sitePairs()).length ? ["/before-after"] : []), ...treatments.map((t) => `/treatments/${t.slug}`), ...officeIds.map((o) => `/offices/${o}`), "/book", "/privacy"];
  const pieces = await sitePieces();
  return [...paths.map((path) => ({ url: `${ORIGIN}${path}`, lastModified: factsChecked as string | Date })), ...(pieces.length ? [{ url: `${ORIGIN}/read`, lastModified: pieces[0]!.updated_at }] : []), ...pieces.map((p) => ({ url: `${ORIGIN}/read/${p.slug}`, lastModified: p.updated_at }))];
}
