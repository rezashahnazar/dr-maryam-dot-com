/** What people can do together with her site, and in which words. Every part can be switched off; all but sharing start that way. */
import type { Slug } from "./lexicon";

export const parts = {
  share: { name: "هم‌رسانی", line: "زیر هر نوشته و پاسخ: تصویر استوری و پست، متن کوتاه و لینک." },
  ask: { name: "از دکتر بپرسید", line: "هر کس در سایت سؤال می‌پرسد، بی‌نام. فقط پاسخی که امضا کنید دیده می‌شود." },
  topics: { name: "دنبال کردن موضوع", line: "خبر نوشته‌ی تازه با ایمیل، ماهی دو بار و فقط برای کسی که خواسته." },
  pair: { name: "با هم بیاییم", line: "یک درخواست برای دو نفر، کنار هم. نفر دوم با لینک خودش جواب می‌دهد." },
  invite: { name: "دعوت‌نامه", line: "بیمار از صفحه‌اش دعوت می‌فرستد. اعتبار معرفی طبق قانون‌های باشگاه است." },
  gifts: { name: "هدیه از راه دور", line: "درخواست در سایت، پرداخت در مطب، رسیدن در روز دلخواه." },
  family: { name: "نوبت‌های خانواده", line: "یک نفر نوبت‌های مادر یا فرزندش را می‌گیرد، بعد از موافقت خود او یا مطب." },
  posts: { name: "کانال‌های خودتان", line: "نوشته و پاسخ با تصویر به تلگرام و بله می‌رود، در ساعتی که بخواهید." },
  reviews: { name: "پاسخ به نظرها", line: "پیش‌نویسی که تشکر می‌کند و هرگز نمی‌گوید نویسنده بیمار مطب است." },
} as const;
export type Part = keyof typeof parts;
export const partIds = Object.keys(parts) as Part[];
export const isPart = (x: unknown): x is Part => typeof x === "string" && Object.hasOwn(parts, x);

/** The subjects someone can follow, and the treatments whose pages belong to each. */
export const topics = {
  acne: { name: "جوش و جای جوش", slugs: ["acne", "subcision"] },
  hair: { name: "مو و ریزش مو", slugs: ["hair-loss", "hair-filler", "prp"] },
  filler: { name: "فیلر", slugs: ["filler", "collagen-stimulator"] },
  botox: { name: "بوتاکس", slugs: ["botox"] },
  skin: { name: "مراقبت از پوست", slugs: ["skin-booster", "mesotherapy", "skin-biopsy"] },
  laser: { name: "لیزر، خال و زائده", slugs: ["co2-laser", "mole-removal", "skin-tag"] },
  spots: { name: "لک", slugs: ["melasma"] },
} as const satisfies Record<string, { name: string; slugs: readonly Slug[] }>;
export type Topic = keyof typeof topics;
export const topicIds = Object.keys(topics) as Topic[];
export const isTopic = (x: unknown): x is Topic => typeof x === "string" && Object.hasOwn(topics, x);
export const topicOf = (treatment: string | null | undefined): Topic => topicIds.find((t) => (topics[t].slugs as readonly string[]).includes(treatment ?? "")) ?? "skin";
/** What a list of topics says of itself on the site and in a letter. Never in the subject of one. */
export const topicName = (t: string) => (isTopic(t) ? topics[t].name : topics.skin.name);

/** What an invitation says. None of them says, or lets one guess, that whoever sends it has ever been here. */
export const inviteWords = [
  "اگر روزی دنبال متخصص پوست بودی، نشانی این مطب را داشته باش.",
  "این صفحه‌ی مطب دکتر مریم حاجی‌بابایی است، متخصص پوست و مو در کرج و تهران.",
  "گفتم شاید به کارت بیاید: دکتر مریم حاجی‌بابایی، متخصص پوست و مو.",
] as const;
export const withWords = "یک وقت کنار وقت خودم برایت نگه داشته‌ام. از این لینک بگو می‌آیی یا نه.";
/** Round amounts a gift usually has, in tomans. */
export const giftSizes = [2_000_000, 5_000_000, 10_000_000] as const;
/** Hours at which the clock surely runs, so a post chosen for one of them goes then and not up to an hour later. */
export const postHours = ["08:30", "09:30", "10:30", "11:30", "12:30", "13:30", "14:30", "15:30", "16:30", "17:30", "18:30", "19:30", "20:30", "21:30"] as const;
