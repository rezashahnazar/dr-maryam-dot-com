/** What the desk does with gifts and families, and the switches of every part. */
import { designs } from "@/content/club";
import { partIds, parts as named, type Part } from "@/content/community";
import { offices, type OfficeId } from "@/content/practice";
import { clubRules } from "@/lib/club";
import { openParts } from "@/lib/community";
import { addDays, dayDate, faDigits, longDay, today, when } from "@/lib/days";
import { pool } from "@/lib/db";
import type { Tie } from "@/lib/families";
import { followerCounts } from "@/lib/follow";
import { giftsList, type Gift } from "@/lib/gifts";
import { mailOn } from "@/lib/mail";
import { clinicalOn, demo } from "@/lib/mode";
import { ORIGIN } from "@/lib/origin";
import { openWays, wayName } from "@/lib/posts";
import { waitingQuestions } from "@/lib/questions";
import type { Staff } from "@/lib/staff";
import { familyOff, familyOn, giftDrop, giftPaid, giftSell } from "../../community-actions";
import { Act, Copy, Sheet, Toman } from "../client";
import { Flip } from "../growth/client";
import { Empty, Hidden, money, Panel, Phone } from "../parts";

const Method = () => <div className="seg">{([["pos", "کارت‌خوان"], ["card", "کارت به کارت"], ["cash", "نقد"]] as const).map(([k, name], i) => <label key={k}><input type="radio" name="method" value={k} defaultChecked={!i} /><span>{name}</span></label>)}</div>;
const Office = ({ mine }: { mine: readonly OfficeId[] }) => (mine.length === 1 ? <Hidden office={mine[0]} /> : <label className="f"><span>مطب</span><select name="office">{mine.map((o) => <option key={o} value={o}>{offices[o].name}</option>)}</select></label>);
export function GiftNew({ s }: { s: Staff }) {
  const now = today();
  return (
    <Sheet label="هدیه‌ی تازه" title="هدیه‌ی تازه" className="btn">
      <Act action={giftSell} className="stack" stay>
        <div className="f"><span>مبلغ</span><Toman name="toman" required label="مبلغ" /></div>
        <div className="cols"><label className="f"><span>برای</span><input name="for_name" required maxLength={60} autoComplete="off" /></label><label className="f"><span>از طرف</span><input name="from_name" maxLength={60} autoComplete="off" /></label></div>
        <label className="f"><span>یک جمله (اختیاری)</span><textarea name="words" rows={2} maxLength={300} /></label>
        <div className="cols"><label className="f"><span>باز شود</span><select name="send_on">{Array.from({ length: 46 }, (_, i) => { const d = addDays(now, i); return <option key={d} value={d}>{i ? longDay(d) : "همین حالا"}</option>; })}</select></label><label className="f"><span>طرح</span><select name="design">{designs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label></div>
        <label className="f"><span>ایمیل گیرنده (اختیاری)</span><input name="to_email" type="email" dir="ltr" maxLength={120} autoComplete="off" /></label>
        <h3>خریدار</h3>
        <div className="cols"><label className="f"><span>نام و نام خانوادگی</span><input name="buyer_name" required maxLength={80} autoComplete="off" /></label><label className="f"><span>موبایل</span><input name="buyer_mobile" type="tel" inputMode="tel" dir="ltr" required maxLength={20} autoComplete="off" /></label></div>
        <Office mine={s.offices} /><Method />
        <button className="btn wide" type="submit">پول گرفته شد، هدیه ساخته شود</button>
      </Act>
    </Sheet>
  );
}
const days = (g: Gift) => (g.send_on <= today() ? "باز است" : `${dayDate(g.send_on)} باز می‌شود`);
export async function Gifts({ s }: { s: Staff }) {
  const db = pool(), [list, parts, rules] = await Promise.all([giftsList(db, s), openParts(db), clubRules(db)]), wait = list.filter((g) => g.state === "asked"), done = list.filter((g) => g.state === "paid" && g.card !== "blank");
  return (
    <>
      {parts.gifts && !rules.on && <p className="notice">هدیه به شکل اعتبار باشگاه خرج می‌شود. تا باشگاه باز نشود، پرداختی ثبت نمی‌شود.</p>}
      <div className="two">
        <Panel guide="gifts-wait" title="منتظر پرداخت" className="flush">
          {wait.length ? <ul className="gift-rows">{wait.map((g) => (
            <li key={g.id}><div><b>{g.buyer_name}</b><small>برای {g.for_name}، {when(g.created_at)}</small></div><strong>{money(g.toman)}</strong>
              <div className="do"><Phone mobile={g.buyer_mobile} />
                <Sheet label="پرداخت شد" title={`هدیه‌ی ${g.buyer_name}`} className="btn small"><dl className="kv"><div><dt>مبلغ</dt><dd>{money(g.toman)} تومان</dd></div><div><dt>برای</dt><dd>{g.for_name}</dd></div><div><dt>باز شود</dt><dd>{g.send_on <= today() ? "همین حالا" : longDay(g.send_on)}</dd></div>{g.words && <div><dt>جمله</dt><dd>{g.words}</dd></div>}</dl><Act action={giftPaid} className="stack"><Hidden id={g.id} /><Office mine={s.offices} /><Method /><button className="btn wide" type="submit">ثبت پرداخت</button></Act></Sheet>
                <Act action={giftDrop} now="gone"><Hidden id={g.id} /><button className="text" type="submit">نمی‌خواهد</button></Act></div></li>
          ))}</ul> : <Empty>{parts.gifts ? "درخواستی منتظر پرداخت نیست. هر درخواست سایت اینجا می‌آید و تا دو هفته می‌ماند." : <>هدیه از راه دور خاموش است.{s.role !== "assistant" && <> در <a href="/clinic/growth?view=control">کنترل</a> روشن می‌شود.</>}</>}</Empty>}
        </Panel>
        <Panel guide="gifts-done" title="پرداخت‌شده" className="flush">
          {done.length ? <ul className="gift-rows">{done.map((g) => <li key={g.id}><div><b>{g.buyer_name}</b><small>برای {g.for_name}، {days(g)}{g.office && `، ${offices[g.office].name}`}</small></div><strong>{money(g.toman)}</strong><div className="do"><Copy text={`${ORIGIN}/gift/${g.own}`} className="btn ghost small">لینک خریدار</Copy></div></li>)}</ul> : <Empty>هر هدیه‌ای که پولش گرفته شود، با لینک خریدار اینجا می‌ماند.</Empty>}
        </Panel>
      </div>
    </>
  );
}

/** On a patient's own record: whose visits they look after, and who looks after theirs. A parent is joined to a child here, never to an adult. */
export function FamilyPart({ id, ties, child, offered }: { id: string; ties: Tie[]; child: boolean; offered: boolean }) {
  return (
    <>
      {ties.length > 0 ? <ul className="plain">{ties.map((t) => <li key={t.link}><span><a href={`/clinic/patients/${t.id}`}>{t.name}</a><small>{t.asked ? "منتظر جواب خود او" : t.as === "keeper" ? "نوبت‌های این بیمار را می‌گیرد" : t.kind === "child" ? "فرزند، نوبت‌هایش با این بیمار است" : "نوبت‌هایش با این بیمار است"}</small></span><Act action={familyOff} now="gone"><Hidden id={t.link} /><button className="text" type="submit">پایان</button></Act></li>)}</ul> : !child && <p className="hint">بزرگسال خودش در صفحه‌ی خودش موافقت می‌کند.</p>}
      {child && offered && !ties.some((t) => t.as === "keeper") && <Sheet label="وصل کردن به پدر یا مادر" title="نوبت‌ها با پدر یا مادر" className="btn ghost small"><p className="hint">پدر یا مادر باید پیش شما باشد. از صفحه‌ی خودش فقط نوبت‌های کودک را می‌بیند، نه پرونده. در ۱۸ سالگی خودش پایان می‌یابد.</p><Act action={familyOn} className="stack"><Hidden patient={id} /><label className="f"><span>موبایل پدر یا مادر، که در پرونده‌ی خودش هست</span><input name="mobile" type="tel" inputMode="tel" dir="ltr" required maxLength={20} autoComplete="off" /></label><label className="f"><span>نام او، اگر چند نفر با این شماره هستند</span><input name="name" maxLength={80} autoComplete="off" /></label><button className="btn wide" type="submit">وصل شود</button></Act></Sheet>}
    </>
  );
}

/** Every part of the site that people do together, each with its switch and the one thing it still needs. Stands in the control page of the room for growth, so what is on is read in one place. */
export async function SiteParts({ stopped }: { stopped: boolean }) {
  const db = pool(), [open, rules, ways, waiting, follows] = await Promise.all([openParts(db), clubRules(db), openWays(db), waitingQuestions(db), followerCounts(db)]), mail = mailOn() || demo(), n = follows.reduce((a, f) => a + f.n, 0);
  const beside: Partial<Record<Part, string>> = {
    ask: waiting ? `${faDigits(waiting)} پرسش منتظر پاسخ` : clinicalOn() ? "پرسش‌ها" : "ایمیل پرسنده گرفته نمی‌شود تا پرونده‌ی پزشکی روشن شود",
    topics: !mail ? "ایمیل هنوز وصل نیست" : open.topics && stopped ? "با کلید بالا متوقف است" : n ? `${faDigits(n)} دنبال‌کننده` : undefined,
    invite: !rules.on ? "باشگاه بسته است؛ دعوت بدون اعتبار می‌رود" : rules.friend.giver ? `اعتبار معرفی: ${money(rules.friend.giver)} تومان` : "اعتبار معرفی صفر است",
    gifts: rules.on ? "هدیه‌ها" : "اول باشگاه را باز کنید",
    reviews: "نوشتن یک پاسخ",
    posts: ways.length ? ways.map((w) => wayName[w]).join("، ") : "هنوز کانالی وصل نیست",
  };
  const page: Partial<Record<Part, string>> = { ask: "/clinic/growth?view=questions", posts: "/clinic/growth?view=posts", reviews: "/clinic/growth?view=reviews", gifts: "/clinic/club?view=gifts", invite: "/clinic/club?view=rules" };
  return (
    <Panel guide="community" title="پرسش، دعوت و هدیه" className="flush apart-top">
      <ul className="part-list">{partIds.map((p) => <li key={p}><span><b>{named[p].name}</b><small>{named[p].line}</small>{beside[p] && (page[p] ? <a className="text" href={page[p]}>{beside[p]}</a> : <em>{beside[p]}</em>)}</span><Flip action="part" on={open[p]} fields={{ part: p }} label={named[p].name} /></li>)}</ul>
    </Panel>
  );
}
