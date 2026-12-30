/**
 * The words people really use for what this practice does, in Persian, English and Persian typed with Latin letters.
 * A complaint is tied only to treatments whose own page already says they are for it. Dr. Maryam should read the list.
 * Everything here is matched against `flat` text: small letters, one spelling, plain spaces.
 */
const words = {
  botox: "بوتاک|باتاک|بوتاکز|بوتکس|دیسپورت|نفرتی ?تی|مزوبوتاکس|botox|butax|botaks|dysport",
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
  "hair-loss": "ریزش|مو(?:م|هام|های|هایم)? ?(?:می ?)?(?:ریزه|میریزه|میریزد|ریخت)|کم ?پشت|طاسی|کچل|hair (?:loss|fall)|losing (?:my )?hair|rizesh",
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
const named = (Object.entries(words) as [Slug, string][]).map(([slug, w]) => [slug, new RegExp(w, "u")] as const), told = complaints.map(([w, slugs]) => [new RegExp(w, "u"), slugs] as const);

/** The treatments a sentence is about, those it names before those it only describes. */
export function treatmentsIn(text: string): Slug[] {
  const out: Slug[] = [], put = (s: Slug) => { if (!out.includes(s)) out.push(s); };
  const scar = told[0]![0].test(text);
  for (const [slug, r] of named) if (r.test(text) && !(scar && slug === "acne") && !(slug === "filler" && /هیر ?فیلر|hair filler/.test(text) && !/ژل|لب/.test(text))) put(slug);
  // "لیزر جای جوش" is about the scar as much as about the laser.
  if (!out.length || scar) for (const [r, slugs] of told) if (r.test(text)) slugs.forEach(put);
  return out.slice(0, 3);
}
