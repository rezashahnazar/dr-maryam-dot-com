import { redirect } from "next/navigation";
import { masked, stepOf } from "@/lib/codes";
import { hasDb, pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { MIN_PASSWORD } from "@/lib/staff";
import { chooseNew, codeAgain, enterCode } from "../door";
import { stepHere } from "../session";
import { Act } from "../ui/client";
import { CodeBox } from "../ui/code";
import { Door } from "../ui/door";

/** Where the code from an email is written: to enter, to prove an address, or to choose a new password. */
export default async function Code() {
  const here = demo() || !hasDb() ? null : await stepHere();
  if (!here) redirect("/clinic/login");
  const step = await stepOf(pool(), here.token), start = here.kind === "reset" ? "/clinic/forgot" : here.kind === "email" ? "/clinic/email" : "/clinic/login";
  if (step?.kind === "reset" && step.passed) return (
    <Door title="رمز تازه">
      <p>رمزی که جای دیگری استفاده نکرده‌اید. بعد از آن، همه‌ی دستگاه‌های دیگر بیرون می‌روند.</p>
      <Act action={chooseNew} className="stack">
        <label className="f"><span>رمز، دست‌کم ۱۰ نویسه</span><input name="password" type="password" dir="ltr" required minLength={MIN_PASSWORD} autoComplete="new-password" /></label>
        <label className="f"><span>دوباره</span><input name="again" type="password" dir="ltr" required autoComplete="new-password" /></label>
        <button className="btn wide" type="submit">ذخیره و ورود</button>
      </Act>
    </Door>
  );
  // Whether an address has an account is not said here, so a missing code looks the same as a sent one.
  if (!step && here.kind !== "reset") return <Door title="مهلت کد گذشت"><p>هر کد تا ده دقیقه کار می‌کند.</p><a className="btn wide" href={start}>گرفتن کد تازه</a></Door>;
  return (
    <Door title="کد شش رقمی">
      <p>{here.kind === "reset" ? "اگر این ایمیل حساب داشته باشد، کد همین حالا به آن می‌رسد. پوشه‌ی اسپم را هم ببینید." : <>به <bdi dir="ltr">{masked(step!.email)}</bdi> فرستاده شد. پوشه‌ی اسپم را هم ببینید.</>}</p>
      <Act action={enterCode} className="stack"><CodeBox /><button className="btn wide" type="submit">تأیید</button></Act>
      <div className="else">
        {here.kind !== "reset" && <Act action={codeAgain} stay><button className="text" type="submit">فرستادن دوباره</button></Act>}
        <a className="text" href={start}>{here.kind === "enter" ? "ورود با حساب دیگر" : "ایمیل دیگر"}</a>
      </div>
    </Door>
  );
}
