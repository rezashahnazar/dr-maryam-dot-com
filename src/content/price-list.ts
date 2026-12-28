/**
 * What is on the price list, in Dr. Maryam's own words. The figures are not in this repository:
 * the build reads them from PRICE_LIST (see src/lib/prices.ts).
 * `for` names the treatment pages that show a row.
 */

export type PriceItem = { id: string; name: string; note?: string; for?: readonly string[] };
export type PriceGroup = { id: string; name: string; items: readonly PriceItem[] };

export const priceGroups: readonly PriceGroup[] = [
  { id: "injections", name: "تزریقات", items: [
    { id: "botox-face", name: "بوتاکس صورت یا نفرتی‌تی", for: ["botox"] },
    { id: "botox-area", name: "بوتاکس یک ناحیه", for: ["botox"] },
    { id: "botox-underarm", name: "بوتاکس زیر بغل", for: ["botox"] },
    { id: "mesobotox", name: "مزوبوتاکس کل صورت", for: ["botox"] },
    { id: "filler-innofill", name: "فیلر اینووسنس و فیوریج", for: ["filler"] },
    { id: "filler-alcaresa", name: "فیلر آلکاریسا", note: "در تهران موجود نیست", for: ["filler"] },
    { id: "filler-pluryal", name: "فیلر پلوریال", for: ["filler"] },
    { id: "filler-juvax", name: "فیلر ژوابکس", for: ["filler"] },
    { id: "filler-sypha", name: "فیلر sypha", for: ["filler"] },
    { id: "intella", name: "اینتلا", note: "هر سی‌سی" },
    { id: "filler-body", name: "فیلر بادی", note: "هر بسته‌ی ۵ سی‌سی", for: ["filler"] },
    { id: "hyalase", name: "هیالاز انگلیسی", note: "هر ویال", for: ["filler"] },
    { id: "hyalase-half", name: "هیالاز انگلیسی، ویال نصفه", note: "فقط اگر ویال نصفه موجود باشد", for: ["filler"] },
  ] },
  { id: "gels", name: "ژل و کلاژن‌ساز", items: [
    { id: "mesogel-luxiva", name: "مزوژل لوکسیوا", note: "هر سی‌سی", for: ["skin-booster"] },
    { id: "mesogel-perlux", name: "مزوژل پرلوکس", note: "کل بسته‌ی ۳ سی‌سی، طی دو جلسه تزریق می‌شود", for: ["skin-booster"] },
    { id: "perlux-lip", name: "مزوژل پرلوکس لیپ جهت جوان‌سازی لب", for: ["skin-booster"] },
    { id: "perlux-nova", name: "پرلوکس نووا (استراکچورا ایرانی)", for: ["skin-booster"] },
    { id: "profhilo", name: "پروفایلو کلاسیک", for: ["skin-booster"] },
    { id: "plla-inshape", name: "PLLA inshape", for: ["collagen-stimulator"] },
    { id: "plla-lanluma", name: "PLLA lanluma", for: ["collagen-stimulator"] },
  ] },
  { id: "meso", name: "مزوتراپی و PRP", items: [
    { id: "prp-scalp", name: "پی‌آر‌پی یا پی‌آر‌اف سر", for: ["prp", "hair-loss"] },
    { id: "prp-face", name: "پی‌آر‌پی یا پی‌آر‌اف صورت", for: ["prp"] },
    { id: "meso-prp", name: "مزوتراپی با PRF یا PRP", for: ["prp", "mesotherapy"] },
    { id: "needling-prp", name: "مزونیدلینگ با PRP", for: ["prp"] },
    { id: "alpagina", name: "آلپاژینا" },
    { id: "hair-filler", name: "هیرفیلر", for: ["hair-filler", "hair-loss"] },
    { id: "meso-df", name: "مزو D یا F", note: "هر سی‌سی", for: ["mesotherapy"] },
    { id: "meso-pdrn", name: "مزوی PDRN", note: "هر سی‌سی", for: ["mesotherapy"] },
    { id: "meso-ha", name: "مزوی پلوریال رفرش یا هیالورونیک اسید", note: "هر سی‌سی", for: ["mesotherapy"] },
    { id: "meso-lightening", name: "مزوتراپی ترکیبی ضدلک", for: ["mesotherapy", "melasma"] },
    { id: "embella", name: "امبلا", note: "هر ویال" },
  ] },
  { id: "laser", name: "لیزر", items: [
    { id: "co2-face", name: "لیزر CO2 فول فیس", for: ["co2-laser"] },
    { id: "subcision-co2-face", name: "سابسیژن و لیزر CO2 فول فیس", for: ["subcision"] },
  ] },
  { id: "surgery", name: "جراحی‌های کوچک", items: [
    { id: "biopsy", name: "بیوپسی بدون بخیه", for: ["skin-biopsy"] },
    { id: "biopsy-stitched", name: "بیوپسی با بخیه", for: ["skin-biopsy"] },
    { id: "mole-small", name: "جراحی خال کوچک", for: ["mole-removal"] },
    { id: "mole-medium", name: "جراحی خال متوسط", for: ["mole-removal"] },
    { id: "mole-large", name: "جراحی خال بزرگ", for: ["mole-removal"] },
    { id: "mole-laser-small", name: "لیزر خال کوچک", for: ["mole-removal"] },
    { id: "mole-laser-large", name: "لیزر خال بزرگ", for: ["mole-removal"] },
    { id: "tags-5", name: "برداشت اسکین تگ ۵تایی", for: ["skin-tag"] },
    { id: "tags-10", name: "برداشت اسکین تگ ۱۰تایی", for: ["skin-tag"] },
  ] },
];
