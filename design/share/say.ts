/** What each share picture says, taken from the site's own content. Printed as JSON for make.py: `pnpm tsx design/share/say.ts`. */
import { topicIds, topics } from "@/content/community";
import { langs, type Lang } from "@/content/lang";
import { officeIds, officeOn } from "@/content/practice";
import { priceGroups } from "@/content/price-list";
import { doctorIn, groupName, officeHeading, officeIn, pricesIn, treatmentIn, weekIn } from "@/content/said";
import { groups, treatments } from "@/content/treatments";
import { words } from "@/content/words";
import { shareImage } from "@/lib/share";

/** The part that is a picture: one moment of the skin drawing, all of them small, two halves of one, a list, or her own sign. */
type Art =
  | { kind: "skin"; scene: string }
  | { kind: "all"; scenes: string[] }
  | { kind: "halves"; scene: string }
  | { kind: "list"; rows: { text: string; side?: string; on: boolean }[] }
  | { kind: "mark" }
  | { kind: "discs" };
export type Picture = { file: string; lang: Lang; title: string; line: string; foot: string[]; art: Art };

/** As the opening page and the price page say it. */
const twoOffices = { fa: "دو مطب، پنج روز در هفته.", en: "Two offices, five days a week." };
const examined = { fa: "روش درمان بعد از معاینه تعیین می‌شود و نتیجه در هر فرد فرق می‌کند.", en: "The method and the result differ from person to person and are determined after the examination." };
const cities = { fa: "کرج و تهران", en: "Karaj and Tehran" };
/** The list page has no sentence of its own that fits, so its picture names the three kinds. */
const and = (lang: Lang, x: string[]) => (lang === "fa" ? x.join("، ") : x.map((s, i) => (i ? s.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()) : s)).join(", "));

const pictures = langs.flatMap((lang): Picture[] => {
  const fa = lang === "fa", who = doctorIn(lang), w = words[lang], foot = [who.board, cities[lang]], file = (path: string) => shareImage(lang, path).url;
  const [head, rest] = who.title.split(": "), week = weekIn(lang);
  return [
    // Her specialty in full; the English page says it after a colon.
    fa ? { file: file("/"), lang, title: who.specialty, line: `${who.board}.`, foot: [who.training, cities.fa], art: { kind: "discs" } }
      : { file: file("/"), lang, title: head!, line: `${rest![0]!.toUpperCase()}${rest!.slice(1)}.`, foot: [who.training, cities.en], art: { kind: "discs" } },
    { file: file("/treatments"), lang, title: w.treatments, line: `${and(lang, groups.map((g) => groupName(lang, g.id)))}.`, foot, art: { kind: "all", scenes: treatments.map((t) => t.scene) } },
    ...treatments.map((x): Picture => { const t = treatmentIn(lang, x); return { file: file(`/treatments/${x.slug}`), lang, title: t.name, line: t.line, foot, art: { kind: "skin", scene: x.scene } }; }),
    { file: file("/prices"), lang, title: w.prices, line: examined[lang], foot, art: { kind: "list", rows: pricesIn(lang, priceGroups).map((g) => ({ text: g.name, on: true })) } },
    ...officeIds.map((id): Picture => { const o = officeIn(lang, id); return { file: file(`/offices/${id}`), lang, title: officeHeading[lang][id], line: `${o.address}.`, foot: [who.board, o.label], art: { kind: "list", rows: week.map((d) => ({ text: d.full, on: o.days.includes(d.day) })) } }; }),
    { file: file("/book"), lang, title: w.book, line: twoOffices[lang], foot, art: { kind: "list", rows: week.flatMap((d) => { const o = officeOn(d.day); return o ? [{ text: d.full, side: officeIn(lang, o).name, on: true }] : []; }) } },
    ...(fa ? [
      { file: file("/ask"), lang, title: "از دکتر بپرسید", line: "سؤال‌هایی که همه می‌پرسند، با جواب و امضای خود دکتر.", foot, art: { kind: "list", rows: topicIds.filter((t) => t !== "laser").map((t) => ({ text: topics[t].name, on: true })) } } satisfies Picture,
      { file: file("/gift"), lang, title: "یک هدیه برای پوست", line: "با چند خط از خودتان، در روزی که انتخاب می‌کنید.", foot, art: { kind: "mark" } } satisfies Picture,
      { file: file("/invite"), lang, title: "یک نشانی، از یک دوست", line: "متخصص پوست و مو در کرج و تهران.", foot, art: { kind: "mark" } } satisfies Picture,
      { file: file("/with"), lang, title: "با هم بیاییم", line: "دو نفر، یک روز، وقت‌های کنار هم.", foot, art: { kind: "discs" } } satisfies Picture,
      { file: file("/before-after"), lang, title: "قبل و بعد", line: "با رضایت کتبی بیمار و بدون ویرایش. نتیجه در هر فرد فرق می‌کند.", foot, art: { kind: "halves", scene: "filler" } } satisfies Picture,
      { file: file("/read"), lang, title: "خواندنی‌ها", line: `نوشته‌های ${who.name} درباره‌ی پوست، مو و زیبایی.`, foot, art: { kind: "mark" } } satisfies Picture,
    ] : []),
  ];
});
console.log(JSON.stringify(pictures, null, 1));
