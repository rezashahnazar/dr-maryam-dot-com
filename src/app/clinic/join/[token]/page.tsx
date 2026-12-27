import { hasDb, pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { invited, MIN_PASSWORD, roleName } from "@/lib/staff";
import { accept } from "../../actions";
import { Act } from "../../ui/client";
import { Door } from "../../ui/door";

export default async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, who = hasDb() && !demo() ? await invited(pool(), token) : undefined;
  if (!who) return <Door title="این لینک دیگر باز نمی‌شود"><p>هر لینک دعوت یک بار و تا دو روز کار می‌کند. یک لینک تازه بخواهید.</p></Door>;
  return (
    <Door title={who.name}>
      <p>{roleName[who.role]}. یک رمز انتخاب کنید که جای دیگری استفاده نکرده‌اید.</p>
      <Act action={accept} className="stack">
        <input type="hidden" name="token" value={token} />
        <label className="f"><span>رمز، دست‌کم ۱۰ نویسه</span><input name="password" type="password" dir="ltr" required minLength={MIN_PASSWORD} autoComplete="new-password" /></label>
        <label className="f"><span>دوباره</span><input name="again" type="password" dir="ltr" required autoComplete="new-password" /></label>
        <button className="btn wide" type="submit">ورود به برنامه</button>
      </Act>
    </Door>
  );
}
