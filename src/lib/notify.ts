/** Emails from the site to the practice. None carries a name, a number or a reason. */
import { offices, type OfficeId } from "@/content/practice";
import { longDay } from "./days";
import { HOST } from "./site";

async function mail(to: string | undefined, subject: string, text: string) {
  const key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM;
  if (!key || !from || !to) return;
  const res = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ from, to: [to], subject, text }) });
  if (!res.ok) console.error("Could not send an email", res.status);
}
/** A request for a visit is waiting. */
export const tellOffice = (office: OfficeId, day: string) =>
  mail(office === "karaj" ? process.env.MAIL_KARAJ : process.env.MAIL_TEHRAN, `درخواست نوبت تازه، مطب ${offices[office].name}`, `یک درخواست نوبت برای ${longDay(day)} ثبت شد.\n\n${HOST}/clinic`);
/** A patient marked a warning sign on their own page. They were told to phone; this is a second way to know. */
export const tellDoctor = () => mail(process.env.MAIL_DOCTOR, "یک بیمار علامت هشدار ثبت کرد", `برنامه‌ی مطب را باز کنید.\n\n${HOST}/clinic`);
