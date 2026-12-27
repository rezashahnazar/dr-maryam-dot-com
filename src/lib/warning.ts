/**
 * Words that mean someone should not wait for an answer. Fixed rules, read before any model sees a question,
 * and never overruled by one. They would rather warn once too often. Dr. Maryam should read the list and the answers.
 */
import { offices } from "@/content/practice";
import { latinDigits } from "./days";

/** One spelling for each letter, and plain spaces, so the rules below match however it was typed. */
export const flat = (s: string) =>
  latinDigits(s).toLowerCase().replace(/[\u200c\u200d\u200e\u200f\u00a0]/g, " ").replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/[\u064b-\u065f\u0640]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").replace(/(.)\1{2,}/gu, "$1").trim();

const B = "(?:^| )", E = "(?= |$)";
const rules = {
  harm: ["خود ?کشی", "خودم ?(?:و|رو|را|ر)? ?(?:می ?)?(?:بکش|کشم|خلاص)", "(?:نمی ?خو?ا?ه?م|نمی ?خواهم) (?:دیگه |دیگر )?(?:زنده|زندگی)", "(?:می ?خو?ا?ه?م|می ?خواهم) بمیرم", "کاش (?:می ?)?مرده? ?بودم", "به خودم (?:اسیب|صدمه)", "suicid|kill myself"],
  sight: ["(?:دید|دیدم|بینایی|بیناییم|چشم|چشمم|چشمام|چشم هام|چشم هایم).{0,24}(?:تار|کور|دوبین|نمی ?بین|کم شد|کم شده|از دست|سیاهی ?(?:می ?ره|می ?رود|رفت))", "(?:تار|دوتا|دو تا|نصفه) (?:می ?بینم|می ?بینه|می ?بیند|میبینم)", `${B}نمی ?بینم${E}`, "تاری دید|دوبینی", "blurr|vision loss|can t see|cannot see|double vision"],
  breath: ["(?:نفس|نفسم|تنفس|تنفسم).{0,20}(?:تنگ|نمی ?(?:تون|توان|کش)|سخت|بند|بالا نمی|مشکل|کم)", "تنگی نفس|نفس تنگی", "(?:گلو|گلوم|گلویم|زبان|زبانم|زبون|زبونم).{0,14}(?:ورم|باد|بسته|متورم|پف)", "(?:صورت|صورتم|لب|لبم|پلک|پلکم).{0,24}(?:خیلی|شدید|یهو|یک ?دفعه|ناگهان).{0,12}(?:ورم|باد|متورم|پف)", "can t breathe|short of breath|throat.{0,10}swell"],
  faint: ["(?:^| )غش (?:کرد|می ?کن)|از حال (?:رفت|می ?ر)|بی ?هوش (?:شد|می ?ش)|تشنج", "(?:قفسه|درد).{0,8}سینه", "fainted|seizure|chest pain"],
  colour: ["(?:پوست|پوستم|لب|لبم|بینی|بینیم|دماغ|دماغم|صورت|صورتم|جاش|محل|گونه|گونم|نوک).{0,30}(?:سفید شد|کبود شد|سیاه شد|سیاه می ?ش|بنفش|خاکستری|مرمری|رنگ ?پریده|سرد شد|بی ?حس مونده|بی ?حس مانده)", "کبود (?:شد|می ?ش)|مرمری", "skin.{0,20}(?:white|grey|gray|purple|mottled|black)"],
  pain: ["درد.{0,14}(?:شدید|وحشتناک|امان|طاقت|بیشتر (?:شد|می ?ش)|غیر ?قابل)", "(?:شدید|خیلی|زیاد|بد ?جور).{0,10}درد (?:دارم|می ?کن|گرفت|می ?گیر)", "از درد (?:نمی|مردم|می ?میرم)", "severe pain|unbearable"],
  spread: [`${B}تب (?:دار|کرد|کن|بالا|شدید|و لرز|می ?کن)`, "(?:چرک|عفونت|عفونی).{0,16}(?:کرد|شد|زده|دارد|داره|دارم)", "(?:قرمز|قرمزی|سرخ|سرخی|داغ|گرم|ورم).{0,24}(?:پخش|گسترش|بیشتر (?:شد|می ?ش)|بزرگ ?تر)", "fever|infected|pus"],
  bleed: ["خون.{0,14}(?:بند نمی|قطع نمی|بند نیومد|بند نیامد)", "خونریزی ?(?:ش|اش|م)? ?(?:شدید|زیاد|داره|دارد|دارم)", "won t stop bleeding"],
} as const;
export type Alarm = keyof typeof rules;
const compiled = Object.entries(rules).map(([k, list]) => [k as Alarm, new RegExp(list.join("|"), "u")] as const);
export const alarmIn = (text: string): Alarm | null => { const t = flat(text); return compiled.find(([, r]) => r.test(t))?.[0] ?? null; };

const phones = `کرج ${offices.karaj.phone}، تهران ${offices.tehran.phone}`;
const answers = {
  harm: "متأسفم که این‌قدر سخت می‌گذرد. تنها نمانید: همین حالا به کسی که به او اعتماد دارید بگویید، و با اورژانس اجتماعی ۱۲۳ یا اورژانس ۱۱۵ تماس بگیرید.",
  now: `با این علامت، منتظر جواب نمانید. همین حالا به اورژانس بروید یا با ۱۱۵ تماس بگیرید، و به مطب هم خبر بدهید: ${phones}.`,
  call: `با این علامت، منتظر جواب نمانید. همین حالا با مطب تماس بگیرید: ${phones}. اگر جواب نگرفتید، به نزدیک‌ترین اورژانس بروید.`,
};
export const alarmText = (a: Alarm) => (a === "harm" ? answers.harm : a === "sight" || a === "breath" || a === "faint" ? answers.now : answers.call);
