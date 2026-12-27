import { offices } from "@/content/practice";
import { hasDb, pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { invited, MIN_PASSWORD, roleName } from "@/lib/staff";
import { accept } from "../../door";
import { Act } from "../../ui/client";
import { Door } from "../../ui/door";

/** Where an invited person makes their own account, or someone who lost a password sets a new one. */
export default async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, who = hasDb() && !demo() ? await invited(pool(), token) : undefined;
  if (!who) return <Door title="این لینک دیگر باز نمی‌شود"><p>هر لینک یک بار و تا دو روز کار می‌کند. یک لینک تازه بخواهید.</p></Door>;
  return (
    <Door title={who.kind === "new" ? "ثبت‌نام" : who.name}>
      <p>{roleName[who.role]}{who.kind === "new" && who.role === "assistant" && `، مطب ${who.offices.map((o) => offices[o].name).join(" و ")}`}{who.kind === "new" && who.email && <><br /><bdi dir="ltr">{who.email}</bdi></>}</p>
      <Act action={accept} className="stack">
        <input type="hidden" name="token" value={token} />
        {who.kind === "new" && (
          <>
            <label className="f"><span>نام و نام خانوادگی</span><input name="name" required minLength={3} maxLength={80} autoComplete="name" /></label>
            <label className="f"><span>موبایل</span><input name="mobile" type="tel" inputMode="tel" dir="ltr" required autoComplete="tel" /></label>
          </>
        )}
        <label className="f"><span>رمز، دست‌کم ۱۰ نویسه</span><input name="password" type="password" dir="ltr" required minLength={MIN_PASSWORD} autoComplete="new-password" /></label>
        <label className="f"><span>دوباره</span><input name="again" type="password" dir="ltr" required autoComplete="new-password" /></label>
        <button className="btn wide" type="submit">{who.kind === "new" ? "ساختن حساب" : "ورود به برنامه"}</button>
      </Act>
    </Door>
  );
}
