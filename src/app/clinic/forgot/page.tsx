import { redirect } from "next/navigation";
import { codesOn } from "@/lib/codes";
import { hasDb } from "@/lib/db";
import { demo } from "@/lib/mode";
import { forgot } from "../door";
import { Act } from "../ui/client";
import { Door } from "../ui/door";

export default function Forgot() {
  if (demo() || !hasDb()) redirect("/clinic");
  if (!codesOn()) return <Door title="رمز تازه"><p>این رایانه ایمیل نمی‌فرستد. رمزتان را در سایت عوض کنید؛ اینجا هم عوض می‌شود.</p><a className="btn wide" href="/clinic/login">بازگشت</a></Door>;
  return (
    <Door title="رمز تازه">
      <p>ایمیل حسابتان را بنویسید تا یک کد بفرستیم.</p>
      <Act action={forgot} className="stack">
        <label className="f"><span>ایمیل</span><input name="email" type="email" dir="ltr" required autoFocus autoComplete="email" /></label>
        <button className="btn wide" type="submit">فرستادن کد</button>
      </Act>
      <div className="else"><a className="text" href="/clinic/login">بازگشت</a></div>
    </Door>
  );
}
