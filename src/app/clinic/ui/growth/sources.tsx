import { bySlug, treatments } from "@/content/treatments";
import { addDays, addPersianMonths, faDigits, persianMonth, shortDay, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { channels, links } from "@/lib/inbox";
import { ORIGIN } from "@/lib/origin";
import { senses } from "@/lib/patient-sense";
import { cohorts, counted, funnel, linkAgain, pagesRead, sourceRows } from "@/lib/sources";
import type { Staff } from "@/lib/staff";
import { linkNew, linkSet } from "../../actions";
import { Act, Copy, Sheet } from "../client";
import { short } from "../money/home";
import { Empty, Hidden, money, Panel } from "../parts";

const n = (x: number) => faDigits(x), at = "/clinic/growth?view=sources";
const stretches = [["month", "این ماه"], ["season", "سه ماه"], ["year", "یک سال"]] as const;
export const NewLink = () => (
  <Sheet label="لینک تازه برای ریل" title="لینک تازه" className="btn">
    <Act action={linkNew} className="stack">
      <label className="f"><span>عنوان ریل</span><input name="title" required maxLength={80} autoComplete="off" /></label>
      <label className="f"><span>نشانی کوتاه، انگلیسی</span><input name="slug" dir="ltr" required placeholder="lip-filler" maxLength={40} autoComplete="off" /></label>
      <div className="cols"><label className="f"><span>در کدام شبکه</span><select name="channel">{(["instagram", "telegram", "bale", "whatsapp"] as const).map((c) => <option key={c} value={c}>{channels[c]}</option>)}</select></label><label className="f"><span>صفحه‌ی مقصد</span><select name="target"><option value="/">صفحه‌ی اصلی</option><option value="/book">رزرو نوبت</option><option value="/prices">قیمت‌ها</option>{treatments.map((t) => <option key={t.slug} value={`/treatments/${t.slug}`}>{t.name}</option>)}</select></label></div>
      <button className="btn wide" type="submit">ساختن لینک</button>
    </Act>
  </Sheet>
);
const pageName = (p: string) => ({ "/": "صفحه‌ی اصلی", "/book": "رزرو نوبت", "/prices": "قیمت‌ها", "/treatments": "درمان‌ها", "/before-after": "قبل و بعد", "/read": "نوشته‌ها", "/privacy": "حریم خصوصی", "/offices/karaj": "مطب کرج", "/offices/tehran": "مطب تهران" })[p] ?? bySlug(p.replace("/treatments/", ""))?.name ?? p;

/** From the first look at the site to the second visit, for each way people come, and for each reel. */
export async function Sources({ s, over }: { s: Staff; over?: string }) {
  const db = pool(), now = today(), [first] = persianMonth(now), kind = stretches.some(([k]) => k === over) ? over! : "season", span = { from: kind === "month" ? first : kind === "season" ? addDays(now, -90) : addPersianMonths(first, -12), to: now };
  const all = await senses(db, now), [rows, way, months, reels, back, pages, since] = await Promise.all([sourceRows(db, span, all), funnel(db, span), cohorts(db, 15, now).then((l) => l.filter((m) => m.n && m.back.some((b) => b.n !== null)).slice(-12)), links(db), linkAgain(db), pagesRead(db, span, 6), counted(db)]);
  const friends = all.filter((x) => x.friends > 0).sort((a, b) => b.friends - a.friends).slice(0, 8), top = Math.max(1, way[0]!.n), said = { visit: "به سایت آمدند", open: "رزرو را باز کردند", time: "ساعت انتخاب کردند", sent: "درخواست فرستادند" };
  return (
    <>
      <nav className="tabs over" aria-label="بازه">{stretches.map(([k, name]) => <a key={k} href={`${at}&over=${k}`} aria-current={k === kind ? "page" : undefined}>{name}</a>)}</nav>
      <Panel guide="growth-sources" title="هر راه به کجا رسید" className="flush">
        {rows.length ? (
          <div className="origins" role="table">
            <p role="row"><span role="columnheader">چطور آشنا شدند</span><b role="columnheader" title="بازدید سایت">دیدند</b><b role="columnheader" title="درخواست نوبت از سایت">نوبت خواستند</b><b role="columnheader" title="اولین ویزیت در همین بازه">آمدند</b><b role="columnheader">دوباره آمدند</b><b role="columnheader" title="در یک سال گذشته، تومان">پرداخت</b></p>
            {rows.map((r) => <a key={r.id} role="row" href={`/clinic/growth?view=people&of=source.${r.id}.${span.from}.${span.to}`} className={r.id === "unknown" ? "unknown" : ""}><span role="cell">{r.name}</span><b role="cell" data-name="دیدند">{r.seen ? n(r.seen) : ""}</b><b role="cell" data-name="نوبت خواستند">{r.asked ? n(r.asked) : ""}</b><b role="cell" data-name="آمدند" className="main-n">{n(r.came)}</b><b role="cell" data-name="دوباره">{r.again ? n(r.again) : ""}</b><b role="cell" data-name="پرداخت">{r.paid ? short(r.paid) : ""}</b></a>)}
          </div>
        ) : <Empty>با اولین ویزیت‌ها این جدول پر می‌شود.</Empty>}
      </Panel>
      <div className="two even">
        <Panel guide="growth-return" title="چه کسانی دوباره آمدند" side={<span>از هر ماه اولین ویزیت</span>}>
          {months.length ? <table className="cohorts"><thead><tr><th>ماه</th><th>نفر</th><th>تا ۳ ماه</th><th>تا ۶ ماه</th><th>تا ۱۲ ماه</th></tr></thead><tbody>{months.map((m) => <tr key={m.first}><th scope="row"><a href={`/clinic/growth?view=people&of=month.${m.first}`}>{m.name}</a></th><td>{n(m.n)}</td>{m.back.map((b) => <td key={b.months} className={b.n === null ? "soon" : ""} style={b.n !== null && m.n ? ({ "--share": `${Math.round((b.n / m.n) * 100)}%` } as React.CSSProperties) : undefined} title={b.n === null ? "هنوز زمانش نرسیده" : `${n(b.n)} از ${n(m.n)} نفر`}>{b.n === null ? "" : m.n ? `${n(Math.round((b.n / m.n) * 100))}٪` : ""}</td>)}</tr>)}</tbody></table> : <p className="hint">سه ماه بعد از اولین ویزیت‌ها، اولین ردیف اینجا می‌آید.</p>}
        </Panel>
        <div className="col">
          <Panel guide="growth-site" title="راه نوبت در سایت">
            {way[0]!.n ? <ul className="hbars">{way.map((w) => <li key={w.step}><p><span>{said[w.step]}</span><i aria-hidden="true"><i style={{ width: `${(w.n / top) * 100}%` }} /></i><b>{n(w.n)}</b></p></li>)}</ul> : <p className="hint">{since ? "در این بازه بازدیدی شمرده نشده است." : "شمارش بازدیدها از همین نسخه شروع می‌شود. فقط جمع هر روز است، نه چیزی از کسی."}</p>}
            {pages.length > 0 && <details className="more"><summary>صفحه‌هایی که بیشتر خوانده شد</summary><ul className="plain">{pages.map((p) => <li key={p.page}><span>{pageName(p.page)}</span><b>{n(p.n)}</b></li>)}</ul></details>}
            {since && since > span.from && <p className="hint">شمارش سایت از {shortDay(since)} است.</p>}
          </Panel>
          {friends.length > 0 && <Panel title="با دعوت چه کسی" className="flush"><ul className="lines">{friends.map((x) => <li key={x.id}><a href={`/clinic/patients/${x.id}`}><b>{x.name}</b></a><span>{n(x.friends)} نفر</span></li>)}</ul></Panel>}
        </div>
      </div>
      <Panel guide="growth-reels" title="هر ریل به کجا رسید" className="flush">
        {reels.length ? (
          <ul className="reach">{reels.map((l) => (
            <li key={l.id} className={l.active ? "" : "void"}>
              <div className="who"><b>{l.title}</b><small><bdi dir="ltr">{ORIGIN.replace("https://www.", "")}/r/{l.slug}</bdi></small></div>
              <dl><div><dt>باز شد</dt><dd>{n(l.opens)}</dd></div><div><dt>نوبت خواست</dt><dd>{n(l.asked)}</dd></div><div><dt>آمد</dt><dd>{n(l.came)}</dd></div><div><dt>دوباره آمد</dt><dd>{n(back.get(l.id) ?? 0)}</dd></div>{s.role !== "assistant" && <div><dt>پرداخت</dt><dd>{money(l.toman)}</dd></div>}</dl>
              <div className="do"><Copy text={`${ORIGIN}/r/${l.slug}`} className="btn ghost small">کپی لینک</Copy><Act action={linkSet}><Hidden id={l.id} on={l.active ? "no" : "yes"} /><button className="text" type="submit">{l.active ? "خاموش" : "روشن"}</button></Act></div>
            </li>
          ))}</ul>
        ) : <Empty>برای هر ریل یک لینک کوتاه بسازید و در استوری یا پروفایل بگذارید تا ببینید چند نفر واقعاً به مطب رسیدند.</Empty>}
      </Panel>
    </>
  );
}
