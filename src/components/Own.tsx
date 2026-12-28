import { AiMark } from "@/app/clinic/ui/mark";
import { Face } from "@/app/clinic/ui/cardface";
import { front } from "@/lib/cardface";
import { clubRules } from "@/lib/club";
import { addDays, faDigits, longDay, nextOpen, shortDay, today } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { stageOf } from "@/lib/guide";
import { clinicalOn } from "@/lib/mode";
import { Path, type Moment } from "./Path";

const Tick = () => <svg className="tk" viewBox="0 0 16 16" width="14" height="14"><path d="M3 8.6l3.3 3.2L13 4.8" /></svg>;
/** What a patient's own page does for them, before and after a visit. Only the parts that are switched on are shown. */
export async function Own() {
  if (!clinicalOn() || !hasDb()) return null;
  const db = pool(), [club, stage] = await Promise.all([clubRules(db).then((r) => r.on, () => false), stageOf(db).catch(() => "off")]);
  const visit = nextOpen("karaj", addDays(today(), 4)), before = addDays(today(), -9);
  const moments: Moment[] = [
    { id: "before", title: "پیش از آمدن", text: "چند پرسش کوتاه را از خانه جواب می‌دهید و پزشک پیش از دیدنتان آن‌ها را می‌خواند.",
      scene: <><small>پیش از ویزیت</small><dl className="qs">{[["باردار یا شیرده هستید؟", 0], ["به دارویی حساسیت دارید؟", 1], ["قبلاً فیلر یا بوتاکس داشته‌اید؟", 1]].map(([t, yes], i) => <div key={i}><dt>{t}</dt><dd><span className={yes ? "" : "pick"} style={{ ["--n" as string]: i }}>خیر</span><span className={yes ? "pick" : ""} style={{ ["--n" as string]: i }}>بله</span></dd></div>)}</dl><p className="got" style={{ ["--n" as string]: 4 }}><Tick />به دست پزشک رسید</p></> },
    { id: "day", title: "روز نوبت", text: "ساعت، مسیر و یادآوری یک جاست. اگر نشد بیایید، همان‌جا جابه‌جا یا لغوش می‌کنید.",
      scene: <><small>نوبت بعدی</small><p className="big">{longDay(visit)}، <bdi dir="ltr">{faDigits("15:20")}</bdi></p><p>مطب کرج</p><p className="two"><span className="do">مسیریابی</span><span>تغییر یا لغو</span></p></> },
    { id: "plan", title: "بعد از درمان", text: stage === "patients" ? "برنامه‌ی خودتان با امضای پزشک. هر خط می‌داند تا کی است، و سؤال‌هایتان از روی همان جواب می‌گیرد." : "برنامه‌ی مراقبت خودتان، با امضای پزشک. هر خط می‌داند تا کی است و سر وقت خط می‌خورد.",
      scene: <><small>برنامه‌ی شما</small><ul className="plan">{([["چهار ساعت دراز نکشید.", "تمام شد", 1], ["تا فردا ورزش نکنید.", "تا آخر فردا", 0.45], ["تا یک هفته سونا نروید.", "تا آخر یکشنبه", 0.12]] as const).map(([t, w, p], i) => <li key={t} className={p === 1 ? "over" : ""} style={{ ["--n" as string]: i }}>{p === 1 ? <Tick /> : <i className="ring" style={{ ["--p" as string]: p }} />}<span>{t}<small>{w}</small></span></li>)}</ul>{stage === "patients" && <><p className="mine" style={{ ["--n" as string]: 4 }}>تا کی ورزش نکنم؟</p><p className="made" style={{ ["--n" as string]: 7 }}><AiMark quiet />تا فردا. این در برنامه‌ی شما نوشته شده است.</p></>}</> },
    { id: "after", title: "چند روز بعد", text: "هر سؤال یا نگرانی را همان‌جا می‌نویسید. اگر علامتی نباید منتظر بماند، بی‌درنگ به پزشک خبر می‌رسد.",
      scene: <><small>حالتان چطور است؟</small><ul className="feel">{["خوبم", "سؤالی دارم", "یکی از این علامت‌ها را دارم"].map((t, i) => <li key={t} className={i === 1 ? "pick" : ""} style={{ ["--n" as string]: 1 }}>{t}</li>)}</ul><p className="mine" style={{ ["--n" as string]: 3 }}>می‌توانم امشب آرایش کنم؟</p><p className="got" style={{ ["--n" as string]: 5 }}><Tick />به مطب رسید</p></> },
    { id: "record", title: "پرونده‌ی درمان", text: "چه تزریق شد، چه مقدار، کجا، و سری ساخت و کد اصالت محصول. همیشه در دست خودتان.",
      scene: <><small>درمان‌های من</small><p className="big">فیلر لب</p><dl className="rec">{[["تاریخ", shortDay(before)], ["مقدار", "۱ سی‌سی"], ["سری ساخت", "24K118"], ["کد اصالت", "8841 2067 3395"]].map(([k, v], i) => <div key={k} style={{ ["--n" as string]: i }}><dt>{k}</dt><dd><bdi dir={i > 1 ? "ltr" : undefined}>{v}</bdi></dd></div>)}</dl></> },
    ...(club ? [{ id: "club", title: "باشگاه", text: "بخشی از هر پرداخت اعتبار می‌شود، برای همین‌جا. کارت و اعتبارتان همیشه همراهتان است.",
      scene: <><div className="cardy"><Face shapes={front("wine")} label="" /></div><p className="sum"><small>اعتبار شما</small><b>۲۴۰٬۰۰۰</b><i>تومان</i></p></> }] : []),
  ];
  return (
    <section className="own" aria-labelledby="oq">
      <div className="wrap">
        <div className="t-head"><div><h2 id="oq">صفحه‌ی خودتان، پیش و بعد از هر ویزیت</h2><p>با همان شماره‌ای که نوبت گرفته‌اید وارد می‌شوید.</p></div><a className="btn quiet" href="/me">صفحه‌ی من</a></div>
        <Path moments={moments} />
      </div>
    </section>
  );
}
