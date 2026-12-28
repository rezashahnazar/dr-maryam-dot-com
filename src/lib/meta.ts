/** Title, description, canonical address, the same page in the other language and sharing tags, kept together so none goes missing. */
import type { Metadata, Viewport } from "next";
import { at, otherLang, paired, type Lang } from "@/content/lang";
import { doctor } from "@/content/practice";
import { doctorIn } from "@/content/said";
import { shareImage } from "./share";
import { HOST, ORIGIN } from "./site";

const locale = { fa: "fa_IR", en: "en_US" };
export const homeTitle: Record<Lang, string> = { fa: `${doctor.name} | متخصص پوست و مو در کرج و تهران`, en: `${doctor.latin} | Dermatologist in Tehran and Karaj` };
const addressOf = (lang: Lang, path: string) => `${ORIGIN}${at(lang, path)}`;

/** What a page of search results has room for before it cuts a title or a description short. */
export const ROOM = { title: 62, description: 160 } as const;
const family = { fa: "دکتر حاجی‌بابایی", en: "Dr. Hajibabaei" };
/** The page's own title with her name after it: in full where there is room, then her family name, then none, for the longest articles. */
export const titled = (lang: Lang, title: string) => [`${title} | ${doctorIn(lang).name}`, `${title} | ${family[lang]}`].find((x) => x.length <= ROOM.title) ?? (title.length > 50 ? title : `${title} | ${family[lang]}`);
/** The first of these endings, longest first, that still fits after the beginning. */
export const fitting = (start: string, ...ends: string[]) => ends.map((e) => `${start} ${e}`).find((x) => x.length <= ROOM.description) ?? start;
/** The opening words of an article, cut between two words. */
export const opening = (text: string, room: number = ROOM.description) => { const t = text.replace(/\s+/g, " ").trim(); return t.length <= room ? t : `${t.slice(0, t.lastIndexOf(" ", room - 1)).replace(/[،؛:,.]$/, "")}…`; };

/**
 * Both versions of a page name each other. Someone who reads neither language is sent to the English one: Persian
 * readers are matched by "fa" wherever they are, and anyone else is likelier to read English.
 */
export const languagesOf = (path: string) => (paired(path) ? { fa: addressOf("fa", path), en: addressOf("en", path), "x-default": addressOf("en", path) } : undefined);

/** `path` is the page's Persian address in both languages. `written` is for an article: the days it was published and last changed. */
export function pageMeta({ lang = "fa", title, description, path, written }: { lang?: Lang; title: string; description: string; path: string; written?: { first: Date; last: Date } }): Metadata {
  const url = addressOf(lang, path), languages = languagesOf(path), full = path === "/" ? title : titled(lang, title), image = shareImage(lang, path);
  const shared = { locale: locale[lang], ...(languages ? { alternateLocale: locale[otherLang(lang)] } : {}), siteName: doctorIn(lang).name, url, title: full, description, images: [image] };
  return {
    title: { absolute: full },
    description,
    alternates: { canonical: url, languages },
    // Search engines may show the whole picture and as much of the text as they like. Pages of one person never come through here.
    robots: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
    openGraph: written ? { ...shared, type: "article", publishedTime: written.first.toISOString(), modifiedTime: written.last.toISOString(), authors: [ORIGIN] } : { ...shared, type: "website" },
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
/** The public pages also carry the marks by which Google and Bing know whose site it is. Each is printed only once it is set. */
export function siteMeta(lang: Lang): Metadata {
  // Pasted as Google and Bing hand it out, the code may still be inside its tag or its DNS line.
  const code = (v = "") => (/content="([^"]+)"/.exec(v)?.[1] ?? v.replace(/^google-site-verification=/, "")).trim(), google = code(process.env.GOOGLE_SITE_VERIFICATION), bing = code(process.env.BING_SITE_VERIFICATION);
  return { ...rootMeta(lang), ...(google || bing ? { verification: { ...(google && { google }), ...(bing && { other: { "msvalidate.01": bing } }) } } : {}) };
}
export const rootViewport: Viewport = { themeColor: "#fffdfb", colorScheme: "light" };
