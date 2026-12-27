import { redirect } from "next/navigation";
import { codesOn } from "@/lib/codes";
import { hasDb, pool } from "@/lib/db";
import { isHub } from "@/lib/hub";
import { hubState } from "@/lib/hub-run";
import { anyStaff, everyoneByEmail } from "@/lib/staff";
import { login } from "../door";
import { holder, me } from "../session";
import { Act } from "../ui/client";
import { Door } from "../ui/door";
import { PasskeyEnter } from "../ui/passkey";

export default async function Login() {
  if (await me()) redirect("/clinic");
  if (await holder()) redirect("/clinic/email");
  if (!hasDb()) return <Door title="برنامه‌ی مطب"><p>هنوز به پایگاه داده وصل نشده است. در ورسل، بخش Storage، یک پایگاه Neon به این پروژه وصل کنید و دوباره منتشر کنید.</p></Door>;
  if (!(await anyStaff(pool()))) {
    if (!isHub()) redirect("/clinic/setup");
    const st = await hubState(pool());
    return <Door title="رایانه‌ی مطب"><p>{st.problem ?? "در حال گرفتن اطلاعات از سایت. یک دقیقه بعد این صفحه را دوباره باز کنید."}</p><a className="btn" href="/clinic/login">دوباره</a></Door>;
  }
  const byEmail = codesOn() && (await everyoneByEmail(pool()));
  return (
    <Door title="ورود">
      <Act action={login} className="stack">
        <label className="f"><span>{byEmail ? "ایمیل" : "ایمیل یا موبایل"}</span><input name="who" type={byEmail ? "email" : "text"} inputMode="email" dir="ltr" required autoCapitalize="none" autoComplete="username" /></label>
        <label className="f"><span>رمز</span><input name="password" type="password" dir="ltr" required autoComplete="current-password" /></label>
        <button className="btn wide" type="submit">ورود</button>
      </Act>
      <PasskeyEnter />
      {codesOn() && <div className="else"><a className="text" href="/clinic/forgot">رمز را فراموش کرده‌ام</a></div>}
    </Door>
  );
}
