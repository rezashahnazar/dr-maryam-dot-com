/** The words of letters to people who work here. */
import { doctor, offices, type OfficeId } from "@/content/practice";
import { roleName, type Role } from "./staff";

/** What it is, what they will be asked for, and that nothing else is needed. */
export function inviteLetter({ role, offices: where, link, by }: { role: Role; offices: readonly OfficeId[]; link: string; by?: string | null }): [string, string] {
  const from = by ? `${by} شما را دعوت کرده است` : "شما دعوت شده‌اید";
  const what = role === "doctor"
    ? `برنامه‌ی مطب شما آماده است: نوبت‌ها، پرونده‌ها، پرداخت و انبار هر دو مطب، یک‌جا. ${from} که حساب پزشک را بسازید.`
    : `${from} به‌عنوان ${roleName[role]}${role === "assistant" ? ` مطب ${where.map((o) => offices[o].name).join(" و ")}` : ""} وارد برنامه‌ی مطب ${doctor.name} شوید.`;
  return [role === "doctor" ? "برنامه‌ی مطب شما آماده است" : "دعوت به برنامه‌ی مطب", `سلام،\n\n${what}\n\nساختن حساب:\n${link}\n\nنام، شماره‌ی موبایل و یک رمز می‌خواهد. بعد کدی به همین ایمیل می‌آید و وارد می‌شوید. با گوشی یا رایانه، هر کدام راحت‌تر است.\n\nاین لینک تا یک هفته و فقط یک بار کار می‌کند. آن را برای کسی نفرستید.`];
}
