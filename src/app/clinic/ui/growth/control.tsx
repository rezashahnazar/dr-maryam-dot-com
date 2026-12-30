import { campaignKind } from "@/content/campaigns";
import { journeys } from "@/lib/campaigns";
import { clubRules } from "@/lib/club";
import { faDigits } from "@/lib/days";
import { pool } from "@/lib/db";
import { deskMay, PER_TIME, REST } from "@/lib/fill";
import { practiceOf, viaOf } from "@/lib/notify";
import { reviewRules } from "@/lib/reviews";
import type { Staff } from "@/lib/staff";
import { newsCap } from "../../actions";
import { Act } from "../client";
import { SiteParts } from "../community/desk";
import { Panel } from "../parts";
import { Time } from "../time";
import { Flip } from "./client";

const n = (x: number) => faDigits(x);
/** What is on, how much is enough, who may do what, and the one switch that stops it all. */
export async function Control({ s }: { s: Staff }) {
  const db = pool(), [js, r, club, reviews, desk] = await Promise.all([journeys(db), practiceOf(db), clubRules(db), reviewRules(db), deskMay(db)]), on = !r.news.off;
  const Line = ({ name, side, href, state }: { name: string; side: string; href: string; state: boolean }) => <li className={state && on ? "on" : ""}><a href={href}><i aria-hidden="true" /><span><b>{name}</b>{side && <small>{side}</small>}</span><span /><em>{!state ? "خاموش" : on ? "روشن" : "متوقف"}</em></a></li>;
  return (<>
    <div className="two even">
      <div className="col">
        <section className="panel" data-guide="growth-stop"><div className="switch-line"><span><b>{on ? "ایمیل‌های خبر و پیشنهاد می‌روند" : "همه‌ی ایمیل‌های خبر و پیشنهاد متوقف است"}</b><small>با یک کلید، همه همان لحظه می‌ایستد و هر چه در راه است برمی‌گردد. تأیید نوبت، یادآوری و احوال‌پرسی به کار خودش ادامه می‌دهد.</small></span><Flip action="stop" on={on} label="ایمیل‌های خبر و پیشنهاد" /></div></section>
        <Panel guide="growth-on" title="چه چیزی روشن است" className="flush">
          <ul className="journeys">
            {js.map((j) => <Line key={j.kind} name={campaignKind(j.kind)!.name} side={j.inside ? `${n(j.inside)} نفر در راه` : ""} href={`/clinic/growth?view=letters&journey=${j.kind}`} state={j.row?.state === "on"} />)}
            <Line name="تولد و پایان اعتبار" side="از باشگاه، به اعضا" href="/clinic/club?view=rules" state={club.on && viaOf(r, "club.ending").length > 0} />
          </ul>
          <ul className="journeys apart"><li className={reviews.karaj || reviews.tehran ? "on" : ""}><a href="/clinic/settings?view=mail"><i aria-hidden="true" /><span><b>درخواست نظر</b><small>مراقبت است، نه پیشنهاد؛ با کلید بالا نمی‌ایستد</small></span><span /><em>{reviews.karaj || reviews.tehran ? "روشن" : "خاموش"}</em></a></li></ul>
        </Panel>
      </div>
      <div className="col">
        <Panel guide="growth-caps" title="اندازه و ساعت">
          <Act action={newsCap} className="stack" stay>
            <div className="cols"><label className="f"><span>حداکثر برای هر نفر</span><input name="news.max" inputMode="numeric" defaultValue={n(r.news.max)} required /></label><label className="f"><span>در چند روز</span><input name="news.days" inputMode="numeric" defaultValue={n(r.news.days)} required /></label></div>
            <div className="f"><span>فقط در این ساعت‌ها</span><div className="hours-pair"><Time name="news.from" value={r.news.from} required label="از" /><span>تا</span><Time name="news.to" value={r.news.to} required label="تا" /></div></div>
            <p className="hint">این سقف برای همه با هم است: کمپین، ایمیل خودکار، پیشنهاد وقت و باشگاه. ساعت سکوت گوشی‌ها در <a className="text" href="/clinic/settings?view=notices&tab=limits">همه‌ی خبرها</a> است.</p>
            <button className="btn ghost" type="submit">ذخیره</button>
          </Act>
        </Panel>
        <Panel guide="growth-who" title="چه کسی چه می‌کند">
          <ul className="plain who-may">
            <li><span>نوشتن و خاموش کردن</span><b>پزشک و مدیر</b></li><li><span>امضا و روشن کردن</span><b>فقط پزشک</b></li>
            <li><span>پیشنهاد وقت خالی<small>هر وقت به {n(PER_TIME)} نفر، هر نفر هر {n(REST)} روز یک بار</small></span><label className="check-end"><small>دستیارها هم</small><Flip action="desk" on={desk} label="دستیارها هم وقت خالی را پیشنهاد بدهند" /></label></li>
          </ul>
          <p className="hint">به کسی که سؤال بی‌جواب، علامت هشدار یا گفت‌وگوی بدهی دارد هیچ خبری نمی‌رود. {s.role === "doctor" ? "نام درمان در هیچ ایمیلی نمی‌آید." : ""}</p>
        </Panel>
      </div>
    </div>
    <SiteParts stopped={!on} />
  </>);
}
