/**
 * Structured data for search engines and answer engines. It says only what the pages themselves say. The doctor, the
 * offices and the site keep one @id in both languages, so the English pages describe the same people and places.
 */
import { at, langs, otherLang, type Lang } from "@/content/lang";
import { doctor, officeIds, offices, type OfficeId } from "@/content/practice";
import type { PriceGroup, PriceItem } from "@/content/price-list";
import { careIn, doctorIn, fillerWarningIn, officeIn, practiceIn, treatmentIn, weekIn } from "@/content/said";
import { textRead, treatments, type Treatment } from "@/content/treatments";
import type { Facts } from "./facts";
import { ORIGIN } from "./origin";
import type { Prices } from "./prices";
import type { Hours } from "./schedule";
import { shareImage } from "./share";

const personId = `${ORIGIN}/#maryam`, practiceId = `${ORIGIN}/#practice`, siteId = `${ORIGIN}/#site`;
const clinicId = (id: OfficeId) => `${ORIGIN}/offices/${id}#clinic`;
const code: Record<Lang, string> = { fa: "fa-IR", en: "en" };
const url = (lang: Lang, path: string) => (at(lang, path) === "/" ? ORIGIN : `${ORIGIN}${at(lang, path)}`);
const DERMATOLOGY = "https://schema.org/Dermatology";
const picture = (lang: Lang, path: string) => { const i = shareImage(lang, path); return { "@type": "ImageObject", url: `${ORIGIN}${i.url}`, width: i.width, height: i.height, caption: i.alt }; };
const logo = { "@type": "ImageObject", url: `${ORIGIN}/icon-512.png`, width: 512, height: 512 };

export const person = (lang: Lang = "fa", facts?: Facts) => ({
  "@type": "Person",
  "@id": personId,
  name: doctorIn(lang).name,
  alternateName: doctorIn(otherLang(lang)).name,
  jobTitle: lang === "fa" ? doctor.specialty : "Dermatologist",
  description: `${doctorIn(lang).title}${lang === "fa" ? "، " : ". "}${doctorIn(lang).training}`,
  hasCredential: { "@type": "EducationalOccupationalCredential", credentialCategory: lang === "fa" ? "بورد تخصصی" : "Board certification", name: lang === "fa" ? "بورد تخصصی پوست و مو" : "Board certification in dermatology", about: { "@id": DERMATOLOGY } },
  alumniOf: [{ "@type": "CollegeOrUniversity", name: doctorIn(lang).school }, { "@type": "Hospital", name: doctorIn(lang).hospital }],
  ...(facts?.council && { identifier: { "@type": "PropertyValue", name: "Medical Council of the Islamic Republic of Iran", value: facts.council } }),
  ...(facts?.english && { knowsLanguage: ["fa", "en"] }),
  knowsAbout: treatments.map((t) => treatmentIn(lang, t).name),
  sameAs: [doctor.instagram],
  url: url(lang, "/"),
  worksFor: { "@id": practiceId },
  workLocation: officeIds.map((id) => ({ "@id": clinicId(id) })),
});

/** The two offices as one: it publishes the site, and its words are the pages'. */
export const practice = (lang: Lang = "fa") => ({
  "@type": "MedicalOrganization", "@id": practiceId, name: practiceIn(lang), alternateName: practiceIn(otherLang(lang)), url: url(lang, "/"), logo, medicalSpecialty: DERMATOLOGY,
  member: { "@id": personId }, sameAs: [doctor.instagram], department: officeIds.map((id) => ({ "@id": clinicId(id) })),
});

/** Which treatment a page is about, by one address in both languages. */
const treatmentId = (slug: string) => `${ORIGIN}/treatments/${slug}#treatment`, conditionId = (slug: string) => `${ORIGIN}/treatments/${slug}#condition`;
/** Acne, dark spots and hair loss are conditions. What is done for them is their treatment, and is called that. */
const doneName = (lang: Lang, t: Treatment) => { const said = treatmentIn(lang, t); return t.condition ? said.title : said.name; };
/** `booking`: a visit can be asked for on the site. `all`: the page lists what is offered. `list`: the page shows the whole price list. */
type Shown = { booking?: boolean; all?: boolean; list?: { groups: readonly PriceGroup[]; prices: Prices } };
export const clinic = (id: OfficeId, hours?: Hours, lang: Lang = "fa", facts?: Facts, { booking, all, list }: Shown = {}) => {
  const o = offices[id], said = officeIn(lang, id, facts?.unit[id]), fa = `مطب ${doctor.name}، ${o.name}`, en = `${doctor.latin} dermatology office, ${o.nameEn}`;
  const open = o.days.flatMap((d) => { const h = hours?.[id][d]; return h ? [{ "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${weekIn("en").find((w) => w.day === d)!.full}`, opens: h.opens, closes: h.closes }] : []; });
  return {
    "@type": "MedicalClinic",
    "@id": clinicId(id),
    name: lang === "fa" ? fa : en,
    alternateName: lang === "fa" ? en : fa,
    url: url(lang, `/offices/${id}`),
    image: picture(lang, `/offices/${id}`),
    logo,
    medicalSpecialty: DERMATOLOGY,
    telephone: o.tel,
    address: { "@type": "PostalAddress", streetAddress: said.address, addressLocality: lang === "fa" ? o.locality : o.nameEn, addressRegion: lang === "fa" ? o.region : o.regionEn, addressCountry: "IR" },
    geo: { "@type": "GeoCoordinates", latitude: o.geo.lat, longitude: o.geo.lng },
    hasMap: o.map,
    sameAs: [doctor.instagram],
    parentOrganization: { "@id": practiceId },
    employee: { "@id": personId },
    ...(facts?.english && { knowsLanguage: ["fa", "en"] }),
    ...(open.length ? { openingHoursSpecification: open } : {}),
    ...(booking && { potentialAction: { "@type": "ReserveAction", target: { "@type": "EntryPoint", urlTemplate: url(lang, `/book?office=${id}`) }, result: { "@type": "Reservation", name: lang === "fa" ? "رزرو نوبت" : "Request for a visit" } } }),
    ...(all && { availableService: treatments.map((t) => ({ "@type": t.condition ? "MedicalTherapy" : "MedicalProcedure", "@id": treatmentId(t.slug), name: doneName(lang, t), url: url(lang, `/treatments/${t.slug}`) })) }),
    ...(list && { hasOfferCatalog: { "@type": "OfferCatalog", name: `${lang === "fa" ? "قیمت‌ها، " : "Prices, "}${said.name}`, itemListElement: list.groups.map((g) => ({ "@type": "OfferCatalog", name: g.name, itemListElement: g.items.flatMap((i) => offer(i, id, list.prices)) })).filter((g) => g.itemListElement.length) } }),
  };
};

export const website = (lang: Lang = "fa") => ({ "@type": "WebSite", "@id": siteId, url: ORIGIN, name: doctorIn(lang).name, alternateName: doctorIn(otherLang(lang)).name, inLanguage: langs.map((l) => code[l]), publisher: { "@id": practiceId } });

/** Who and where, on every page alike: the site, the practice, the doctor and both offices. Whatever else a page says can point at them. */
export const base = (lang: Lang = "fa", facts?: Facts, hours?: Hours, shown?: Shown) => [website(lang), practice(lang), person(lang, facts), ...officeIds.map((id) => clinic(id, hours, lang, facts, shown))];

/** The way to a page, as it stands above its heading. The last one is the page itself. `path` is a Persian address, as everywhere. */
export type Trail = readonly (readonly [name: string, path: string])[];
export const breadcrumbs = (items: Trail, lang: Lang = "fa") => ({
  "@type": "BreadcrumbList",
  "@id": `${ORIGIN}${at(lang, items.at(-1)![1])}#path`,
  itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${ORIGIN}${at(lang, path)}` })),
});

/** What every page says about itself. `about` is the @id of what it describes. */
type About = { lang?: Lang; path: string; name: string; description: string; changed: string; type?: string; about?: string; crumbs?: boolean };
export const webPage = ({ lang = "fa", path, name, description, changed, type = "WebPage", about, crumbs = true }: About) => ({
  "@type": type, "@id": `${url(lang, path)}#page`, url: url(lang, path), name, description, inLanguage: code[lang], isPartOf: { "@id": siteId }, publisher: { "@id": practiceId },
  primaryImageOfPage: picture(lang, path), dateModified: changed, ...(crumbs && { breadcrumb: { "@id": `${ORIGIN}${at(lang, path)}#path` } }), ...(about && { about: { "@id": about }, mainEntity: { "@id": about } }),
});

/** The pages of a list, in its own order. */
export const pageList = (lang: Lang, items: Trail) => ({ "@type": "ItemList", numberOfItems: items.length, itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, url: url(lang, path) })) });

export const faqPage = (items: readonly { q: string; a: string }[], lang: Lang = "fa") => ({
  "@type": "FAQPage",
  url: url(lang, "/"),
  inLanguage: code[lang],
  isPartOf: { "@id": siteId },
  about: { "@id": practiceId },
  primaryImageOfPage: picture(lang, "/"),
  mainEntity: items.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })),
});

/** A treatment: what it is for, where, how it is done, what the doctor has to know before, and what cannot wait after. All of it is on the page. */
export function treatment(t: Treatment, lang: Lang = "fa") {
  const said = treatmentIn(lang, t), care = careIn(lang, t.care), fa = lang === "fa", also = fa ? t.english : [...new Set([t.english, t.name])].filter((x) => x !== said.name);
  const what = {
    "@type": t.condition ? "MedicalTherapy" : "MedicalProcedure", "@id": treatmentId(t.slug), name: doneName(lang, t), ...(!t.condition && { alternateName: also }), description: said.line, url: url(lang, `/treatments/${t.slug}`), relevantSpecialty: DERMATOLOGY,
    ...(said.where && { bodyLocation: said.where }),
    howPerformed: said.steps.join(fa ? "؛ " : "; "),
    preparation: `${fa ? "پیش از جلسه به پزشک بگویید" : "Tell the doctor before the session"}: ${care.before.join(fa ? "، " : "; ")}`,
    followup: [...(t.scene === "filler" ? [fillerWarningIn(lang)] : []), care.urgent].join(" "),
  };
  return t.condition ? [{ "@type": "MedicalCondition", "@id": conditionId(t.slug), name: said.name, alternateName: also, relevantSpecialty: DERMATOLOGY, possibleTreatment: { "@id": treatmentId(t.slug) } }, what] : [what];
}
/** The page of a treatment. It names a medical reviewer only once she has read the words (`textRead`). */
export const medicalPage = (t: Treatment, lang: Lang, changed: string) => ({
  ...webPage({ lang, path: `/treatments/${t.slug}`, name: treatmentIn(lang, t).name, description: treatmentIn(lang, t).line, changed, type: "MedicalWebPage", about: t.condition ? conditionId(t.slug) : treatmentId(t.slug) }),
  specialty: DERMATOLOGY,
  audience: { "@type": "MedicalAudience", audienceType: "Patient" },
  author: { "@id": practiceId },
  ...(textRead && { reviewedBy: { "@id": personId }, lastReviewed: textRead }),
  speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", ".lead"] },
});

/** Prices are kept in thousands of tomans, and schema.org knows only the rial, which is a tenth of a toman. */
export const rials = (thousands: number) => thousands * 10_000;
const offer = (i: PriceItem, office: OfficeId, prices: Prices) => {
  const n = prices.figures[i.id]?.[officeIds.indexOf(office)];
  return n ? [{ "@type": "Offer", name: i.name, ...(i.note && { description: i.note }), price: rials(n), priceCurrency: "IRR", validFrom: prices.asOf }] : [];
};
/** What one treatment costs at each office. */
export const service = (t: Treatment, lang: Lang, rows: readonly PriceItem[], prices: Prices) => ({
  "@type": "Service", "@id": `${ORIGIN}/treatments/${t.slug}#service`, name: treatmentIn(lang, t).name, provider: { "@id": practiceId }, areaServed: officeIds.map((id) => ({ "@type": "City", name: officeIn(lang, id).name })),
  offers: officeIds.flatMap((id) => rows.flatMap((i) => offer(i, id, prices).map((o) => ({ ...o, availableAtOrFrom: { "@id": clinicId(id) } })))),
});
export const article = (p: { slug: string; title: string; published_at: Date; updated_at: Date }, about?: Treatment) => ({
  "@type": "Article", "@id": `${ORIGIN}/read/${p.slug}`, url: `${ORIGIN}/read/${p.slug}`, mainEntityOfPage: `${ORIGIN}/read/${p.slug}`, headline: p.title, inLanguage: "fa-IR", image: picture("fa", "/read"), isPartOf: { "@id": siteId },
  datePublished: p.published_at.toISOString(), dateModified: p.updated_at.toISOString(), author: { "@id": personId }, publisher: { "@id": practiceId }, ...(about && { about: { "@type": about.condition ? "MedicalTherapy" : "MedicalProcedure", "@id": treatmentId(about.slug), name: doneName("fa", about), url: url("fa", `/treatments/${about.slug}`) } }),
});

/**
 * One question and her answer. Not a QAPage: that is for pages where visitors answer one another, and here only she does.
 * It is a medical page with one question on it, answered, signed and dated by her. Nothing says who asked.
 */
export const answerPage = (a: { slug: string; title: string; answer: string; published_at: Date; updated_at: Date }, description: string, about?: Treatment) => ({
  ...webPage({ path: `/ask/${a.slug}`, name: a.title, description, changed: a.updated_at.toISOString() }), "@type": ["MedicalWebPage", "FAQPage"], specialty: DERMATOLOGY, audience: { "@type": "MedicalAudience", audienceType: "Patient" },
  author: { "@id": personId }, reviewedBy: { "@id": personId }, lastReviewed: a.updated_at.toISOString().slice(0, 10), datePublished: a.published_at.toISOString(),
  ...(about && { about: { "@type": about.condition ? "MedicalTherapy" : "MedicalProcedure", "@id": treatmentId(about.slug), name: doneName("fa", about), url: url("fa", `/treatments/${about.slug}`) } }),
  mainEntity: [{ "@type": "Question", "@id": `${ORIGIN}/ask/${a.slug}#question`, name: a.title, answerCount: 1, acceptedAnswer: { "@type": "Answer", text: a.answer, url: `${ORIGIN}/ask/${a.slug}`, inLanguage: "fa-IR", datePublished: a.published_at.toISOString(), dateModified: a.updated_at.toISOString(), author: { "@id": personId } } }],
  speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", ".reply-of"] },
});

export const graph = (...nodes: object[]) => ({ "@context": "https://schema.org", "@graph": nodes });
