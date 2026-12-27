import type { Metadata } from "next";
import { preload } from "react-dom";
import heroTall from "@/assets/img/hero-tall.webp";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { HomeEffects } from "@/components/HomeEffects";
import { JsonLd } from "@/components/JsonLd";
import { Treatments } from "@/components/Treatments";
import { faq } from "@/content/faq";
import { doctor, officeIds, offices } from "@/content/practice";
import { pageMeta } from "@/lib/meta";
import { faDate, readPrices } from "@/lib/prices";
import { clinic, faqPage, graph, person, website } from "@/lib/schema";
import { bookingOpen } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: `${doctor.name} | ${doctor.specialty} در کرج و تهران`,
  description: `مطب ${doctor.name}، ${doctor.specialty}، در کرج و شهرک غرب تهران. تزریقات، لیزر و جراحی‌های کوچک، درمان پوست و مو. ${bookingOpen() ? "رزرو نوبت آنلاین و تلفنی." : "رزرو نوبت تلفنی."}`,
  path: "/",
});

export default function Home() {
  preload(heroTall.src, { as: "image", fetchPriority: "high" });
  const questions = faq(bookingOpen());
  const prices = readPrices();

  return (
    <>
      <JsonLd data={graph(website(), person(), ...officeIds.map(clinic), faqPage(questions))} />
      <a className="skip" href="#treatments">رفتن به محتوا</a>
      <Header home />
      <main id="top">
        <section className="hero wrap" aria-labelledby="name">
          <div>
            <h1 id="name">{doctor.name}</h1>
            <p className="lead">{doctor.specialty}.<br />دانش‌آموخته‌ی {doctor.school}.</p>
            <div className="acts">
              <a className="btn" href="/book" data-book="">رزرو نوبت</a>
              <a className="link" href="#treatments">درمان‌ها</a>
            </div>
            <ul className="hero-offices">
              {officeIds.map((id) => (
                <li key={id}>
                  <span>مطب {offices[id].name}</span>
                  <b>{offices[id].daysText}</b>
                  <a href={`tel:${offices[id].tel}`}><bdi dir="ltr">{offices[id].phone}</bdi></a>
                </li>
              ))}
            </ul>
          </div>
          <div className="hero-media">
            <img src={heroTall.src} width={heroTall.width} height={heroTall.height} alt="" fetchPriority="high" />
          </div>
        </section>

        <section className="approach wrap" aria-labelledby="ah">
          <h2 id="ah">اول معاینه، بعد تصمیم.</h2>
          <p>پیش از هر تزریق، پوست شما را معاینه می‌کنیم و درباره‌ی چیزی که می‌خواهید حرف می‌زنیم. درمان بعد از آن انتخاب می‌شود.</p>
        </section>

        <Treatments />

        {prices && (
          <section className="approach wrap" aria-labelledby="ph">
            <h2 id="ph">قیمت‌ها</h2>
            <div>
              <p>قیمت خدمات در کرج و تهران، به تاریخ <time dateTime={prices.asOf}>{faDate(prices.asOf)}</time>.</p>
              <a className="btn" href="/prices">دیدن قیمت‌ها</a>
            </div>
          </section>
        )}

        <section className="offices" id="offices" aria-labelledby="oh">
          <div className="wrap">
            <h2 id="oh">دو مطب، <span className="nw">پنج روز در هفته</span></h2>
            <div className="places">
              {officeIds.map((id) => (
                <article key={id}>
                  <h3><a href={`/offices/${id}`}>مطب {offices[id].name}</a></h3>
                  <p className="when">{offices[id].daysText}</p>
                  <p className="where">{offices[id].address}</p>
                  <a className="phone" href={`tel:${offices[id].tel}`}><bdi dir="ltr">{offices[id].phone}</bdi></a>
                  <div className="acts">
                    <a className="btn" href={`/book?office=${id}`} data-book={id}>رزرو در {offices[id].name}</a>
                    <a className="link" href={offices[id].map} target="_blank" rel="noopener">مسیریابی</a>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="faq wrap" aria-labelledby="fq">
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
      </main>
      <Footer />
      <HomeEffects />
    </>
  );
}
