import cream from "@/assets/brand/lockup-header-cream.svg";
import creamEn from "@/assets/brand/lockup-header-cream-en.svg";
import { at, type Lang } from "@/content/lang";
import { doctor, officeIds } from "@/content/practice";
import { doctorIn, officeIn } from "@/content/said";
import { words } from "@/content/words";
import { publicFacts } from "@/lib/facts";
import { sitePairs } from "@/lib/gallery";
import { siteParts } from "@/lib/community";
import { sitePieces } from "@/lib/pieces";
import { askPage } from "@/lib/questions";
import { faDigits } from "@/lib/days";
import { currentPrices } from "@/lib/pricebook";
import { Other } from "./Other";

export async function Footer({ lang = "fa", path }: { lang?: Lang; path: string }) {
  const w = words[lang], fa = lang === "fa", mark = fa ? cream : creamEn, who = doctorIn(lang);
  const { council } = await publicFacts();
  // The opening page and the office pages say it beside her name already.
  const said = path === "/" || path.startsWith("/offices/");
  return (
    <footer>
      <div className="wrap">
        <div className="f-top">
          <div>
            <a className="brand" href={at(lang, "/")} aria-label={who.name}>
              <img src={mark.src} alt="" width={fa ? 199 : 213} height={40} loading="lazy" />
            </a>
            {(!said || council) && <p className="f-who">{!said && <><span>{who.board}</span> <span>{who.training}</span></>}{council && <span>{fa ? `شماره‌ی نظام پزشکی ${faDigits(council)}` : `Medical council number ${council}`}</span>}</p>}
          </div>
          <div className="f-offices">
            {officeIds.map((id) => officeIn(lang, id)).map((o) => (
              <p key={o.id}>
                <a href={at(lang, `/offices/${o.id}`)}>{o.label}</a>
                <span>{o.daysText}</span>
                <a href={`tel:${o.tel}`}><bdi dir="ltr">{o.phone}</bdi></a>
              </p>
            ))}
          </div>
        </div>
        <div className="f-row">
          <a href={at(lang, "/treatments")}>{w.treatments}</a>
          {(await currentPrices()) && <a href={at(lang, "/prices")}>{w.prices}</a>}
          {fa && (await sitePairs()).length > 0 && <a href="/before-after">قبل و بعد</a>}
          {fa && (await sitePieces()).length > 0 && <a href="/read">خواندنی‌ها</a>}
          {fa && (await askPage()).shown && <a href="/ask">پرسش و پاسخ</a>}
          {fa && (await siteParts()).gifts && <a href="/gift">کارت هدیه</a>}
          <a href={at(lang, "/book")}>{w.book}</a>
          {fa && <a href="/me">صفحه‌ی من</a>}
          <a href={doctor.instagram} target="_blank" rel="noopener">{w.instagram}</a>
          <a href={at(lang, "/privacy")}>{w.privacy}</a>
          <Other lang={lang} path={path} />
        </div>
      </div>
    </footer>
  );
}
