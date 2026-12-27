/** Structured data for search engines and answer engines. It says only what the pages themselves say. */
import { doctor, officeIds, offices, type OfficeId } from "@/content/practice";
import { treatments, type Treatment } from "@/content/treatments";
import { ORIGIN } from "./origin";
import type { Hours } from "./schedule";

const personId = `${ORIGIN}/#maryam`;
const clinicId = (id: OfficeId) => `${ORIGIN}/offices/${id}#clinic`;

export const person = () => ({
  "@type": "Person",
  "@id": personId,
  name: doctor.name,
  alternateName: doctor.latin,
  jobTitle: doctor.specialty,
  alumniOf: { "@type": "CollegeOrUniversity", name: doctor.school },
  knowsAbout: treatments.map((t) => t.name),
  sameAs: [doctor.instagram],
  url: ORIGIN,
  workLocation: officeIds.map((id) => ({ "@id": clinicId(id) })),
});

const englishDay = { Sat: "Saturday", Sun: "Sunday", Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday" } as const;
export const clinic = (id: OfficeId, hours?: Hours) => {
  const o = offices[id], open = o.days.flatMap((d) => { const h = hours?.[id][d]; return h ? [{ "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${englishDay[d]}`, opens: h.opens, closes: h.closes }] : []; });
  return {
    "@type": "MedicalClinic",
    "@id": clinicId(id),
    name: `مطب ${doctor.name}، ${o.name}`,
    alternateName: `${doctor.latin} dermatology office, ${o.nameEn}`,
    url: `${ORIGIN}/offices/${id}`,
    medicalSpecialty: "https://schema.org/Dermatology",
    telephone: o.tel,
    address: { "@type": "PostalAddress", streetAddress: o.address, addressLocality: o.locality, addressRegion: o.region, addressCountry: "IR" },
    geo: { "@type": "GeoCoordinates", latitude: o.geo.lat, longitude: o.geo.lng },
    hasMap: o.map,
    employee: { "@id": personId },
    ...(open.length ? { openingHoursSpecification: open } : {}),
  };
};

export const website = () => ({ "@type": "WebSite", "@id": `${ORIGIN}/#site`, url: ORIGIN, name: doctor.name, alternateName: doctor.latin, inLanguage: "fa-IR", publisher: { "@id": personId } });

export const breadcrumbs = (items: readonly [name: string, path: string][]) => ({
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${ORIGIN}${path}` })),
});

export const faqPage = (items: readonly { q: string; a: string }[]) => ({
  "@type": "FAQPage",
  mainEntity: items.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })),
});

export const medicalPage = (t: Treatment) => ({
  "@type": "MedicalWebPage",
  url: `${ORIGIN}/treatments/${t.slug}`,
  name: t.name,
  alternateName: t.english,
  description: t.line,
  inLanguage: "fa-IR",
  about: { "@type": "MedicalProcedure", name: t.name, alternateName: t.english },
  author: { "@id": personId },
});

export const article = (p: { slug: string; title: string; published_at: Date; updated_at: Date }) => ({
  "@type": "Article", "@id": `${ORIGIN}/read/${p.slug}`, url: `${ORIGIN}/read/${p.slug}`, headline: p.title, inLanguage: "fa-IR",
  datePublished: p.published_at.toISOString(), dateModified: p.updated_at.toISOString(), author: { "@id": personId }, publisher: { "@id": personId },
});

export const graph = (...nodes: object[]) => ({ "@context": "https://schema.org", "@graph": nodes });
