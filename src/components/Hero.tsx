import heroTall from "@/assets/img/hero-tall.webp";
import heroWide from "@/assets/img/hero-wide.webp";
import { at, type Lang } from "@/content/lang";
import { officeIds, officeOn, type Weekday } from "@/content/practice";
import { doctorIn, officeIn, weekIn } from "@/content/said";
import { words } from "@/content/words";

/** The Iranian week, Saturday first. The short names are the ones people say. */
const WEEK: readonly [Weekday, string, string][] = [
  ["Sat", "شنبه", "شنبه"], ["Sun", "یکشنبه", "یک"], ["Mon", "دوشنبه", "دو"], ["Tue", "سه‌شنبه", "سه"],
  ["Wed", "چهارشنبه", "چهار"], ["Thu", "پنجشنبه", "پنج"], ["Fri", "جمعه", "جمعه"],
];

export function Hero({ lang }: { lang: Lang }) {
  const fa = lang === "fa", w = words[lang], doctor = doctorIn(lang), strip = fa ? WEEK : weekIn(lang).map((x) => [x.day, x.full, x.short] as const);
  return (
    <section className="hero" aria-labelledby="name">
      <link rel="preload" as="image" href={heroWide.src} media="(min-width:901px)" fetchPriority="high" />
      <link rel="preload" as="image" href={heroTall.src} media="(max-width:900px)" fetchPriority="high" />

      <div className="photo">
        <picture>
          <source media="(min-width:901px)" srcSet={heroWide.src} width={heroWide.width} height={heroWide.height} />
          <img src={heroTall.src} width={heroTall.width} height={heroTall.height} alt="" fetchPriority="high" />
        </picture>
      </div>

      <div className="intro">
        <h1 id="name">{doctor.name}</h1>
        <p><span>{doctor.title}.</span> <span>{doctor.training}.</span></p>
        <div className="acts">
          <a className="btn" href={at(lang, "/book")} data-book="">{w.book}</a>
          <a className="btn quiet" href="#treatments">{w.treatments}</a>
        </div>
      </div>

      <div className="week">
        <ol aria-label={w.weekly}>
          {strip.map(([day, long, short], i) => {
            const office = officeOn(day);
            const label = (
              <>
                <span className="d"><span className="long">{long}</span><abbr title={long} aria-hidden="true">{short}</abbr></span>
                <span className="now">{w.today}</span>
              </>
            );
            return (
              <li key={day} data-day={day} data-office={office ?? undefined} style={{ ["--i" as string]: i }}>
                {office ? (
                  <a href={at(lang, `/book?office=${office}`)} data-book={office}>{label}<b>{officeIn(lang, office).name}</b></a>
                ) : (
                  <span>{label}<b {...(fa && { "aria-label": "مطب ندارد" })}>{w.closed}</b></span>
                )}
              </li>
            );
          })}
        </ol>
        <ul>
          {officeIds.map((id) => officeIn(lang, id)).map((o) => (
            <li key={o.id} data-office={o.id}>
              <a href={`tel:${o.tel}`}>
                <span>{o.label}</span>
                <bdi dir="ltr">{o.phone}</bdi>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
