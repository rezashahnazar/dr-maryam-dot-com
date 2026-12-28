import heroTall from "@/assets/img/hero-tall.webp";
import heroWide from "@/assets/img/hero-wide.webp";
import { doctor, officeIds, officeOn, offices, type Weekday } from "@/content/practice";

/** The Iranian week, Saturday first. */
const WEEK: readonly [Weekday, string, string][] = [
  ["Sat", "شنبه", "ش"], ["Sun", "یکشنبه", "ی"], ["Mon", "دوشنبه", "د"], ["Tue", "سه‌شنبه", "س"],
  ["Wed", "چهارشنبه", "چ"], ["Thu", "پنجشنبه", "پ"], ["Fri", "جمعه", "ج"],
];

export function Hero() {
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
        <p>{doctor.specialty}.<br />دانش‌آموخته‌ی {doctor.school}.</p>
        <div className="acts">
          <a className="btn" href="/book" data-book="">رزرو نوبت</a>
          <a className="btn quiet" href="#treatments">درمان‌ها</a>
        </div>
      </div>

      <div className="week">
        <ol aria-label="برنامه‌ی هفتگی مطب‌ها">
          {WEEK.map(([day, long, short], i) => {
            const office = officeOn(day);
            const label = (
              <>
                <span className="d"><span className="long">{long}</span><abbr title={long} aria-hidden="true">{short}</abbr></span>
                <span className="now">امروز</span>
              </>
            );
            return (
              <li key={day} data-day={day} data-office={office ?? undefined} style={{ ["--i" as string]: i }}>
                {office ? (
                  <a href={`/book?office=${office}`} data-book={office}>{label}<b>{offices[office].name}</b></a>
                ) : (
                  <span>{label}<b aria-label="مطب ندارد">تعطیل</b></span>
                )}
              </li>
            );
          })}
        </ol>
        <ul>
          {officeIds.map((id) => (
            <li key={id} data-office={id}>
              <a href={`tel:${offices[id].tel}`}>
                <span>مطب {offices[id].name}</span>
                <bdi dir="ltr">{offices[id].phone}</bdi>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
