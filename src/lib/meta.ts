/** Title, description, canonical address, the same page in the other language and sharing tags, kept together so none goes missing. */
import type { Metadata, Viewport } from "next";
import { at, otherLang, paired, type Lang } from "@/content/lang";
import { doctor } from "@/content/practice";
import { doctorIn, small } from "@/content/said";
import { HOST, ORIGIN } from "./site";

const areas = { fa: "در کرج و تهران", en: "in Karaj and Tehran" };
const locale = { fa: "fa_IR", en: "en_US" };
export const homeTitle: Record<Lang, string> = { fa: `${doctor.name} | ${doctor.specialty} ${areas.fa}`, en: `${doctor.latin} | ${doctor.boardEn} in Tehran and Karaj` };
const addressOf = (lang: Lang, path: string) => `${ORIGIN}${at(lang, path)}`;

/**
 * Both versions of a page name each other. Someone who reads neither language is sent to the English one: Persian
 * readers are matched by "fa" wherever they are, and anyone else is likelier to read English.
 */
export const languagesOf = (path: string) => (paired(path) ? { fa: addressOf("fa", path), en: addressOf("en", path), "x-default": addressOf("en", path) } : undefined);

/** `path` is the page's Persian address in both languages. */
export function pageMeta({ lang = "fa", title, description, path }: { lang?: Lang; title: string; description: string; path: string }): Metadata {
  const who = doctorIn(lang), url = addressOf(lang, path), home = path === "/", languages = languagesOf(path);
  const full = home ? title : `${title} | ${who.name}`;
  const image = { url: lang === "fa" ? "/og.jpg" : "/og-en.jpg", width: 1200, height: 630, alt: `${who.name}${lang === "fa" ? "، " : ", "}${small(who.specialty)} ${areas[lang]}` };
  return {
    title: home ? { absolute: title } : title,
    description,
    alternates: { canonical: url, languages },
    openGraph: { type: "website", locale: locale[lang], ...(languages ? { alternateLocale: locale[otherLang(lang)] } : {}), siteName: who.name, url, title: full, description, images: [image] },
    twitter: { card: "summary_large_image", title: full, description, images: [image] },
  };
}

/** What every page of a language starts from. Each root layout spreads it and adds its own. */
export const rootMeta = (lang: Lang): Metadata => ({
  metadataBase: new URL(HOST),
  title: { default: homeTitle[lang], template: `%s | ${doctorIn(lang).name}` },
  applicationName: doctorIn(lang).name,
  authors: [{ name: doctor.latin }],
  formatDetection: { telephone: false },
});
export const rootViewport: Viewport = { themeColor: "#fffdfc", colorScheme: "light" };
