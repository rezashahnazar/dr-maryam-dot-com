/** What to tell a person when something went wrong on our side: whether it was done, and the one next step. Never the inside of it. */
import { isDown, isUnsure } from "./db";

const byCode: Record<string, string> = {
  "23503": "چیزی که این ثبت به آن وصل بود دیگر نیست. صفحه را تازه کنید.",
  "23505": "این مورد قبلاً ثبت شده است. صفحه را تازه کنید.",
  "55P03": "کس دیگری همین حالا روی این مورد کار می‌کند. چند لحظه بعد دوباره بزنید.",
  "57014": "کار طول کشید و انجام نشد. چند لحظه بعد دوباره بزنید.",
};
export function saidOf(e: unknown): string {
  if (isUnsure(e)) return "ارتباط وسط کار قطع شد و معلوم نیست ثبت شده باشد. اول صفحه را ببینید و اگر نبود، دوباره بزنید.";
  if (isDown(e)) return "برنامه چند لحظه در دسترس نیست و چیزی ثبت نشد. نوشته‌هایتان می‌ماند. کمی بعد دوباره بزنید.";
  const code = (e as { code?: unknown } | null)?.code;
  // Class 22 and a broken rule: something in the words themselves does not fit.
  return typeof code !== "string" ? "انجام نشد. دوباره امتحان کنید." : byCode[code] ?? (/^22|^23514/.test(code) ? "یکی از چیزهایی که نوشته‌اید پذیرفته نشد. نگاه کنید و دوباره بزنید." : "انجام نشد. دوباره امتحان کنید.");
}
