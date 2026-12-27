/** The number printed on a card and the code in its chip. */
import { faDigits, latinDigits } from "./days";
import { ORIGIN } from "./origin";

/** The last digit guards against a mistyped number. */
export const check = (seven: string) => { const sum = [...seven].reduce((n, d, i) => { const x = Number(d) * (i % 2 ? 1 : 2); return n + (x > 9 ? x - 9 : x); }, 0); return String((10 - (sum % 10)) % 10); };
export const isNumber = (n: string) => /^\d{8}$/.test(n) && check(n.slice(0, 7)) === n[7];
export const readNumber = (raw: string) => { const n = latinDigits(raw).replace(/\D/g, ""); return isNumber(n) ? n : null; };
export const cardUrl = (code: string) => `${ORIGIN}/c/${code}`;
/** The code of one of our cards, in whatever a scanner or a chip handed over. */
export const codeIn = (raw: string) => /(?:^|\/c\/)([a-z0-9]{12})(?:$|[/?#\s])/.exec(raw.trim().toLowerCase())?.[1] ?? null;
/** As it is printed: two groups of four. */
export const cardNumber = (n: string) => faDigits(`${n.slice(0, 4)} ${n.slice(4)}`);
