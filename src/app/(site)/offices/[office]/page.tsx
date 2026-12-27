import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { doctor, isOfficeId, officeIds, offices, type OfficeId } from "@/content/practice";
import { groups, inGroup } from "@/content/treatments";
import { pageMeta } from "@/lib/meta";
import { hoursText } from "@/lib/schedule";
import { breadcrumbs, clinic, graph, person } from "@/lib/schema";
import { publicHours } from "@/lib/site";

type Props = { params: Promise<{ office: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => officeIds.map((office) => ({ office }));

const heading: Record<OfficeId, string> = { karaj: "متخصص پوست و مو در کرج", tehran: "متخصص پوست و مو در شهرک غرب تهران" };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { office } = await params;
  if (!isOfficeId(office)) return {};
  const o = offices[office];
  const description = `مطب ${doctor.name} در ${o.name}: ${o.address}. ${o.daysText}. تلفن نوبت ${o.phone}.`;
  return pageMeta({ title: heading[office], description, path: `/offices/${office}` });
}

export default async function OfficePage({ params }: Props) {
  const { office } = await params;
  if (!isOfficeId(office)) notFound();
  const o = offices[office];
  const hours = await publicHours(), open = hoursText(office, hours);
  const other = offices[office === "karaj" ? "tehran" : "karaj"];

  return (
    <>
      <JsonLd data={graph(clinic(office, hours), person(), breadcrumbs([[doctor.name, "/"], [`مطب ${o.name}`, `/offices/${office}`]]))} />
      <Header />
      <main className="page">
        <h1>{heading[office]}</h1>
        <p className="lead">مطب {doctor.name}، {doctor.specialty}، دانش‌آموخته‌ی {doctor.school}.</p>
        <dl className="facts">
          <div><dt>نشانی</dt><dd><address>{o.address}</address></dd></div>
          <div><dt>روزهای کاری</dt><dd>{o.daysText}{open && <span className="hours">{open}</span>}</dd></div>
          <div><dt>تلفن نوبت</dt><dd><a className="phone" href={`tel:${o.tel}`}><bdi dir="ltr">{o.phone}</bdi></a></dd></div>
        </dl>
        <div className="acts">
          <a className="btn" href={`/book?office=${office}`} data-book={office}>رزرو در {o.name}</a>
          <a className="link" href={o.map} target="_blank" rel="noopener">مسیریابی</a>
        </div>
        {groups.map((g) => (
          <section key={g.id} className="index" aria-labelledby={`g-${g.id}`}>
            <h2 id={`g-${g.id}`}>{g.name}</h2>
            <ul>
              {inGroup(g.id).map((t) => (
                <li key={t.slug}><a href={`/treatments/${t.slug}`}><h3>{t.name}</h3><p>{t.line}</p></a></li>
              ))}
            </ul>
          </section>
        ))}
        <p className="other">روزهای {other.daysText} در <a href={`/offices/${other.id}`}>مطب {other.name}</a> هستیم.</p>
      </main>
      <Footer />
    </>
  );
}
