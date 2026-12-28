import type { MetadataRoute } from "next";
import { at, langs } from "@/content/lang";
import { factsChecked, officeIds } from "@/content/practice";
import { treatments } from "@/content/treatments";
import { sitePairs } from "@/lib/gallery";
import { sitePieces } from "@/lib/pieces";
import { languagesOf } from "@/lib/meta";
import { currentPrices } from "@/lib/pricebook";
import { ORIGIN } from "@/lib/site";

export const revalidate = 600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const paths = ["/", "/treatments", ...((await currentPrices()) ? ["/prices"] : []), ...((await sitePairs()).length ? ["/before-after"] : []), ...treatments.map((t) => `/treatments/${t.slug}`), ...officeIds.map((o) => `/offices/${o}`), "/book", "/privacy"];
  const pieces = await sitePieces();
  // A page in two languages is two entries, and each names both.
  const pages = paths.flatMap((path) => { const languages = languagesOf(path); return (languages ? langs : (["fa"] as const)).map((lang) => ({ url: `${ORIGIN}${at(lang, path)}`, lastModified: factsChecked as string | Date, ...(languages ? { alternates: { languages } } : {}) })); });
  return [...pages, ...(pieces.length ? [{ url: `${ORIGIN}/read`, lastModified: pieces[0]!.updated_at }] : []), ...pieces.map((p) => ({ url: `${ORIGIN}/read/${p.slug}`, lastModified: p.updated_at }))];
}
