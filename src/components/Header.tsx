import burgundy from "@/assets/brand/lockup-header-burgundy.svg";
import { doctor } from "@/content/practice";
import { sitePairs } from "@/lib/gallery";
import { currentPrices } from "@/lib/pricebook";

/** `home` keeps the menu's links on the page instead of loading it again. */
export async function Header({ home = false }: { home?: boolean }) {
  return (
    <header className="bar">
      <div className="wrap">
        <a className="brand" href={home ? "#top" : "/"} aria-label={doctor.name}>
          <img src={burgundy.src} alt="" width={658} height={112} />
        </a>
        <nav aria-label="اصلی">
          <a href={home ? "#treatments" : "/treatments"}>درمان‌ها</a>
          {(await currentPrices()) && <a className="keep" href="/prices">قیمت‌ها</a>}
          {(await sitePairs()).length > 0 && <a href="/before-after">قبل و بعد</a>}
          <a href={home ? "#offices" : "/#offices"}>مطب‌ها</a>
          <a href={doctor.instagram} target="_blank" rel="noopener">اینستاگرام</a>
        </nav>
        <a className="btn" href="/book" data-book="">رزرو نوبت</a>
      </div>
    </header>
  );
}
