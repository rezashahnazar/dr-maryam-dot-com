import burgundy from "@/assets/brand/lockup-header-burgundy.svg";
import cream from "@/assets/brand/lockup-header-cream.svg";
import { doctor } from "@/content/practice";

/** `overlay` is the home page, where the header starts clear over the opening picture. */
export function Header({ overlay = false }: { overlay?: boolean }) {
  return (
    <header className={overlay ? "bar" : "bar solid stays"} id="bar">
      <a className="brand" href={overlay ? "#top" : "/"} aria-label={doctor.name}>
        <img className="dk" src={burgundy.src} alt="" width={658} height={112} />
        <img className="lt" src={cream.src} alt="" width={658} height={112} />
      </a>
      <nav aria-label="اصلی">
        <a href={overlay ? "#treatments" : "/treatments"}>درمان‌ها</a>
        <a href={overlay ? "#offices" : "/#offices"}>مطب‌ها</a>
        <a href={doctor.instagram} target="_blank" rel="noopener">اینستاگرام</a>
      </nav>
      <a className="btn" href="/book" data-book="">رزرو نوبت</a>
    </header>
  );
}
