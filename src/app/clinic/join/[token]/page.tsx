import { doctor, offices } from "@/content/practice";
import { masked } from "@/lib/codes";
import { hasDb, pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { invited, lapsed, MIN_PASSWORD, roleName } from "@/lib/staff";
import { accept, renewInvite } from "../../door";
import { Act } from "../../ui/client";
import { Door } from "../../ui/door";
import { NewPassword } from "../../ui/secret";

/** Where an invited person makes their own account, or someone who lost a password sets a new one. */
export default async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, who = hasDb() && !demo() ? await invited(pool(), token) : undefined;
  if (!who) {
    const old = hasDb() && !demo() ? await lapsed(pool(), token) : undefined;
    // The address is shown only in part: whoever opens an old link may not be the one it was sent to.
    if (old) return <Door title="مهلت این لینک گذشته"><p>یک لینک تازه به <bdi dir="ltr">{masked(old.email)}</bdi> می‌فرستیم.</p><Act action={renewInvite} className="stack" stay><input type="hidden" name="token" value={token} /><button className="btn wide" type="submit">فرستادن لینک تازه</button></Act></Door>;
    return <Door title="این لینک دیگر باز نمی‌شود"><p>هر لینک فقط یک بار کار می‌کند. اگر با آن حساب ساخته‌اید، با همان ایمیل و رمز وارد شوید.</p><a className="btn wide" href="/clinic/login">ورود</a><div className="else"><a className="text" href="/clinic/forgot">رمز را فراموش کرده‌ام</a></div></Door>;
  }
  return (
    <Door title={who.kind === "new" ? "ساختن حساب" : who.name}>
      <p>{roleName[who.role]}{who.kind === "new" && who.role === "assistant" && `، مطب ${who.offices.map((o) => offices[o].name).join(" و ")}`}{who.kind === "new" && who.email && <><br /><bdi dir="ltr">{who.email}</bdi></>}</p>
      <Act action={accept} className="stack">
        <input type="hidden" name="token" value={token} />
        {who.kind === "new" && (
          <>
            <label className="f"><span>نام و نام خانوادگی</span><input name="name" required minLength={3} maxLength={80} autoComplete="name" defaultValue={who.role === "doctor" ? doctor.name.replace("دکتر ", "") : undefined} /></label>
            <label className="f"><span>موبایل</span><input name="mobile" type="tel" inputMode="tel" dir="ltr" required autoComplete="tel" /></label>
          </>
        )}
        <NewPassword min={MIN_PASSWORD} />
        <button className="btn wide" type="submit">{who.kind === "new" ? "ساختن حساب" : "ورود به برنامه"}</button>
      </Act>
    </Door>
  );
}
