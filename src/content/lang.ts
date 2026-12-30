/** The public site speaks two languages: Persian at the root, English under /en. Everything else here is Persian. */
export type Lang = "fa" | "en";
export const langs = ["fa", "en"] as const satisfies readonly Lang[];
export const isLang = (v: unknown): v is Lang => v === "fa" || v === "en";
/** Whatever was asked for, one of the two. */
export const asLang = (v: unknown): Lang => (isLang(v) ? v : "fa");
export const otherLang = (lang: Lang): Lang => (lang === "fa" ? "en" : "fa");

/** Pages are named by their Persian address. These are the ones that exist in both languages. */
const PAIRED = /^\/(?:$|treatments(?:\/[a-z0-9-]+)?$|prices$|offices\/(?:karaj|tehran)$|book$|privacy$|(?:visit|sooner)\/[0-9a-f-]{36}$)/;
export const paired = (path: string) => PAIRED.test(path.split("?")[0]!);
/** The address of a page in a language. */
export const at = (lang: Lang, path: string) => (lang === "fa" ? path : path === "/" ? "/en" : path.startsWith("/#") ? `/en${path.slice(1)}` : `/en${path}`);
/** The same page in the other language, or that language's home when there is none. */
export const twin = (lang: Lang, path: string) => at(otherLang(lang), paired(path) ? path : "/");
