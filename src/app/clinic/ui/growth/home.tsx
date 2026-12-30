import { Roll } from "@/client/roll";
import { offices } from "@/content/practice";
import { clubNumbers, clubRules } from "@/lib/club";
import { faDigits, longDay, monthName, persianParts, today } from "@/lib/days";
import { one, pool } from "@/lib/db";
import { fullness, openings, QUIET } from "@/lib/fill";
import { brought, monthsNow, spans, stopped, week } from "@/lib/growth";
import { journeys } from "@/lib/campaigns";
import { senses } from "@/lib/patient-sense";
import { reviewRules } from "@/lib/reviews";
import { sourceRows } from "@/lib/sources";
import type { Staff } from "@/lib/staff";
import { Key } from "../money/home";
import { Empty, money, Panel } from "../parts";

const n = (x: number) => faDigits(x), at = "/clinic/growth";
/** How much more or less than the same days of last month, in numbers of people: a percentage of nine is not one. */
const Against = ({ now, was }: { now: number; was: number }) => (now === was ? <i>مثل ماه پیش</i> : <i className={now < was ? "less" : "more-than"}>{n(Math.abs(now - was))} {now < was ? "کمتر" : "بیشتر"}</i>);
export const effect = (x: number | null) => (x === null ? "هنوز زود است" : x > 0 ? `${n(x)} ویزیت بیشتر` : "اثری دیده نشد");

/** Her questions in the order she asks them: what to do, who came, from where, how full the next days are, what the letters brought. */
export async function GrowthHome({ s }: { s: Staff }) {
  const db = pool(), now = today(), all = await senses(db, now), span = spans(now).now;
  const [open, js, months, from, days, got, off, club, reviews, asked] = await Promise.all([openings(db, s, new Date(), all), journeys(db), monthsNow(db, now), sourceRows(db, span, all), fullness(db, s.offices, now, 14), brought(db), stopped(db), clubRules(db).then((r) => (r.on ? clubNumbers(db, now) : null)), reviewRules(db),
    one<{ n: number }>(db, "select count(*)::int as n from clinic.patients where review_asked_at > now() - interval '30 days'")]);
  const todo = await week(db, s, { all, open, journeys: js }, now), most = Math.max(1, ...from.map((r) => r.came)), known = days.filter((d) => d.full !== null), full = known.length ? Math.round(known.reduce((a, d) => a + d.full!, 0) / known.length) : null, fillable = new Set(open.filter((o) => o.people.length).map((o) => `${o.office}.${o.day}`));
  const share = ([came, of]: [number, number]) => (of < 5 ? null : Math.round((came / of) * 100)), back = club && share(club.back), rest = club && share(club.backRest);
  return (
    <>
      {off && <p className="notice">همه‌ی ایمیل‌های خبر و پیشنهاد متوقف است.<a href={`${at}?view=control`}>کنترل</a></p>}
      <Panel guide="growth-week" title="این هفته" className="flush week">
        {todo.length ? <ol className="todo">{todo.map((t, i) => <li key={t.key}><a href={t.href}><span><b>{t.title}</b><small>{t.detail}</small></span><em className={i ? "btn ghost small" : "btn small"}>{t.label}</em></a></li>)}</ol> : <Empty>کاری منتظر نیست. با ثبت ویزیت‌ها، مهم‌ترین کار هر هفته اینجا می‌آید.</Empty>}
      </Panel>
      <nav className="strip" aria-label="این ماه در یک نگاه" data-guide="growth-now">
        <a href={`${at}?view=people&of=new.${span.from}.${span.to}`} title={`همین روزهای ماه پیش: ${n(months.freshBefore)}`}><small>بیمار تازه، {monthName(span.from).split(" ")[0]}</small><b><Roll>{n(months.fresh)}</Roll><Against now={months.fresh} was={months.freshBefore} /></b></a>
        <a href={`${at}?view=people&of=back.${span.from}.${span.to}`} title={`همین روزهای ماه پیش: ${n(months.backBefore)}`}><small>برگشته‌اند</small><b><Roll>{n(months.back)}</Roll><Against now={months.back} was={months.backBefore} /></b></a>
        <a href={`${at}?view=fill`}><small>پر بودن دو هفته</small><b>{full === null ? "نامشخص" : `${n(full)}٪`}</b></a>
        <a href={`${at}?view=letters`} title={`از ${n(got.all.sent)} نفری که ایمیل گرفتند`}><small>بعد از ایمیل آمدند</small><b><Roll>{n(got.all.came)}</Roll><i>از {n(got.all.sent)}</i></b></a>
      </nav>
      <div className="two even">
        <Panel guide="growth-from" title="بیماران تازه از کجا آمدند" side={<a href={`${at}?view=sources`}>بیشتر</a>}>
          {from.some((r) => r.came) ? <ul className="hbars">{from.filter((r) => r.came).map((r) => <li key={r.id} className={r.id === "unknown" ? "unknown" : ""}><a href={`${at}?view=people&of=source.${r.id}.${span.from}.${span.to}`}><span>{r.name}</span><i aria-hidden="true"><i style={{ width: `${(r.came / most) * 100}%` }} /></i><b>{n(r.came)}</b></a></li>)}</ul> : <Empty>این ماه هنوز بیمار تازه‌ای نیامده است.</Empty>}
        </Panel>
        <Panel guide="growth-full" title="پر بودن دو هفته‌ی پیش رو، درصد" side={<Key of={s.offices} />}>
          {known.length ? <ol className="bars days-ahead">{known.map((d) => { const k = `${d.office}.${d.day}`, quiet = d.full! < QUIET && fillable.has(k); return <li key={k} className={quiet ? "quiet" : ""}><a href={quiet ? `${at}?view=fill#${k}` : `/clinic/calendar?day=${d.day}`} title={`${longDay(d.day)}، ${offices[d.office].name}: ${n(d.full!)}٪ پر، ${n(d.visits)} نوبت`} aria-label={`${longDay(d.day)}، ${offices[d.office].name}، ${n(d.full!)} درصد پر`}><b>{n(d.full!)}</b><i className={d.office} style={{ height: `${Math.max(2, d.full! * 0.7)}%` }} /><span>{n(persianParts(d.day)[2])}</span></a></li>; })}</ol> : <p className="hint">برای دیدن پر بودن روزها، ساعت کار را در تنظیمات بنویسید. <a className="text" href="/clinic/settings?view=hours">ساعت کار</a></p>}
        </Panel>
      </div>
      <div className="two even">
        <Panel guide="growth-letters" title="ایمیل‌ها چه آوردند" side={<a href={`${at}?view=letters`}>همه</a>} className="flush">
          {got.rows.length ? <ul className="brought">{got.rows.slice(0, 5).map((r) => <li key={r.key}><a href={r.href}><span><b>{r.name}</b><small>{n(r.result.sent)} ایمیل</small></span><span><b>{n(r.result.came)}</b><small>آمدند</small></span><small className={r.extra && r.extra > 0 ? "ok" : ""}>{effect(r.extra)}</small></a></li>)}</ul> : <Empty>هنوز ایمیلی نرفته است.</Empty>}
        </Panel>
        <Panel guide="growth-club" title="باشگاه و نظرها" className="flush">
          <ul className="lines">
            {club ? <><li><a href="/clinic/club"><b>{n(club.members)} عضو</b><small>{back === null ? "هنوز برای مقایسه کم است" : `${n(back!)}٪ به‌موقع برگشتند${rest === null ? "" : `، بقیه ${n(rest!)}٪`}`}</small></a></li><li><a href="/clinic/club"><b>{money(club.owed)}</b><small>اعتبار خرج‌نشده، تومان</small></a></li></> : <li><a href="/clinic/club?view=rules"><b>باشگاه بسته است</b><small>با باز کردنش هر پرداخت اعتبار می‌آورد</small></a></li>}
            <li><a href="/clinic/settings?view=mail"><b>{reviews.karaj || reviews.tehran ? `${n(asked!.n)} درخواست نظر` : "درخواست نظر خاموش است"}</b><small>{reviews.karaj || reviews.tehran ? "در سی روز گذشته، با یک متن برای همه" : "لینک صفحه‌ی مطب در گوگل را بگذارید"}</small></a></li>
          </ul>
        </Panel>
      </div>
    </>
  );
}
