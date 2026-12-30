import burgundy from "@/assets/brand/lockup-header-burgundy.svg";
import burgundyEn from "@/assets/brand/lockup-header-burgundy-en.svg";
import { AiMark } from "@/app/clinic/ui/mark";
import { at, type Lang } from "@/content/lang";
import { doctorIn } from "@/content/said";
import { words } from "@/content/words";
import { sitePairs } from "@/lib/gallery";
import { currentPrices } from "@/lib/pricebook";
import { Other } from "./Other";

/** `path` is this page's Persian address. On the opening page the menu's links stay on the page instead of loading it again. */
export async function Header({ lang = "fa", path }: { lang?: Lang; path: string }) {
  const w = words[lang], home = path === "/", fa = lang === "fa", mark = fa ? burgundy : burgundyEn;
  return (
    <>
      <header className="bar">
        <div className="wrap">
          <a className="brand" href={home ? "#top" : at(lang, "/")} aria-label={doctorIn(lang).name}>
            <img src={mark.src} alt="" width={fa ? 199 : 213} height={40} />
          </a>
          <a className="ask-open" href={at(lang, "/#ask")} data-ask=""><AiMark quiet />{w.ask.open}</a>
          <nav aria-label={w.main}>
            <a href={home ? "#treatments" : at(lang, "/treatments")}>{w.treatments}</a>
            {(await currentPrices()) && <a href={at(lang, "/prices")}>{w.prices}</a>}
            {fa && (await sitePairs()).length > 0 && <a href="/before-after" className="less">قبل و بعد</a>}
            <a className="less" href={home ? "#offices" : at(lang, "/#offices")}>{w.offices}</a>
            {fa && <a href="/me">صفحه‌ی من</a>}
            <Other lang={lang} path={path} />
          </nav>
          <a className="btn" href={at(lang, "/book")} data-book="">{w.book}</a>
        </div>
      </header>
      {/* On phones the bar has no room for it, so it stands on its own line, just under the button. */}
      <p className={`other-lang${home ? " on-photo" : ""}`}><Other lang={lang} path={path} /></p>
    </>
  );
}
