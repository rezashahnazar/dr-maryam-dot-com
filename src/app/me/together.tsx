"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ComponentProps } from "react";
import { Act as Plain, say, Sheet } from "@/app/clinic/ui/client";
import type { Offered } from "@/components/BookingForm";
import { PassOn } from "@/components/ShareSheet";
import { inviteWords } from "@/content/community";
import { offices, type OfficeId } from "@/content/practice";
import { faDigits, longDay, near } from "@/lib/days";
import type { Keeper, Ward } from "@/lib/families";
import { familyAnswer, familyAsk, familyEnd, inviteName, inviteNew, topicSet } from "./actions";
import { Book } from "./ui";

/** What changed here shows on the page at once, and what the clinic refused comes back. */
function Act(p: ComponentProps<typeof Plain>) { const router = useRouter(); return <Plain {...p} onDone={() => router.refresh()} />; }
/** An invitation in words that tell nothing about its owner. The name is on it only if they write one here. */
export function Invite({ link, as, member, thanks }: { link: string; as: string | null; member: boolean; thanks: string | null }) {
  const [n, setN] = useState(0), words = inviteWords[n]!;
  return (
    <div className="stack">
      <p className="soft">در این دعوت نوشته نمی‌شود که شما بیمار ما هستید. {member && "اگر دوستتان خودش اجازه بدهد، خبر آمدنش به شما می‌رسد"}{member && (thanks ? ` و ${thanks} تومان اعتبار می‌گیرید.` : ".")}</p>
      <PassOn poster={{ over: "یک نشانی خوب", title: words }} words={words} link={link} />
      <button type="button" className="text" onClick={() => setN((n + 1) % inviteWords.length)}>جمله‌ی دیگر</button>
      {member && <><Act action={inviteName} className="set" stay><input name="as" defaultValue={as ?? ""} maxLength={40} placeholder="نام شما روی دعوت (اختیاری)" aria-label="نام شما روی دعوت" autoComplete="off" /><button className="btn ghost" type="submit">ذخیره</button></Act>
        <Act action={inviteNew} stay><button className="text" type="submit">لینک تازه بساز و قبلی را ببند</button></Act></>}
    </div>
  );
}

/** Someone asks to look after this person's visits. It waits for one press, and a no is told to nobody. */
export const Asks = ({ list }: { list: Keeper[] }) => <>{list.filter((k) => k.asked).map((k, i) => (
  <section key={k.link} className="asks-me" id={i ? undefined : "asks"}><h2>{k.name} می‌خواهد نوبت‌های شما را بگیرد</h2><p className="soft">فقط روز و ساعت نوبت‌ها را می‌بیند و جابه‌جا می‌کند. پرونده، درمان و پرداخت‌ها دیده نمی‌شود. هر وقت بخواهید پایانش می‌دهید.</p>
    <div className="acts"><Act action={familyAnswer} now="gone"><input type="hidden" name="id" value={k.link} /><input type="hidden" name="yes" value="1" /><button className="btn wide" type="submit">موافقم</button></Act><Act action={familyAnswer} now="gone"><input type="hidden" name="id" value={k.link} /><button className="btn ghost wide" type="submit">نه</button></Act></div></section>
))}</>;
/** Those whose visits are in this person's hands: the next visit of each, and nothing more of them. */
export function Wards({ list, offers }: { list: Ward[]; offers: Offered | null }) {
  return (
    <section className="wards" id="family"><h2>نوبت‌های خانواده</h2>
      <ul>{list.map((w) => <li key={w.link}><div><b>{w.name}</b>{w.visits.length ? w.visits.map((v) => <a key={v.id} href={`/visit/${v.id}`}>{longDay(v.day)}{v.clock ? `، ${faDigits(v.clock)}` : "، منتظر تماس"}<small>مطب {offices[v.office].name}، {near(v.day)}</small></a>) : <small>نوبتی ندارد</small>}</div><Book offers={offers} office={w.office as OfficeId} member={w.id} label="گرفتن نوبت" title={`نوبت برای ${w.name}`} className="btn ghost small" /></li>)}</ul>
    </section>
  );
}
/** Who looks after whom, how to ask, and how to end it. */
export function Family({ keepers, wards }: { keepers: Keeper[]; wards: Ward[] }) {
  const on = keepers.filter((k) => !k.asked), ties = [...on.map((k) => ({ link: k.link, line: `نوبت‌های شما با ${k.name} است` })), ...wards.map((w) => ({ link: w.link, line: `نوبت‌های ${w.name} با شماست` }))];
  return (
    <div className="stack">
      {ties.length > 0 && <ul className="ties">{ties.map((t) => <li key={t.link}><span>{t.line}</span><Act action={familyEnd} now="gone"><input type="hidden" name="id" value={t.link} /><button className="text" type="submit">پایان</button></Act></li>)}</ul>}
      <Sheet label="گرفتن نوبت‌های یک نفر دیگر" title="نوبت‌های خانواده" className="btn ghost wide">
        <p>برای مادر، پدر یا همسرتان. درخواست به صفحه و ایمیل خودش می‌رود و تا موافقت نکند چیزی نمی‌بینید.</p>
        <Act action={familyAsk} className="stack"><label className="f"><span>نام و نام خانوادگی او</span><input name="name" required maxLength={80} autoComplete="off" /></label><label className="f"><span>موبایلی که در مطب داده</span><input name="mobile" type="tel" inputMode="tel" dir="ltr" required maxLength={20} autoComplete="off" /></label><button className="btn wide" type="submit">فرستادن درخواست</button></Act>
        <p className="soft">برای کودک زیر ۱۸ سال، در مطب بگویید تا همان‌جا وصل شود.</p>
      </Sheet>
    </div>
  );
}
/** Subjects to hear about. Each holds at once. */
export function Topics({ all, on: first }: { all: [string, string][]; on: string[] }) {
  const [on, setOn] = useState(first), [, go] = useTransition();
  const flip = (t: string) => { const to = !on.includes(t), was = on; setOn(to ? [...on, t] : on.filter((x) => x !== t)); go(async () => { const r = await topicSet(t, to).catch(() => ({ error: "ذخیره نشد. دوباره امتحان کنید." })); if (r.error) { setOn(was); say(r.error); } }); };
  return <div><p className="soft">نوشته‌ی تازه درباره‌ی این‌ها را با ایمیل بفرستید، ماهی دو نامه و نه بیشتر:</p><div className="topic-picks" role="group" aria-label="موضوع‌ها">{all.map(([t, name]) => <button key={t} type="button" aria-pressed={on.includes(t)} onClick={() => flip(t)}>{name}</button>)}</div></div>;
}
