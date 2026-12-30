/** The receipt as a sheet of paper, half of A4: who took what from whom, on which day. The unit is said once. */
import { art } from "@/content/cardart";
import { methodName } from "@/content/money";
import { doctor, offices } from "@/content/practice";
import type { Shape } from "./cardface";
import { faDigits, longDay, persianParts, shortDay, today } from "./days";
import { printFile } from "./pdf";
import type { Receipt } from "./receipts";
import { boxOf, together, words } from "./typeset";

const W = 148, H = 210, R = W - 14, L = 14, INK = "#21161a", SOFT = "#695e61", WINE = "#651d32", SAND = "#f3efea", RED = "#b3261e";
const money = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("fa-IR")}`.replace("−", "-");
export function receiptPage(r: Receipt): Shape[] {
  const out: Shape[] = [], t = (text: string, x: number, y: number, size: number, fill = INK, align: "start" | "end" | "middle" = "start", max?: number) => { out.push(...words(text, { x, y, size, fill, align, max })); };
  const k = 15 / art.mark.h, wide = art.mark.w * k;
  out.push({ d: art.mark.d, m: [k, 0, 0, k, R - wide, 13], fill: WINE, even: true });
  t(doctor.name, R - wide - 4, 19.6, 5.2);
  t(`${doctor.specialty}${r.council ? `، نظام پزشکی ${faDigits(r.council)}` : ""}`, R - wide - 4, 26, 3.3, SOFT, "start", 60);
  t("رسید پرداخت", L, 19.6, 4.6, WINE, "end"); t(`شماره ${r.no}`, L, 26, 3.3, SOFT, "end");

  out.push(boxOf(L, 35, R - L, 17, SAND, 2.4));
  t("دریافت از", R - 5, 41.6, 3, SOFT); t(r.name, R - 5, 48, 4.2, INK, "start", 66);
  t("تاریخ", L + 5, 41.6, 3, SOFT, "end"); t(`${longDay(r.day)} ${faDigits(persianParts(r.day)[0])}`, L + 5, 48, 3.9, INK, "end");

  let y = 63;
  const row = (name: string, value: string, o: { size?: number; fill?: string; step?: number } = {}) => { t(name, R - 5, y, o.size ?? 3.7, o.fill ?? INK, "start", 78); t(value, L + 5, y, o.size ?? 3.7, o.fill ?? INK, "end"); y += o.step ?? 7.4; };
  t("شرح", R - 5, y, 3, SOFT); t("مبلغ، تومان", L + 5, y, 3, SOFT, "end"); y += 7;
  for (const l of r.lines.slice(0, 11)) row(`${l.label}${l.qty > 1 ? ` × ${faDigits(l.qty)}` : ""}`, money(l.toman), l.toman < 0 ? { fill: SOFT } : {});
  if (r.lines.length > 11) row(`${faDigits(r.lines.length - 11)} مورد دیگر`, money(r.lines.slice(11).reduce((n, l) => n + l.toman, 0)));
  if (!r.lines.length) row("پیش‌پرداخت", money(r.total));
  if (r.lines.length > 1) row("جمع", money(r.lines.reduce((n, l) => n + l.toman, 0)), { size: 3.9 });

  y += 2;
  out.push(boxOf(L, y, R - L, 19, SAND, 2.4));
  t("دریافت شد", R - 5, y + 11.8, 4.2); t(`${money(r.total)} تومان`, L + 5, y + 12.4, 6, WINE, "end"); y += 27;
  for (const p of r.paid.filter((x) => !x.void)) row(`${methodName[p.method]}${p.ref ? `، پیگیری ${faDigits(p.ref)}` : ""}`, money(p.toman), { size: 3.4, fill: SOFT, step: 6.4 });
  if (r.earlier) row("پرداخت‌های قبلی", money(r.earlier), { size: 3.4, fill: SOFT, step: 6.4 });
  if (r.owed > 0 && r.state !== "void") { y += 1.5; row(`مانده تا ${shortDay(today())}`, money(r.owed), { size: 3.8 }); }
  if (r.state === "changed") t("این رسید پس از صدور اصلاح شده است.", R - 5, y + 2, 3.2, RED);
  if (r.state === "void") { out.push(boxOf(W / 2 - 24, 108, 48, 18, RED, 3)); t("باطل شد", W / 2, 119.6, 7.5, "#fffdfb", "middle"); }

  t(`مطب ${offices[r.office].name}، ${r.address}`, W / 2, H - 19, 3, SOFT, "middle", R - L); t(`تلفن ${together(r.phone)}`, W / 2, H - 13.4, 3, SOFT, "middle");
  return out;
}
export const receiptFile = (r: Receipt) => printFile([[boxOf(0, 0, W, H, "#ffffff"), ...receiptPage(r)]], { w: W, h: H, bleed: 0 }, `receipt ${r.id.slice(0, 8)}`);
