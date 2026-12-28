import { otherLang, twin, type Lang } from "@/content/lang";
import { words } from "@/content/words";

/** The way to this page in the other language, written in that language. */
export function Other({ lang, path }: { lang: Lang; path: string }) {
  const to = otherLang(lang);
  return <a className="lang" href={twin(lang, path)} hrefLang={to} lang={to} dir={to === "fa" ? "rtl" : "ltr"}>{words[lang].other}</a>;
}
