import lockup from "@/assets/brand/lockup-header-burgundy.svg";
import { Suspense } from "react";
import { may } from "@/lib/ai";
import { pool, one } from "@/lib/db";
import { clinicalOn, demo } from "@/lib/mode";
import { voiceOn } from "@/lib/model";
import { toldStaff } from "@/lib/notice-room";
import { firstSteps, guidesFor, nextFor, shownTo } from "@/lib/guides";
import { roleName } from "@/lib/staff";
import { placesFor } from "@/content/sections";
import { Glides } from "@/client/glide";
import { pretend } from "../actions";
import { logout } from "../door";
import { need } from "../session";
import { Keeper } from "../ui/device";
import { Bell } from "../ui/bell";
import { GuideButton, GuideRoot } from "../ui/guide";
import { Jump } from "../ui/jump";
import { Live } from "../ui/live";
import { Nav } from "../ui/nav";
import { PayHost } from "../ui/pay";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await need();
  const n = (await one<{ asks: number; msgs: number }>(pool(), `select (select count(*) from clinic.visits where status = 'new' and office = any($1) and day >= (now() at time zone 'Asia/Tehran')::date - 7)::int as asks,
    (select count(*) from clinic.messages where status = 'open' and (office is null or office = any($1)) and need = $2)::int as msgs`, [s.offices, s.role === "doctor" ? "doctor" : "assistant"]))!;
  const [guides, first, shown, say, up, told] = await Promise.all([guidesFor(pool(), s), firstSteps(pool(), s), shownTo(pool(), s), may(pool(), "assistant"), nextFor(pool(), s, {}), toldStaff(pool(), s)]);
  return (
    <GuideRoot guides={guides} first={first} state={demo() ? {} : shown} remember={!demo()} welcome={!demo()} asks={Boolean(up.next)} name={s.name} role={s.role}>
      <Suspense><Live /></Suspense>
      <PayHost />
      <Glides />
      {demo() && (
        <form className="demo" action={pretend}>
          <p>نسخه‌ی نمایشی. بیماران، قیمت‌ها و مبلغ‌ها ساختگی‌اند و هر روز از نو شروع می‌شود. اطلاعات بیمار واقعی وارد نکنید.</p>
          <span>دیدن به‌عنوان:</span>
          {([["doctor", "پزشک"], ["assistant", "دستیار کرج"], ["tehran", "دستیار تهران"], ["admin", "مدیر سیستم"]] as const).map(([k, name]) => <button key={k} name="as" value={k} type="submit" aria-pressed={k === "doctor" ? s.role === "doctor" : k === "admin" ? s.role === "admin" : s.role === "assistant" && s.offices[0] === (k === "tehran" ? "tehran" : "karaj")}>{name}</button>)}
        </form>
      )}
      <div className="shell">
        <aside className="rail">
          <a className="mark" href="/clinic" aria-label="امروز"><img src={lockup.src} alt="دکتر مریم حاجی‌بابایی" width={199} height={40} /></a>
          <Jump places={placesFor(s.role)} ai={say} role={s.role} records={clinicalOn()} voice={say && voiceOn()} sample={demo() ? "امروز را برایم خلاصه کن" : undefined} />
          <Nav dot={{ "/clinic/calendar": n.asks, "/clinic/messages": n.msgs }} hide={s.role === "assistant" ? ["/clinic/content", "/clinic/campaigns"] : []} />
          <Suspense><Bell first={told} demo={demo()} /></Suspense>
          <GuideButton />
          <div className="self">
            <a href="/clinic/settings?view=device" aria-label={`حساب من، ${s.name}`}><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.500" /><circle cx="12" cy="10" r="2.800" /><path d="M6.800 18.200c1-2.400 2.900-3.600 5.200-3.600s4.200 1.200 5.200 3.600" /></svg><b>{s.name}</b><small>{roleName[s.role]}</small></a>
            {!demo() && <form action={logout}><button className="text" type="submit">خروج</button></form>}
          </div>
        </aside>
        <main className="main"><Keeper />{children}</main>
      </div>
    </GuideRoot>
  );
}
