/**
 * The words people really use for what this practice does, in Persian, English and Persian typed with Latin letters.
 * A complaint is tied only to treatments whose own page already says they are for it. Dr. Maryam should read the list.
 * Everything here is matched against `flat` text: small letters, one spelling, plain spaces.
 */
const words = {
  botox: "بوتاک|باتاک|بوتاکز|بوتکس|دیسپورت|نفرتی ?تی|مزوبوتاکس|botox|botulinum|butax|botaks|dysport",
  filler: "فیلر|فیلیر|(?:^| )ژل(?! ?(?:کلاژن|شست|ضد|موضعی))|هیالورون|هیالاز|filler|filer|juvax|zhel|gel lab",
  "skin-booster": "بوستر|مزوژل|پروفایلو|پرلوکس|آبرسان|ابرسان|booster|profhilo|mesogel",
  "collagen-stimulator": "کلاژن ?ساز|تحریک کلاژن|(?:^| )کلاژن|پی ?ال ?ال ?ای|لانلوما|اینشیپ|plla|lanluma|collagen",
  mesotherapy: "مزوتراپی|(?:^| )مزو(?= |$|ی )|مزونیدلینگ|pdrn|mesotherapy|(?:^| )meso(?= |$)",
  prp: "پی ?ار ?پی|پی ?ار ?اف|پلاسما|پلاکت|(?:^| )pr[pf](?= |$)|platelet",
  "co2-laser": "لیزر(?! ?(?:مو|موهای|خال))|سی ?او ?(?:تو|دو)|فرکشنال|laser(?! hair)|co2|fractional",
  subcision: "ساب ?سیژن|سابسیشن|subcision",
  "mole-removal": "(?:^| )خال(?:م|ی|ها|های|و)?(?= |$)|(?:^| )moles?(?= |$)",
  "skin-tag": "زائده|زایده|اسکین ?تگ|منگوله|skin ?tags?",
  "skin-biopsy": "بیوپسی|نمونه ?برداری|biopsy",
  acne: "اکنه|(?:^| )جوش(?:م|ای|ها|های|هام|هایم|هامو)?(?= |$)|سر ?سیاه|acne|pimple|breakout|(?:^| )jush",
  melasma: "(?:^| )لک(?:ه|م|ی|ها|های|هام|و|ام)?(?= |$)|ملاسما|تیرگی|کک ?و? ?مک|melasma|dark spots?|pigment|(?:^| )lak(?= |$)",
  "hair-loss": "ریزش|مو(?:م|هام|ها|های|هایم)? ?(?:(?:خیلی|داره|زیاد|بد ?جور|سرم) )*(?:می ?)?(?:ریزه|میریزه|میریزد|ریزد|ریخت|ریزش)|کم ?پشت|طاسی|کچل|hair (?:loss|fall)|losing (?:my )?hair|rizesh",
  "hair-filler": "هیر ?فیلر|hair filler",
} as const;
export type Slug = keyof typeof words;

/** What someone says is wrong, and the treatments here that say they are for it, the plainest first. */
const complaints: readonly [string, readonly Slug[]][] = [
  ["(?:جای|اثر|گودی|اسکار|سوراخ|فرورفتگی).{0,12}(?:جوش|اکنه)|اسکار|acne scars?|scars?(?= |$)", ["subcision", "co2-laser"]],
  ["چروک|(?:^| )چین(?= |$|و|ه)|خط(?:وط)? ?(?:اخم|پیشانی|پیشونی)|پیشون|پنجه ?کلاغ|اخم|wrinkle|forehead lines?|frown|crow.?s feet", ["botox"]],
  ["تعریق|عرق ?(?:زیر|می|کردن|زیاد)|sweat", ["botox"]],
  ["(?:^| )لب(?:م|ام|ها|های|هام|و)?(?= |$)|خط ?خنده|گونه|چانه|چونه|زاویه|(?:^| )lips?(?= |$)|cheeks?|chin|jaw", ["filler"]],
  ["افتاد|شل(?:ی|ه| شد)|(?:^| )لیفت|سفت|sagging|loose skin|firm", ["collagen-stimulator"]],
  ["خشک(?:ی|ه)|شاداب|کدر|جوان ?سازی|جوون|کیفیت پوست|dry skin|hydrat|glow|dull|rejuven", ["skin-booster", "mesotherapy"]],
  ["منافذ|پوست(?:م)? ?ناهموار|resurfac|pores", ["co2-laser"]],
];
const named = (Object.entries(words) as [Slug, string][]).map(([slug, w]) => [slug, new RegExp(w, "gu")] as const), told = complaints.map(([w, slugs]) => [new RegExp(w, "gu"), slugs] as const);

/** The treatments a sentence is about, those it names before those it only describes, and where in it they were read. */
export function markTreatments(text: string): { about: Slug[]; marks: [number, number][] } {
  const about: Slug[] = [], marks: [number, number][] = [], put = (s: Slug) => { if (!about.includes(s)) about.push(s); };
  const see = (r: RegExp) => { const n = marks.length; for (const m of text.matchAll(r)) marks.push([m.index, m.index + m[0].length]); return marks.length > n; };
  const scar = see(told[0]![0]);
  for (const [slug, r] of named) if (see(r) && !(scar && slug === "acne") && !(slug === "filler" && /هیر ?فیلر|hair filler/.test(text) && !/ژل|لب/.test(text))) put(slug);
  // "لیزر جای جوش" is about the scar as much as about the laser. What only describes the place beside a named treatment is still understood.
  const has = about.length > 0;
  for (const [r, slugs] of told) if (see(r) && (!has || (scar && r === told[0]![0]))) slugs.forEach(put);
  return { about: about.slice(0, 3), marks };
}
export const treatmentsIn = (text: string): Slug[] => markTreatments(text).about;
