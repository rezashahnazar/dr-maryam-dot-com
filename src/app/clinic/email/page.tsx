import { redirect } from "next/navigation";
import { codesOn } from "@/lib/codes";
import { logout, proveEmail } from "../door";
import { holder } from "../session";
import { Act } from "../ui/client";
import { Door } from "../ui/door";

/** The last step before anyone gets inside: an email that is really theirs. */
export default async function Email() {
  const s = await holder();
  if (!s) redirect("/clinic/login");
  if (s.verified || !codesOn()) redirect("/clinic");
  return (
    <Door title="ایمیل شما">
      <p>با همین ایمیل وارد می‌شوید و اگر رمزتان را فراموش کنید، کد به آن می‌آید. نشانی‌ای بدهید که فقط خودتان می‌خوانید.</p>
      <Act action={proveEmail} className="stack">
        <label className="f"><span>ایمیل</span><input name="email" type="email" dir="ltr" required defaultValue={s.email ?? ""} autoComplete="email" /></label>
        <button className="btn wide" type="submit">فرستادن کد</button>
      </Act>
      <form action={logout} className="else"><button className="text" type="submit">خروج</button></form>
    </Door>
  );
}
