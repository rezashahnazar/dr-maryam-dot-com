/**
 * Structured data for search engines and answer engines. It says only what the pages themselves say. The doctor, the
 * offices and the site keep one @id in both languages, so the English pages describe the same people and places.
 */
import { at, langs, otherLang, type Lang } from "@/content/lang";
import { doctor, officeIds, offices, type OfficeId } from "@/content/practice";
import { doctorIn, officeIn, treatmentIn, weekIn } from "@/content/said";
import { treatments, type Treatment } from "@/content/treatments";
import type { Facts } from "./facts";
import { ORIGIN } from "./origin";
import type { Hours } from "./schedule";

const personId = `${ORIGIN}/#maryam`;
const clinicId = (id: OfficeId) => `${ORIGIN}/offices/${id}#clinic`;
const code: Record<Lang, string> = { fa: "fa-IR", en: "en" };
const url = (lang: Lang, path: string) => (at(lang, path) === "/" ? ORIGIN : `${ORIGIN}${at(lang, path)}`);

export const person = (lang: Lang = "fa", facts?: Facts) => ({
  "@type": "Person",
  "@id": personId,
  name: doctorIn(lang).name,
  alternateName: doctorIn(otherLang(lang)).name,
  jobTitle: lang === "fa" ? doctor.specialty : "Dermatologist",
  hasCredential: { "@type": "EducationalOccupationalCredential", credentialCategory: lang === "fa" ? "بورد تخصصی" : "Board certification", name: lang === "fa" ? "بورد تخصصی پوست و مو" : "Board certification in dermatology", about: { "@id": "https://schema.org/Dermatology" } },
  alumniOf: [{ "@type": "CollegeOrUniversity", name: doctorIn(lang).school }, { "@type": "Hospital", name: doctorIn(lang).hospital }],
  ...(facts?.council && { identifier: { "@type": "PropertyValue", name: "Medical Council of the Islamic Republic of Iran", value: facts.council } }),
  ...(facts?.english && { knowsLanguage: ["fa", "en"] }),
  knowsAbout: treatments.map((t) => treatmentIn(lang, t).name),
  sameAs: [doctor.instagram],
  url: url(lang, "/"),
  workLocation: officeIds.map((id) => ({ "@id": clinicId(id) })),
});

export const clinic = (id: OfficeId, hours?: Hours, lang: Lang = "fa", facts?: Facts) => {
  const o = offices[id], said = officeIn(lang, id, facts?.unit[id]), fa = `مطب ${doctor.name}، ${o.name}`, en = `${doctor.latin} dermatology office, ${o.nameEn}`;
  const open = o.days.flatMap((d) => { const h = hours?.[id][d]; return h ? [{ "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${weekIn("en").find((w) => w.day === d)!.full}`, opens: h.opens, closes: h.closes }] : []; });
  return {
    "@type": "MedicalClinic",
    "@id": clinicId(id),
    name: lang === "fa" ? fa : en,
    alternateName: lang === "fa" ? en : fa,
    url: url(lang, `/offices/${id}`),
    medicalSpecialty: "https://schema.org/Dermatology",
    telephone: o.tel,
    address: { "@type": "PostalAddress", streetAddress: said.address, addressLocality: lang === "fa" ? o.locality : o.nameEn, addressRegion: lang === "fa" ? o.region : o.regionEn, addressCountry: "IR" },
    geo: { "@type": "GeoCoordinates", latitude: o.geo.lat, longitude: o.geo.lng },
    hasMap: o.map,
    employee: { "@id": personId },
    ...(open.length ? { openingHoursSpecification: open } : {}),
  };
};

export const website = (lang: Lang = "fa") => ({ "@type": "WebSite", "@id": `${ORIGIN}/#site`, url: ORIGIN, name: doctorIn(lang).name, alternateName: doctorIn(otherLang(lang)).name, inLanguage: langs.map((l) => code[l]), publisher: { "@id": personId } });

/** `path` is a Persian address, as everywhere. */
export const breadcrumbs = (items: readonly [name: string, path: string][], lang: Lang = "fa") => ({
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${ORIGIN}${at(lang, path)}` })),
});

export const faqPage = (items: readonly { q: string; a: string }[], lang: Lang = "fa") => ({
  "@type": "FAQPage",
  inLanguage: code[lang],
  mainEntity: items.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })),
});

export const medicalPage = (t: Treatment, lang: Lang = "fa") => {
  const said = treatmentIn(lang, t), also = lang === "fa" ? t.english : [...new Set([t.english, t.name])].filter((x) => x !== said.name);
  return {
    "@type": "MedicalWebPage",
    url: url(lang, `/treatments/${t.slug}`),
    name: said.name,
    alternateName: also,
    description: said.line,
    inLanguage: code[lang],
    about: { "@type": "MedicalProcedure", name: said.name, alternateName: also },
    author: { "@id": personId },
  };
};

export const article = (p: { slug: string; title: string; published_at: Date; updated_at: Date }) => ({
  "@type": "Article", "@id": `${ORIGIN}/read/${p.slug}`, url: `${ORIGIN}/read/${p.slug}`, headline: p.title, inLanguage: "fa-IR",
  datePublished: p.published_at.toISOString(), dateModified: p.updated_at.toISOString(), author: { "@id": personId }, publisher: { "@id": personId },
});

export const graph = (...nodes: object[]) => ({ "@context": "https://schema.org", "@graph": nodes });
