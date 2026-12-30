/**
 * Takes out of a stranger's words whatever points at a person: links, addresses of any kind, numbers that can be dialled
 * or looked up, and names. What is left may be read by the doctor and, once she has edited and signed it, by everyone.
 * It would rather lose a word too many than keep a name.
 */
import { faDigits, latinDigits } from "./days";
import { isGiven, isPlain, isTitle } from "./veil";

const LINK = /(?:https?:\/\/|www\.)\S+|(?<![\w@.])[\w-]+(?:\.[\w-]+)*\.(?:com|ir|org|net|me|info|shop|site|xyz|online|link|app|io|co|ly)(?:\/\S*)?(?![\w.])/gi;
const MAIL = /[^\s@<>،]+@[^\s@<>،]+\.[a-z]{2,}/gi, HANDLE = /(?<!\S)@[\w.]{2,}/g, DATA = /data:[a-z]+\/[^\s]+/gi;
/** Five digits or more in a row, however they are broken up: a phone, a card, an identity number, a postal code. */
const LONG = /\+?\d(?:[\d\s.\-/()]{3,})\d/g;
const PLACE = /(?:خیابان|خیابون|کوچه|پلاک|بلوار|میدان|میدون|طبقه|واحد|کد ?پستی|بن ?بست)\s+[^\s،.؟!]+/g;
const said = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\u200c]+$/gu, "").replace(/[يى]/g, "ی").replace(/ك/g, "ک");

/** Names: whoever is introduced ("من سارا رستگار هستم", "خانم رضایی"), and any common first name with the family name after it. */
function namesOut(text: string): string {
  return text.split("\n").map((line) => {
    const parts = line.split(/( +)/), words = parts.map(said), gone = new Set<number>(), after = (i: number) => { for (let k = i + 1; k < parts.length; k++) if (words[k]) return k; return -1; };
    const family = (i: number) => { const k = after(i); if (k >= 0 && !/[،.؟!:]$/.test(parts[i]!) && !isPlain(words[k]!)) { gone.add(k); family(k); } };
    for (let i = 0; i < parts.length; i++) {
      const w = words[i]!;
      if (!w || gone.has(i)) continue;
      if (isGiven(w)) { gone.add(i); family(i); }
      else if (isTitle(w) || /^(?:اسمم|نامم|فامیلم|فامیلیم)$/.test(w)) family(i);
    }
    return parts.filter((_, i) => !gone.has(i)).join("");
  }).join("\n");
}
const tidy = (t: string) => t.replace(/[ \t]{2,}/g, " ").replace(/ +([،.؟!:])/g, "$1").replace(/([،])\s*(?=[،.])/g, "").replace(/\n{3,}/g, "\n\n").split("\n").map((l) => l.trim()).join("\n").replace(/^[،:.\s]+/, "").trim();
export function bared(raw: string): { text: string; /** Something was taken out. */ less: boolean; links: number } {
  const plain = latinDigits(raw.normalize("NFC")).replace(/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\r/g, ""), links = (plain.match(LINK)?.length ?? 0) + (plain.match(MAIL)?.length ?? 0) + (plain.match(HANDLE)?.length ?? 0);
  const some = plain.replace(DATA, " ").replace(MAIL, " ").replace(LINK, " ").replace(HANDLE, " ").replace(LONG, (m) => (m.replace(/\D/g, "").length >= 5 ? " " : m)).replace(PLACE, " ").replace(/<[^>]*>/g, " ");
  const was = tidy(plain), left = tidy(namesOut(some));
  // "من … هستم" and "شماره‌ام … است" say nothing once what stood in them is gone.
  const text = left === was ? left : tidy(left.replace(/(^|[\s،.])(?:من هستم|(?:اسمم|نامم|اسم من|نام من|شماره[\u200c ]?(?:ی من|ام|م)|موبایلم|تلفنم|ایمیلم|آیدیم)(?: هم)?(?: است| هست|ه)?)(?=[\s،.]|$)[،.]?/g, "$1"));
  return { text: faDigits(text), less: text !== was, links };
}
/** Words that nobody has to read. */
const RUDE = /(?:^| )(?:کص|کس ?(?:کش|ننه|خل)|کون(?:ی|ده)?|کیر(?:م|ی)?|جنده|لاشی|حروم ?زاده|حرام ?زاده|بی ?ناموس|گوه|گه ?نخور|دیوث|پدر ?سگ|مادر ?جنده|عوضی|احمق|بی ?شعور|کثافت|کلاه ?بردار|fuck\p{L}*|shit|bitch|asshole|idiot)(?= |$)/u;
export const isRude = (flatText: string) => RUDE.test(flatText);
