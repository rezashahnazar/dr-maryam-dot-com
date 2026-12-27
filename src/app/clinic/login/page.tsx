import { redirect } from "next/navigation";
import { hasDb, pool } from "@/lib/db";
import { anyStaff } from "@/lib/staff";
import { login } from "../actions";
import { me } from "../session";
import { Act } from "../ui/client";
import { Door } from "../ui/door";

export default async function Login() {
  if (await me()) redirect("/clinic");
  if (!hasDb()) return <Door title="برنامه‌ی مطب"><p>هنوز به پایگاه داده وصل نشده است. در ورسل، بخش Storage، یک پایگاه Neon به این پروژه وصل کنید و دوباره منتشر کنید.</p></Door>;
  if (!(await anyStaff(pool()))) redirect("/clinic/setup");
  return (
    <Door title="ورود">
      <Act action={login} className="stack">
        <label className="f"><span>موبایل</span><input name="mobile" type="tel" inputMode="tel" dir="ltr" required autoComplete="username" /></label>
        <label className="f"><span>رمز</span><input name="password" type="password" dir="ltr" required autoComplete="current-password" /></label>
        <button className="btn wide" type="submit">ورود</button>
      </Act>
    </Door>
  );
}
