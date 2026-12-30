import type { MetadataRoute } from "next";
import { at } from "@/content/lang";
import { languagesOf } from "@/lib/meta";
import { publicPages } from "@/lib/pages";
import { ORIGIN } from "@/lib/site";

export const revalidate = 600;

/** A page in two languages is two entries, and each names both. The day beside each is the day what it says last changed. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return (await publicPages()).flatMap(({ path, langs, changed, images }) => { const languages = languagesOf(path); return langs.map((lang) => ({ url: `${ORIGIN}${at(lang, path)}`, lastModified: changed, images: images[lang], ...(languages ? { alternates: { languages } } : {}) })); });
}
