import type { Metadata } from "next";
import { preload } from "react-dom";
import dropper from "@/assets/img/dropper.webp";
import heroTall from "@/assets/img/hero-tall.webp";
import heroWide from "@/assets/img/hero-wide.webp";
import liquid from "@/assets/img/liquid.webp";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { HomeEffects } from "@/components/HomeEffects";
import { JsonLd } from "@/components/JsonLd";
import { Treatments } from "@/components/Treatments";
import { faq } from "@/content/faq";
import { doctor, officeIds, officeOn, offices, week } from "@/content/practice";
import { pageMeta } from "@/lib/meta";
import { clinic, faqPage, graph, person, website } from "@/lib/schema";
import { bookingOpen } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: `${doctor.name} | ${doctor.specialty} در کرج و تهران`,
  description: `مطب ${doctor.name}، ${doctor.specialty}، در کرج و شهرک غرب تهران. تزریقات، لیزر و جراحی‌های کوچک، درمان پوست و مو. ${bookingOpen() ? "رزرو نوبت آنلاین و تلفنی." : "رزرو نوبت تلفنی."}`,
  path: "/",
});

const statement = "اول معاینه، بعد تصمیم.";
const tall = "(max-width: 760px), (orientation: portrait)";

export default function Home() {
  preload(heroTall.src, { as: "image", media: tall, fetchPriority: "high" });
  preload(heroWide.src, { as: "image", media: "(min-width: 761px) and (orientation: landscape)", fetchPriority: "high" });
  const questions = faq(bookingOpen());

  return (
    <>
      <JsonLd data={graph(website(), person(), ...officeIds.map(clinic), faqPage(questions))} />
      <a className="skip" href="#treatments">رفتن به محتوا</a>
      <Header overlay />
      <main id="top">
        <section className="hero" aria-labelledby="name">
          <div className="hero-media" id="heroMedia">
            <picture>
              <source media={tall} srcSet={heroTall.src} />
              <img src={heroWide.src} alt="" fetchPriority="high" />
            </picture>
          </div>
          <div className="hero-copy" id="heroCopy">
            <h1 id="name">
              <span className="line"><span>{doctor.given}</span></span>{" "}
              <span className="line"><span>{doctor.family}</span></span>
            </h1>
            <p>{doctor.specialty}.<br />دانش‌آموخته‌ی {doctor.school}.</p>
          </div>
          <div className="hero-foot">
            {officeIds.map((id) => (
              <a key={id} className="next" href={`/book?office=${id}`} data-book={id}>
                <span data-next-label={bookingOpen() ? `رزرو ${offices[id].name} از` : undefined}>مطب {offices[id].name}</span>
                <b data-next={bookingOpen() ? id : undefined}>{offices[id].daysText}</b>
              </a>
            ))}
            <a className="btn big" href="/book" data-book="">رزرو نوبت</a>
          </div>
          <div className="hero-shade" id="heroShade" />
        </section>

        <div className="over">
          <section className="statement">
            <h2>
              {statement.split(" ").map((word, i) => (
                <span key={i}><span className="w">{word}</span>{" "}</span>
              ))}
            </h2>
            <figure id="stPhoto"><img src={dropper.src} width={dropper.width} height={dropper.height} alt="" loading="lazy" /></figure>
            <p>پیش از هر تزریق، پوست شما را معاینه می‌کنیم و درباره‌ی چیزی که می‌خواهید حرف می‌زنیم. درمان بعد از آن انتخاب می‌شود.</p>
          </section>

          <Treatments />

          <section className="offices" id="offices" aria-labelledby="oh">
            <div className="o-bg" id="obg">
              <div className="o-in-bg"><img src={liquid.src} width={liquid.width} height={liquid.height} alt="" loading="lazy" /></div>
            </div>
            <div className="o-in">
              <h2 id="oh">دو مطب، <span className="nw">پنج روز در هفته</span></h2>
              <ol className="week" id="week">
                {week.map((d) => {
                  const at = officeOn(d.day);
                  return (
                    <li key={d.day} data-day={d.day} className={at ?? "off"}>
                      <span className="full">{d.full}</span>
                      <span className="abbr" aria-hidden="true">{d.short}</span>
                      <b>{at ? offices[at].name : "تعطیل"}</b>
                    </li>
                  );
                })}
              </ol>
              <div className="places">
                {officeIds.map((id) => (
                  <article key={id}>
                    <h3><a href={`/offices/${id}`}>{offices[id].name}</a></h3>
                    <p>{offices[id].address}</p>
                    <a className="phone" href={`tel:${offices[id].tel}`}><bdi dir="ltr">{offices[id].phone}</bdi></a>
                    <div className="acts">
                      <a className="btn light" href={`/book?office=${id}`} data-book={id}>رزرو در {offices[id].name}</a>
                      <a className="link" href={offices[id].map} target="_blank" rel="noopener">مسیریابی</a>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          <section className="faq" aria-labelledby="fq">
            <h2 id="fq">پیش از اولین مراجعه</h2>
            <div>
              {questions.map((x) => (
                <details key={x.q}>
                  <summary>{x.q}</summary>
                  <p>{x.a}</p>
                </details>
              ))}
            </div>
          </section>

          <Footer />
        </div>
      </main>
      <HomeEffects />
    </>
  );
}
