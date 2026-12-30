/**
 * The picture that stands for a page when its address is sent to someone: /og.jpg and /og-en.jpg for the opening page,
 * public/og/<language>/<name>.jpg for the rest. They are made ahead by design/share/make.py from the words on the site,
 * so after a change to those words the pictures have to be made again.
 */
import type { Lang } from "@/content/lang";
import { isOfficeId } from "@/content/practice";
import { doctorIn, officeIn, small, treatmentIn } from "@/content/said";
import { bySlug } from "@/content/treatments";
import { words } from "@/content/words";

export const SHARE = { width: 1200, height: 630 } as const;
const areas = { fa: "در کرج و تهران", en: "in Karaj and Tehran" };

/** Which picture a page has, by its Persian address. Pages without one of their own, such as the privacy page, show the opening page's. */
export function shareName(path: string): string | null {
  const [, first, second] = path.split("/");
  if (first === "treatments") return second ? (bySlug(second) ? second : null) : "treatments";
  if (first === "offices") return isOfficeId(second) ? second : null;
  return first && ["prices", "book", "read", "before-after", "ask", "gift", "with", "invite"].includes(first) ? first : null;
}

/** What is in the picture, for someone who cannot see it. */
function shareAlt(lang: Lang, name: string | null): string {
  const who = doctorIn(lang), fa = lang === "fa", w = words[lang], t = name ? bySlug(name) : undefined;
  if (t) return fa ? `${w.atlas.label(treatmentIn(lang, t).inline)}، کنار نام ${who.name}` : `${w.atlas.label(treatmentIn(lang, t).inline)}, beside the name of ${who.name}`;
  if (isOfficeId(name)) { const o = officeIn(lang, name); return fa ? `روزهای هفته‌ی ${o.label} و نشانی آن: ${o.address}` : `The week of the ${o.label} and its address: ${o.address}`; }
  if (name === "treatments") return fa ? `پانزده برش شماتیک پوست، یکی برای هر درمان، کنار نام ${who.name}` : `Fifteen schematic cross-sections of skin, one for each treatment, beside the name of ${who.name}`;
  if (name === "prices") return fa ? `دسته‌های فهرست قیمت ${who.name}` : `The groups in the price list of ${who.name}`;
  if (name === "book") return fa ? `روزهای مطب کرج و تهران ${who.name}` : `The days of the Karaj and Tehran offices of ${who.name}`;
  if (name === "before-after") return `${w.atlas.label("فیلر")}، نیمی پیش از درمان و نیمی پس از آن، کنار نام ${who.name}`;
  if (name === "read") return `نشان و نام ${who.name}`;
  if (name === "ask") return `موضوع‌هایی که از ${who.name} می‌پرسند، کنار نام او`;
  if (name === "gift") return `یک هدیه، کنار نشان و نام ${who.name}`;
  if (name === "invite" || name === "with") return `یک دعوت، کنار نشان و نام ${who.name}`;
  return fa ? `${who.name}، ${who.specialty} ${areas.fa}` : `${who.name}, ${small(who.specialty)} ${areas.en}`;
}

/** Pictures of pages that exist in Persian only. */
const PERSIAN = ["read", "before-after", "ask", "gift", "with", "invite"];
export function shareImage(lang: Lang, path: string) {
  const found = shareName(path), name = lang === "en" && found && PERSIAN.includes(found) ? null : found;
  return { url: name ? `/og/${lang}/${name}.jpg` : lang === "fa" ? "/og.jpg" : "/og-en.jpg", ...SHARE, alt: shareAlt(lang, name) };
}
