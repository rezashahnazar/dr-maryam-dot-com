/** Tells an office that a request is waiting. The email carries no name or number. */
import { offices, type OfficeId } from "@/content/practice";
import { longDay } from "./days";
import { HOST } from "./site";

export async function tellOffice(office: OfficeId, day: string) {
  const key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM;
  const to = office === "karaj" ? process.env.MAIL_KARAJ : process.env.MAIL_TEHRAN;
  if (!key || !from || !to) return;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject: `درخواست نوبت تازه، مطب ${offices[office].name}`, text: `یک درخواست نوبت برای ${longDay(day)} ثبت شد.\n\n${HOST}/desk` }),
  });
  if (!res.ok) console.error("Could not email the office", res.status);
}
