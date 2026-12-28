import { redirect } from "next/navigation";
import { masked, stepOf, WAIT_SECONDS } from "@/lib/codes";
import { hasDb, pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { MIN_PASSWORD } from "@/lib/staff";
import { chooseNew, codeAgain, enterCode } from "../door";
import { stepHere } from "../session";
import { Act } from "../ui/client";
import { CodeAgain, CodeForm } from "../ui/code";
import { Door } from "../ui/door";
import { NewPassword } from "../ui/secret";

/** Where the code from an email is written: to enter, to prove an address, or to choose a new password. */
export default async function Code() {
  const here = demo() || !hasDb() ? null : await stepHere();
  if (!here) redirect("/clinic/login");
  const step = await stepOf(pool(), here.token), start = here.kind === "reset" ? "/clinic/forgot" : here.kind === "email" ? "/clinic/email" : "/clinic/login";
  if (step?.kind === "reset" && step.passed) return (
    <Door title="رمز تازه">
      <p>رمزی بنویسید که جای دیگری استفاده نکرده‌اید. بعد از ذخیره، از همه‌ی دستگاه‌های دیگر خارج می‌شوید.</p>
      <Act action={chooseNew} className="stack">
        <NewPassword min={MIN_PASSWORD} />
        <button className="btn wide" type="submit">ذخیره و ورود</button>
      </Act>
    </Door>
  );
  // Whether an address has an account is not said here, so a missing code looks the same as a sent one.
  if (!step && here.kind !== "reset") return <Door title="مهلت کد گذشت"><p>هر کد تا ده دقیقه کار می‌کند.</p><a className="btn wide" href={start}>گرفتن کد تازه</a></Door>;
  return (
    <Door title="کد شش رقمی">
      <p>{here.kind === "reset" ? "اگر این ایمیل حساب داشته باشد، کد همین حالا به آن می‌رسد. اگر ندیدید، پوشه‌ی اسپم را هم نگاه کنید." : <>به <bdi dir="ltr">{masked(step!.email)}</bdi> فرستاده شد. اگر ندیدید، پوشه‌ی اسپم را هم نگاه کنید.</>}</p>
      <CodeForm action={enterCode} />
      <div className="else">
        {here.kind !== "reset" && <CodeAgain action={codeAgain} wait={step!.wait} every={WAIT_SECONDS} />}
        <a className="text" href={start}>{here.kind === "enter" ? "ورود با حساب دیگر" : "ایمیل دیگر"}</a>
      </div>
    </Door>
  );
}
