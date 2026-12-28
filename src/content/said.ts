/** The facts of the practice in the language of the page. Pages ask here and never choose between two fields themselves. */
import { careEn, fillerWarningEn, groupsEn, priceGroupsEn, priceItemsEn, treatmentsEn } from "./en";
import type { Lang } from "./lang";
import { doctor, offices, week, type OfficeId } from "./practice";
import type { PriceGroup } from "./price-list";
import { care, fillerWarning, groups, inGroup, type CareId, type GroupId, type Treatment } from "./treatments";

/** `title` is what she is, in one line, for the place under her name. */
export const doctorIn = (lang: Lang) => (lang === "fa"
  ? { name: doctor.name, specialty: doctor.specialty, title: `${doctor.specialty}، ${doctor.board}`, board: doctor.board, training: doctor.training, school: doctor.school, hospital: doctor.hospital }
  : { name: doctor.latin, specialty: doctor.specialtyEn, title: `${doctor.boardEn}: skin, hair, aesthetics and laser`, board: doctor.boardEn, training: doctor.trainingEn, school: doctor.schoolEn, hospital: doctor.hospitalEn });
/** `unit` is the number on the door, once she has given it. */
export function officeIn(lang: Lang, id: OfficeId, unit?: string) {
  const o = offices[id], own = { id, days: o.days, map: o.map, tel: o.tel };
  return lang === "fa" ? { ...own, name: o.name, label: `مطب ${o.name}`, daysText: o.daysText, address: unit ? `${o.address}، واحد ${unit.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]!)}` : o.address, phone: o.phone } : { ...own, name: o.nameEn, label: `${o.nameEn} office`, daysText: o.daysEn, address: unit ? `Unit ${unit}, ${o.addressEn}` : o.addressEn, phone: o.phoneEn };
}
const dayEn = { Sat: "Saturday", Sun: "Sunday", Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday" } as const;
/** The Iranian week, Saturday first, in both languages. */
export const weekIn = (lang: Lang) => week.map((w) => (lang === "fa" ? w : { day: w.day, full: dayEn[w.day], short: w.day }));

/** The offices as one practice: whose words the pages are. */
export const practiceIn = (lang: Lang) => (lang === "fa" ? `مطب ${doctor.name}` : `The office of ${doctor.latin}`);
/** What someone in that city searches for, and the heading of the office's own page. */
export const officeHeading: Record<Lang, Record<OfficeId, string>> = {
  fa: { karaj: "متخصص پوست و مو در کرج", tehran: "متخصص پوست و مو در شهرک غرب تهران" },
  en: { karaj: "Dermatologist in Karaj", tehran: "Dermatologist in Shahrak-e Gharb, Tehran" },
};

/** `also` is the name the other language or the textbook uses, for search. `inline` is the name in the middle of a sentence. */
export const small = (s: string) => s.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
export function treatmentIn(lang: Lang, t: Treatment) {
  if (lang === "fa") return { slug: t.slug, scene: t.scene, name: t.name, inline: t.name, title: t.title ?? t.name, where: t.where, also: t.english, line: t.line, steps: t.steps };
  const en = treatmentsEn[t.slug]!;
  return { slug: t.slug, scene: t.scene, name: en.name, inline: en.brand ? en.name : small(en.name), title: en.title ?? en.name, where: en.where, also: t.english, line: en.line, steps: en.steps };
}
export const groupName = (lang: Lang, id: GroupId) => (lang === "fa" ? groups.find((g) => g.id === id)!.name : groupsEn[id]);
export const listOf = (lang: Lang) => groups.map((g) => ({ id: g.id, name: groupName(lang, g.id), items: inGroup(g.id).map((t) => treatmentIn(lang, t)) }));
export const careIn = (lang: Lang, id: CareId) => (lang === "fa" ? care : careEn)[id];
export const fillerWarningIn = (lang: Lang) => (lang === "fa" ? fillerWarning : fillerWarningEn);

/** Price rows under their English names. A row that has none is left out rather than shown in Persian, and a test names it. */
export const pricesIn = (lang: Lang, list: readonly PriceGroup[]): PriceGroup[] =>
  lang === "fa" ? [...list] : list.map((g) => ({ id: g.id, name: priceGroupsEn[g.id] ?? "", items: g.items.flatMap((i) => (priceItemsEn[i.id] ? [{ id: i.id, for: i.for, ...priceItemsEn[i.id]! }] : [])) })).filter((g) => g.name && g.items.length);
