import { redirect } from "next/navigation";
import { codesOn } from "@/lib/codes";
import { hasDb, pool } from "@/lib/db";
import { isHub } from "@/lib/hub";
import { demo } from "@/lib/mode";
import { anyStaff, MIN_PASSWORD, setupKeySet } from "@/lib/staff";
import { setup } from "../door";
import { Act } from "../ui/client";
import { Door } from "../ui/door";

/** The first account. It opens once, for whoever holds the key set on the server. */
export default async function Setup() {
  if (demo() || isHub() || !hasDb() || (await anyStaff(pool()))) redirect("/clinic/login");
  if (!setupKeySet()) return <Door title="راه‌اندازی"><p>پایگاه داده وصل است. حالا در تنظیمات پروژه در ورسل، یک متغیر به نام <bdi dir="ltr">CLINIC_SETUP_KEY</bdi> با یک عبارت دلخواه (دست‌کم ۱۲ نویسه) بسازید و دوباره منتشر کنید. همان عبارت را اینجا می‌پرسیم.</p></Door>;
  return (
    <Door title="حساب اول">
      <Act action={setup} className="stack">
        <label className="f"><span>کلید راه‌اندازی</span><input name="key" type="password" dir="ltr" required autoComplete="off" /></label>
        <label className="f"><span>نام و نام خانوادگی</span><input name="name" required minLength={3} autoComplete="name" /></label>
        <label className="f"><span>ایمیل (نام کاربری)</span><input name="email" type="email" dir="ltr" required={codesOn()} autoComplete="username" /></label>
        <label className="f"><span>موبایل</span><input name="mobile" type="tel" dir="ltr" required autoComplete="tel" /></label>
        <label className="f"><span>نقش</span><select name="role"><option value="doctor">پزشک</option><option value="admin">مدیر سیستم</option></select></label>
        <label className="f"><span>رمز</span><input name="password" type="password" dir="ltr" required minLength={MIN_PASSWORD} autoComplete="new-password" /></label>
        <button className="btn wide" type="submit">ساختن حساب</button>
      </Act>
    </Door>
  );
}
