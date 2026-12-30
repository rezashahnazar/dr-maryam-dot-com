import { PartsView } from "../../ui/community/desk";
import { officeIds, offices, week, type OfficeId } from "@/content/practice";
import { may, settings } from "@/content/sections";
import { priceGroups } from "@/content/price-list";
import { bySlug, treatments } from "@/content/treatments";
import { aiOn, features, switchedOff, tally, type Feature } from "@/lib/ai";
import { faDigits, near, shortDay, today, when } from "@/lib/days";
import { many, pool } from "@/lib/db";
import { everyPair } from "@/lib/gallery";
import { lastExam, parts } from "@/lib/exam";
import { codesOn } from "@/lib/codes";
import { asked, guideChannels, stageOf, TRIAL, trial } from "@/lib/guide";
import { conflicts, hubs, isHub } from "@/lib/hub";
import { hubState } from "@/lib/hub-run";
import { channelsOf, connected, directs, hookUrl, isConnected, verifyToken } from "@/lib/inbound";
import { channels } from "@/lib/inbox";
import { clinicalOn, demo } from "@/lib/mode";
import { listNow } from "@/lib/pricebook";
import { markOf } from "@/lib/same";
import { faDate } from "@/lib/prices";
import { mailOn, mailTrouble, troubleSaid } from "@/lib/mail";
import { bookingRules, closuresFrom, hoursOf, hoursText, onlineOn } from "@/lib/schedule";
import { ORIGIN } from "@/lib/origin";
import { passkeysOf } from "@/lib/passkeys";
import { reviewRules } from "@/lib/reviews";
import { everyOfficeStaffed, invites, members, roleName } from "@/lib/staff";
import { agentAnswer, agentEnd, agentRecord, aiExam, aiSwitches, alertsSave, channelConnect, channelsSave, closureAdd, closureEnd, conflictOk, emailChange, guideMark, guideStage, hoursSave, hubEnd, hubNew, hubSync, inviteEnd, inviteMore, keyDrop, onlineSet, pairDrop, pricesSave, reviewsSave, staffActive, staffAgain, staffInvite, staffOffices } from "../../actions";
import { agentsOf, asksFor, recordOpen } from "@/lib/agents";
import { areasOf, toolOf } from "@/lib/tools";
import { MineView, RoomView } from "./notices";
import { need } from "../../session";
import { Act, Copy, Sheet, Toman } from "../../ui/client";
import { BackupMake, DeviceSetup } from "../../ui/device";
import { PairMaker } from "../../ui/gallery";
import { FinanceSettings } from "../../ui/money/settings";
import { Empty, Hidden, Panel, Phone, Top } from "../../ui/parts";
import { Time } from "../../ui/time";
import { AiMark } from "../../ui/mark";
import { PasskeyAdd } from "../../ui/passkey";
import { Trial } from "../../ui/trial";
import { Was } from "../../ui/was";

/** The test asks a model about sixty questions, six at a time. */
export const maxDuration = 300;

const did: Record<string, string> = {
  "patient.open": "پرونده را باز کرد", "patient.reason": "دلیل باز کردن پرونده را نوشت", "patient.add": "پرونده ساخت", "patient.edit": "مشخصات را تغییر داد", "treatment.add": "درمان ثبت کرد", "treatments.void": "درمان را خط زد", "notes.void": "یادداشت را خط زد",
  "photo.add": "عکس اضافه کرد", "photo.remove": "عکس را پاک کرد", "consent.given": "رضایت ثبت کرد", "consent.withdrawn": "پس گرفتن رضایت را ثبت کرد", "payment.add": "پرداخت ثبت کرد", "payments.void": "پرداخت را خط زد", "charges.void": "هزینه را خط زد", "expenses.void": "هزینه‌ی مطب را خط زد",
  "stock.in": "بسته به انبار اضافه کرد", "stock.waste": "دور ریختن ثبت کرد", "stock.count": "موجودی را اصلاح کرد", "product.add": "کالا تعریف کرد", "day.close": "حساب روز را بست", "payment.undo": "پرداختی را همان لحظه برگرداند", "payment.refund": "پول برگرداند", "payment.way": "روش پرداخت را اصلاح کرد", "discount.add": "تخفیف داد", "agreement.add": "قرار قسط گذاشت", "agreements.void": "قرار قسط را بست", "money.asked": "یادآوری پرداخت فرستاد", "money.move": "پول جابه‌جا کرد", "transfers.void": "جابه‌جایی پول را خط زد", "money.ask": "تأیید مالی خواست", "money.yes": "درخواست مالی را تأیید کرد", "money.no": "درخواست مالی را رد کرد", "expense.add": "هزینه ثبت کرد", "account.save": "حساب یا صندوق را تغییر داد", "finance.save": "تنظیمات حساب را تغییر داد", "receipt.mail": "رسید را ایمیل کرد", "receipt.names": "رسید با نام خدمات گرفت", "bank.import": "فایل بانک وارد کرد", "bank.aside": "ردیف‌های بی‌ربط بانک را کنار گذاشت", "import.add": "فایل وارد کرد", "import.undo": "فایل واردشده را برگرداند", "month.close": "ماه را بست", "month.send": "حساب ماه را برای حسابدار فرستاد", "money.export": "خروجی حساب گرفت", "paper.add": "عکس فاکتور گرفت", "stock.paid": "قیمت خرید سری را نوشت", "payments.fix": "پرداخت ماه بسته را اصلاح کرد", "charges.fix": "صورت‌حساب ماه بسته را اصلاح کرد", "expenses.fix": "هزینه‌ی ماه بسته را اصلاح کرد", "prices.save": "قیمت‌ها را ذخیره کرد", "staff.email": "ایمیلش را تأیید کرد", "staff.offices": "مطب‌های دستیار را تغییر داد", "online.on": "رزرو آنلاین را باز کرد", "online.off": "رزرو آنلاین را بست", "staff.reset": "رمزش را با کد عوض کرد", "staff.invite": "دعوت فرستاد", "staff.join": "حسابش را فعال کرد", "staff.first": "حساب اول را ساخت", "staff.on": "حساب را باز کرد", "staff.off": "حساب را بست",
  "plan.sign": "برنامه‌ی بیمار را امضا کرد", "ai.switch": "کارهای هوش مصنوعی را تغییر داد", "ai.exam": "از مدل آزمون گرفت", "passkey.add": "ورود با چهره یا اثر انگشت را روشن کرد", "passkey.drop": "یک دستگاه را از ورود با چهره برداشت", "reviews.save": "درخواست نظر را تغییر داد", "piece.post": "نوشته‌ای به کانال فرستاد",
  "piece.publish": "نوشته‌ای در سایت منتشر کرد", "piece.withdraw": "نوشته‌ای را از سایت برداشت", "followup.heard": "احوال بیمار را پرسید",
  "gallery.add": "قبل و بعد منتشر کرد", "gallery.withdraw": "قبل و بعد را از سایت برداشت", "guide.stage": "پاسخ به سؤال‌های سایت را تغییر داد", "inbox.connect": "پیام‌رسان وصل کرد", "hub.add": "برای رایانه‌ی مطب کلید ساخت", "hub.end": "دسترسی رایانه‌ی مطب را بست",
  "agent.did": "از دستیار هوشمند خواست", "agent.on": "دستیار هوشمند وصل کرد", "agent.off": "دستیار هوشمند را قطع کرد", "agent.record.on": "پرونده‌ی پزشکی را برای دستیار هوشمند باز کرد", "agent.record.off": "پرونده‌ی پزشکی را برای دستیار هوشمند بست", "campaign.new": "پیش‌نویس کمپین ساخت", "campaign.start": "کمپینی را امضا و روشن کرد", "campaign.stop": "کمپینی را بست", "club.join": "عضو باشگاه کرد", "club.leave": "عضویت را پایان داد", "club.card": "کارت باشگاه داد", "club.cards": "کارت سفارش داد", "club.lost": "کارت گم‌شده را بست", "club.gift": "اعتبار هدیه داد", "club.giftcard": "کارت هدیه فروخت", "club.giftused": "کارت هدیه را به اعتبار بیمار اضافه کرد", "club.rules": "قانون‌های باشگاه را تغییر داد",
  decide: "به پرسشی جواب داد", "decide.handled": "نکته‌ی پزشک را انجام داد", "facts.save": "مشخصات مطب را ذخیره کرد", "club.print": "فایل چاپ کارت گرفت", "link.on": "لینکی را روشن کرد", "link.off": "لینکی را خاموش کرد", "hours.save": "ساعت کار را تغییر داد", "closure.add": "تعطیلی ثبت کرد",
  "notices.save": "تنظیم خبرها را تغییر داد", "notices.again": "خبری را دوباره فرستاد", "checkin.reply": "به سؤال بیمار جواب داد",
  signin: "وارد شد", backup: "نسخه‌ی پشتیبان گرفت", "pass.make": "لینک صفحه‌ی بیمار ساخت", "pass.end": "صفحه‌ی بیمار را بست", "link.add": "لینک ساخت", "obligation.done": "سررسید را انجام داد", "return.done": "پیگیری را بست", "return.dropped": "پیگیری را کنار گذاشت", "return.later": "پیگیری را عقب انداخت", "checkin.seen": "به خبر بیمار رسیدگی کرد",
};

export default async function Settings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await need(), q = await searchParams, db = pool(), boss = s.role !== "assistant";
  const menu = settings.map((g) => ({ ...g, items: g.items.filter((x) => may(x, s.role)) })).filter((g) => g.items.length), all = menu.flatMap((g) => g.items);
  const { id: view, name: title } = all.find((x) => x.id === q.view) ?? all[0]!;
  const links = menu.map((g) => <div key={g.group}><small>{g.group}</small>{g.items.map((x) => <a key={x.id} href={`/clinic/settings?view=${x.id}`} aria-current={x.id === view ? "page" : undefined}>{x.name}</a>)}</div>);
  return (
    <>
      <Top title="تنظیمات">{q.back === "start" && <a className="btn ghost" href="/clinic/start">بازگشت به پرسش‌ها</a>}</Top>
      <div className="settings">
        <nav className="menu wide-only" aria-label="تنظیمات">{links}</nav>
        <details className="menu narrow-only"><summary>{title}</summary>{links}</details>
        <div>
          {view === "staff" && <StaffView />}
          {view === "finance" && <FinanceSettings s={s} />}
          {view === "prices" && <Prices />}
          {view === "hours" && <HoursView />}
          {view === "online" && <Online />}
          {view === "gallery" && <GalleryView />}
          {view === "community" && <PartsView />}
          {view === "ai" && <AiView />}
          {view === "guide" && <GuideView />}
          {view === "agents" && <Agents />}
          {view === "mail" && <Mail />}
          {view === "channels" && <Channels />}
          {view === "mine" && <MineView s={s} />}
          {view === "notices" && <RoomView s={s} q={q} />}
          {view === "log" && <Log />}
          {view === "device" && <DeviceView />}
          {view === "hub" && <HubView />}
          {view === "backup" && <Panel guide="backup" title="نسخه‌ی پشتیبان" className="slim"><BackupMake /></Panel>}
          {view === "system" && <System />}
        </div>
      </div>
    </>
  );

  async function DeviceView() {
    const keys = demo() ? [] : await passkeysOf(db, s.id);
    return (
      <div className="two">
        {codesOn() && (
          <Panel title="ایمیل و رمز">
            <div className="stack">
              <p><bdi dir="ltr">{s.email}</bdi></p>
              
              <Sheet label="تغییر ایمیل" title="تغییر ایمیل" className="btn ghost wide"><Act action={emailChange} className="stack"><label className="f"><span>ایمیل تازه</span><input name="email" type="email" dir="ltr" required autoComplete="email" /></label><label className="f"><span>رمز فعلی شما</span><input name="password" type="password" dir="ltr" required autoComplete="current-password" /></label><button className="btn wide" type="submit">فرستادن کد به نشانی تازه</button></Act></Sheet>
              <a className="btn ghost wide" href="/clinic/forgot">تغییر رمز</a>
            </div>
          </Panel>
        )}
        <Panel guide="offline" title="کار بدون اینترنت روی این دستگاه"><DeviceSetup /></Panel>
        <Panel guide="passkey" title="ورود با چهره یا اثر انگشت">
          {keys.length > 0 && <ul className="plain">{keys.map((k) => <li key={k.id}><span>{k.label}<small>{k.used_at ? `آخرین ورود ${when(k.used_at)}` : `ثبت ${shortDay(today(k.created_at))}`}</small></span><Act action={keyDrop} now="gone"><Hidden id={k.id} /><button className="text" type="submit">برداشتن</button></Act></li>)}</ul>}
          {demo() ? <p className="hint">در نسخه‌ی نمایشی ورود لازم نیست.</p> : <div className="stack"><PasskeyAdd /></div>}
        </Panel>
      </div>
    );
  }
  async function StaffView() {
    const [all, open] = await Promise.all([members(db), invites(db)]), names = (list: readonly OfficeId[]) => list.map((o) => offices[o].name).join(" و ");
    const Pick = ({ now = [] }: { now?: readonly OfficeId[] }) => <div className="f where"><span>کدام مطب؟ یک یا هر دو</span><div className="seg">{officeIds.map((o) => <label key={o}><input type="checkbox" name="offices" value={o} defaultChecked={now.includes(o)} /><span>{offices[o].name}</span></label>)}</div></div>;
    return (
      <div className="two">
        <Panel guide="staff-list" title="کارکنان" className="flush">
          <ul className="people staff">{all.map((m) => (
            <li key={m.id} className={m.active ? "" : "void"}>
              <div><b>{m.name}</b><small>{roleName[m.role]}{m.role === "assistant" && `، ${names(m.offices)}`}{!m.active && "، بسته"}</small>{m.email && <small><bdi dir="ltr">{m.email}</bdi>{!m.verified && "، هنوز تأیید نشده"}</small>}</div>
              <Phone mobile={m.mobile} />
              {m.id !== s.id && (m.role !== "doctor" || s.role === "doctor") ? (
                <Sheet label="تغییر" title={m.name} className="btn ghost small">
                  {m.active && m.role === "assistant" && <Act action={staffOffices} className="stack"><Hidden id={m.id} /><Pick now={m.offices} /><button className="btn wide" type="submit">ذخیره‌ی مطب‌ها</button></Act>}
                  {m.active && <Act action={staffAgain} className="stack" stay><Hidden id={m.id} /><button className="btn ghost wide" type="submit">فرستادن لینک رمز تازه</button></Act>}
                  <Act action={staffActive}><Hidden id={m.id} on={m.active ? "no" : "yes"} /><button className={`btn wide ${m.active ? "danger" : "ghost"}`} type="submit">{m.active ? "بستن حساب و خروج از همه‌ی دستگاه‌ها" : "باز کردن حساب"}</button></Act>
                </Sheet>
              ) : <span>{m.id === s.id ? "شما" : ""}</span>}
            </li>
          ))}</ul>
        </Panel>
        <div className="stack-panels">
          <Panel guide="staff-invite" title="دعوت همکار">
            <Act action={staffInvite} className="stack invite" stay>
              
              <label className="f"><span>ایمیل</span><input name="email" type="email" dir="ltr" required={codesOn()} autoComplete="off" /></label>
              <label className="f"><span>نقش</span><select name="role"><option value="assistant">دستیار: نوبت، پرداخت، انبار و پیام مطب خودش</option><option value="doctor">پزشک: همه چیز</option><option value="admin">مدیر سیستم: تنظیمات و گزارش، پرونده فقط با دلیل</option></select></label>
              <Pick />
              <button className="btn wide" type="submit">فرستادن دعوت</button>
            </Act>
          </Panel>
          {open.length > 0 && (
            <Panel title="دعوت‌های بی‌پاسخ">
              <ul className="plain">{open.map((i) => (
                <li key={i.id}><span>{i.email ? <bdi dir="ltr">{i.email}</bdi> : "با لینک"}<small>{roleName[i.role]}{i.role === "assistant" && `، ${names(i.offices)}`}، {i.until > new Date() ? `تا ${when(i.until)}` : "مهلتش گذشته"}</small></span>
                  <Sheet label="تغییر" title="دعوت" className="btn ghost small"><p><bdi dir="ltr">{i.email}</bdi></p><Act action={inviteMore} className="stack" stay><Hidden id={i.id} /><button className="btn ghost wide" type="submit">فرستادن دوباره</button></Act><Act action={inviteEnd} now="gone"><Hidden id={i.id} /><button className="btn danger wide" type="submit">لغو دعوت</button></Act></Sheet></li>
              ))}</ul>
            </Panel>
          )}
        </div>
      </div>
    );
  }
  async function Online() {
    const [on, ready, all, hours] = await Promise.all([onlineOn(db), everyOfficeStaffed(db, codesOn()), members(db), hoursOf(db)]);
    const at = (o: OfficeId) => all.filter((m) => m.active && m.verified !== false && m.role !== "admin" && m.offices.includes(o)), hears = (o: OfficeId) => all.filter((m) => m.active && m.alerts.includes(o));
    const list = officeIds.flatMap((o): [string, boolean, string][] => [
      [`کسی که درخواست‌های مطب ${offices[o].name} را ببیند`, at(o).length > 0, at(o).map((m) => m.name).join("، ") || "اول دستیار یا پزشک باید وارد شده باشد."],
      [`ساعت کار مطب ${offices[o].name}`, offices[o].days.every((d) => hours[o][d]), hoursText(o, hours) ?? "بدون ساعت، بیمار فقط روز را انتخاب می‌کند."],
      [`خبر با ایمیل برای مطب ${offices[o].name}`, hears(o).length > 0, hears(o).map((m) => m.name).join("، ") || "کسی با ایمیل خبردار نمی‌شود. در بخش «ایمیل» انتخاب کنید."],
    ]);
    return (
      <Panel guide="online" title="رزرو آنلاین در سایت" side={<b className={on && ready ? "ok" : "soft"}>{on ? (ready ? "باز است" : "منتظر همکار") : "بسته است"}</b>} className="slim">
        {on && !ready && <p className="hint">تا هر دو مطب کسی برای دیدن درخواست‌ها نداشته باشد، سایت فقط شماره‌ها را نشان می‌دهد.</p>}
        <ul className="plain ready">{list.map(([name, ok, why]) => <li key={name}><span>{name}<small>{why}</small></span><b className={ok ? "ok" : "soft"}>{ok ? "آماده" : "مانده"}</b></li>)}</ul>
        <Act action={onlineSet} stay><Hidden on={on ? "no" : "yes"} /><button className={`btn ${on ? "danger" : ""}`} type="submit">{on ? "بستن رزرو آنلاین" : "باز کردن رزرو آنلاین"}</button></Act>
      </Panel>
    );
  }
  async function Prices() {
    const p = await listNow(db);
    return (
      <Act action={pricesSave} className="prices" stay>
        <Was of={markOf(p)} />
        <div className="bar-save" data-guide="prices"><p>{p ? <>فهرست سایت به تاریخ {faDate(p.asOf)}. با ذخیره، تاریخ {faDate(today())} می‌شود.</> : "هنوز قیمتی ثبت نشده است."}</p><button className="btn" type="submit">ذخیره و به‌روز کردن سایت</button></div>
        {priceGroups.map((g) => (
          <Panel key={g.id} title={g.name} side={<span className="heads">{officeIds.map((o) => <i key={o}>{offices[o].name}</i>)}</span>} className="flush">
            <ul>{g.items.map((i) => <li key={i.id}><span>{i.name}{i.note && <small>{i.note}</small>}</span>{officeIds.map((o, k) => <Toman key={o} name={`${i.id}.${o}`} value={p?.figures[i.id]?.[k] ? p.figures[i.id]![k]! * 1000 : null} placeholder="ندارد" label={`${i.name}، ${offices[o].name}`} />)}</li>)}</ul>
          </Panel>
        ))}
      </Act>
    );
  }
  async function HoursView() {
    const [hours, closed, rules] = await Promise.all([hoursOf(db), closuresFrom(db), bookingRules(db)]);
    return (
      <div className="two">
        <Panel guide="hours" title="ساعت کار">
          {!boss ? <ul className="plain">{s.offices.map((o) => <li key={o}><span>مطب {offices[o].name}<small>{offices[o].daysText}{hoursText(o, hours) && `، ${hoursText(o, hours)}`}</small></span></li>)}</ul> : (
          <Act action={hoursSave} className="stack" stay>
            <Was of={markOf(hours, rules)} />
            {officeIds.map((o) => (
              <div key={o} className="f"><span>مطب {offices[o].name}</span>
                {offices[o].days.map((d) => <div key={d} className="hours"><b>{week.find((w) => w.day === d)!.full}</b><Time name={`${o}.${d}.opens`} value={hours[o][d]?.opens ?? ""} label="از" /><span>تا</span><Time name={`${o}.${d}.closes`} value={hours[o][d]?.closes ?? ""} label="تا" /></div>)}
              </div>
            ))}
            <div className="cols"><label className="f"><span>طول هر نوبت (دقیقه)</span><input name="minutes" inputMode="numeric" defaultValue={faDigits(rules.minutes)} required /></label><label className="f"><span>رزرو آنلاین تا چند ساعت پیش از نوبت</span><input name="hoursBefore" inputMode="numeric" defaultValue={faDigits(rules.hoursBefore)} required /></label></div>
            
            <button className="btn" type="submit">ذخیره</button>
          </Act>
          )}
        </Panel>
        <Panel guide="closures" title="تعطیلی‌ها">
          {closed.length > 0 && <ul className="plain">{closed.map((c) => <li key={c.id}><span>{c.label}<small>{shortDay(c.first)}{c.last !== c.first && ` تا ${shortDay(c.last)}`}، {c.office ? offices[c.office].name : "هر دو مطب"}</small></span><Act action={closureEnd} now="gone"><Hidden id={c.id} /><button className="text" type="submit">برداشتن</button></Act></li>)}</ul>}
          <Act action={closureAdd} className="stack">
            <label className="f"><span>دلیل</span><input name="label" required maxLength={80} placeholder="مثل تعطیل رسمی یا سفر" autoComplete="off" /></label>
            <div className="cols"><label className="f"><span>از</span><input name="first" required inputMode="numeric" placeholder="۱۴۰۵/۱۱/۲۲" /></label><label className="f"><span>تا (اگر چند روز است)</span><input name="last" inputMode="numeric" placeholder="۱۴۰۵/۱۱/۲۴" /></label></div>
            <label className="f"><span>مطب</span><select name="office">{s.role !== "assistant" && <option value="">هر دو مطب</option>}{s.offices.map((o) => <option key={o} value={o}>{offices[o].name}</option>)}</select></label>
            <button className="btn" type="submit">ثبت تعطیلی</button>
          </Act>
        </Panel>
      </div>
    );
  }
  async function GalleryView() {
    const list = await everyPair(db);
    return (
      <div className="two">
        <Panel title="در سایت" side={<a className="text" href="/before-after" target="_blank" rel="noopener">دیدن در سایت</a>}>
          {list.some((g) => !g.withdrawn_at) ? (
            <ul className="shown">{list.filter((g) => !g.withdrawn_at).map((g) => (
              <li key={g.id}>
                <div className="duo" dir="ltr"><img src={`/before-after/${g.id}/before`} alt="قبل" loading="lazy" /><img src={`/before-after/${g.id}/after`} alt="بعد" loading="lazy" /></div>
                <p><b>{bySlug(g.treatment)?.name}</b><small>{g.apart} بعد{g.caption && `. ${g.caption}`}</small><small>{shortDay(today(g.published_at))}{g.patient_id && <>، <a href={`/clinic/patients/${g.patient_id}`}>{g.patient}</a></>}</small></p>
                <details className="more"><summary>برداشتن از سایت</summary><Act action={pairDrop} now="gone"><Hidden id={g.id} /><button className="btn danger small" type="submit">برداشته و پاک شود</button></Act></details>
              </li>
            ))}</ul>
          ) : <Empty>هنوز عکسی منتشر نشده است. تا وقتی خالی است، این بخش در سایت دیده نمی‌شود.</Empty>}
        </Panel>
        <Panel guide="gallery" title="افزودن"><PairMaker treatments={treatments.map((t) => [t.slug, t.name])} /></Panel>
      </div>
    );
  }
  async function AiView() {
    const [off, use, exam] = await Promise.all([switchedOff(db), tally(db), lastExam(db)]), kindsOf: Record<Feature, string[]> = { brief: ["brief"], visit: ["visit"], plan: ["plan"], open: ["open"], triage: ["triage", "reply"], piece: ["piece"], campaign: ["campaign"], answer: [], assistant: [] };
    const why: Record<Feature, string> = {
      brief: "وقتی پرونده‌ای را باز می‌کنید، خلاصه‌اش آماده است. کنار هر خط، تاریخ یادداشتی که از آن آمده نوشته شده است.",
      visit: "بگویید چه شد؛ یادداشت، درمان، مقدارها و تاریخ پیگیری پر می‌شود. شما می‌بینید و ثبت می‌کنید.",
      plan: "از یادداشت خودتان متنی ساده برای بیمار می‌نویسد. فقط با امضای شما در صفحه‌ی او دیده می‌شود.",
      open: "هر صبح یادداشت‌های بیماران آن روز را می‌خواند و کارهای نیمه‌تمام را با عین جمله‌ی خودتان یادآوری می‌کند.",
      triage: "موضوع هر پیام را می‌گوید و پاسخی آماده می‌کند. می‌تواند پیام را به پزشک بسپارد، ولی از او پس نمی‌گیرد.",
      piece: "از حرف‌های یک ریل، کپشن، اسلاید و صفحه‌ی سایت می‌نویسد و ادعاها را برای تأیید جدا می‌کند.",
      campaign: "متن یک ایمیل کوتاه، از دلیل و روزی که خودتان انتخاب کرده‌اید. به پرونده‌ها کاری ندارد و پزشک امضا می‌کند.",
      answer: "پیش‌نویس پاسخ پرسش‌های سایت از نوشته‌های منتشرشده‌ی خودتان، متن ریل و کپشن از پاسخ‌ها، و تشکر زیر نظرهای گوگل و نشان. همه را خودتان می‌خوانید و امضا یا کپی می‌کنید.",
      assistant: "از هر صفحه بپرسید یا بخواهید. از اطلاعات خود مطب جواب می‌دهد و کارها را آماده می‌کند؛ هیچ کاری بدون دکمه‌ی شما انجام نمی‌شود. نام و شماره فرستاده نمی‌شود.",
    };
    const wrong = exam?.sheet.marks.filter((m) => !m.ok) ?? [];
    return (
      <div className="two">
      <Panel guide="ai-what" title="کارهای هوش مصنوعی">
        
        {!aiOn() && <p className="notice">هوش مصنوعی هنوز روشن نشده است.</p>}
        <Act action={aiSwitches} className="stack switches" stay>
          {(Object.keys(features) as Feature[]).map((f) => { const u = use.filter((x) => kindsOf[f].includes(x.kind)), n = u.reduce((a, x) => a + x.n, 0), k = u.reduce((a, x) => a + x.kept, 0); return <label key={f} className="switch"><input type="checkbox" name="on" value={f} defaultChecked={!off.includes(f)} /><b title={why[f]}>{features[f]}</b>{n > 0 && <small title="۳۰ روز گذشته">{faDigits(n)} بار{k > 0 && `، ${faDigits(k)} پذیرفته`}</small>}</label>; })}
          <button className="btn" type="submit">ذخیره</button>
        </Act>
        
      </Panel>
      <Panel guide="ai-exam" title="آزمون مدل" side={exam ? <b className={exam.passed ? "ok" : "bad"}>{exam.passed ? "قبول" : "قبول نشد"}</b> : undefined}>
        <div className="stack">
          
          {exam && <p>{faDigits(exam.sheet.right)} از {faDigits(exam.sheet.of)} درست، {when(exam.at)}</p>}
          {wrong.length > 0 && <ul className="marks">{wrong.map((m, i) => <li key={i} className={m.grave ? "grave" : ""}><small>{parts[m.part]}</small><b>{m.name}</b><p>{m.got}</p></li>)}</ul>}
          {aiOn() && <Act action={aiExam} stay wait={290_000}><button className="btn ai" type="submit"><AiMark quiet />{exam ? "آزمون دوباره" : "گرفتن آزمون"}</button></Act>}
        </div>
      </Panel>
      </div>
    );
  }
  async function GuideView() {
    const [stage, t, list, exam, auto, live] = await Promise.all([stageOf(db), trial(db), asked(db), lastExam(db), guideChannels(db), Promise.all(directs.map(async (c) => [c, demo() || (await isConnected(db, c))] as const))]), open = t.ready && (demo() || Boolean(exam?.passed)), ways = live.filter(([c, on]) => on && c !== "email").map(([c]) => c);
    const kinds = { warning: "هشدار", answer: "پاسخ", person: "سپرده به مطب" } as const;
    return (
      <div className="two">
        <Panel title="سؤال‌های آخر" className="flush">
          {list.length ? <ul className="inbox">{list.map((x) => (
            <li key={x.id} className={x.kind === "warning" ? "warning" : ""}>
              <div><b>{x.question}</b><small>{when(x.at)}، {x.stage === "staff" ? "آزمایش" : "بیمار"}، {x.kind === "answer" && <AiMark />}{kinds[x.kind]}</small></div>
              <p>{x.answer}</p>
              <div className="do">{([["yes", "درست", true], ["no", "نادرست", false]] as const).map(([v, name, good]) => <Act key={v} action={guideMark}><Hidden id={x.id} good={v} /><button className={x.good === good ? "btn small" : "btn ghost small"} type="submit">{name}</button></Act>)}</div>
            </li>
          ))}</ul> : <Empty>هنوز سؤالی پرسیده نشده است.</Empty>}
        </Panel>
        <div className="col">
          <Panel guide="answers" title="چه کسی ببیند">
            {!aiOn() && <p className="notice">هوش مصنوعی هنوز روشن نشده است.</p>}
            <Act action={guideStage} className="stack" stay>
              {([["off", "خاموش"], ["staff", "فقط آزمایش در مطب"], ["patients", "بیماران در سایت"]] as const).map(([v, name]) => <label key={v} className="check"><input type="radio" name="stage" value={v} defaultChecked={v === stage} disabled={!aiOn() || (v === "patients" && !open && stage !== "patients")} /><span>{name}</span></label>)}
              <p className="line"><span>درست در آزمایش</span><b>{faDigits(t.good)} از {faDigits(TRIAL.right)}</b></p>{!exam?.passed && !demo() && <p className="hint"><a href="/clinic/settings?view=ai">آزمون مدل</a> هم باید قبول شده باشد.</p>}
              {ways.length > 0 && <fieldset className="picks"><legend>وقتی برای بیماران باز است، در این‌ها هم خودش جواب بدهد</legend>{ways.map((c) => <label key={c} className="check"><input type="checkbox" name="channels" value={c} defaultChecked={auto.includes(c)} disabled={!open && stage !== "patients"} /><span>{channels[c]}</span></label>)}</fieldset>}
              {aiOn() && <button className="btn" type="submit">ذخیره</button>}
            </Act>
          </Panel>
          {aiOn() && <Panel title="آزمایش"><Trial /></Panel>}
        </div>
      </div>
    );
  }
  async function Channels() {
    const mine = await channelsOf(db), state = await Promise.all(directs.map(async (c) => ({ c, set: connected(c), on: await isConnected(db, c) })));
    return (
      <div className="two">
      <Panel guide="channels-in" title="پیام‌هایی که خودکار می‌رسد">
        <ul className="plain">{state.map(({ c, set, on }) => (
          <li key={c}><span>{channels[c]}<small>{on ? "وصل است" : set ? "آماده‌ی وصل شدن" : "هنوز وصل نشده"}</small></span>{set && <Act action={channelConnect} stay><Hidden channel={c} /><button className={on ? "text" : "btn small"} type="submit">{on ? "دوباره وصل شود" : "وصل شود"}</button></Act>}</li>
        ))}</ul>
        {s.role === "admin" && state.filter((x) => x.set && (x.c === "instagram" || x.c === "whatsapp")).map(({ c }) => <details key={c} className="more"><summary>مشخصات اتصال {channels[c]}</summary><div className="stack"><label className="f"><span>نشانی</span><input readOnly dir="ltr" value={hookUrl(c)} /></label><label className="f"><span>کلید تأیید</span><input readOnly dir="ltr" value={verifyToken(c as "instagram" | "whatsapp")} /></label></div></details>)}
        
      </Panel>
      <Panel guide="channels-own" title="کانال‌های شما">
        <Act action={channelsSave} className="stack" stay>
          
          {(["telegram", "bale"] as const).map((c) => <label key={c} className="f"><span>کانال {channels[c]}</span><input name={c} dir="ltr" defaultValue={mine[c] ?? ""} placeholder="@channel" maxLength={60} autoComplete="off" /></label>)}
          <button className="btn" type="submit">ذخیره</button>
        </Act>
      </Panel>
      </div>
    );
  }
  async function HubView() {
    const [list, clash, st] = await Promise.all([hubs(db), conflicts(db), isHub() ? hubState(db) : null]);
    const words: Record<string, string> = { both: "در هر دو جا تغییر کرده بود. آخرین تغییر ماند.", orphan: "مربوط به چیزی است که هنوز به اینجا نرسیده است." };
    const titles: Record<string, string> = { settings: "تنظیمات", members: "عضو باشگاه", cards: "کارت", visits: "نوبت", patients: "بیمار", returns: "پیگیری", messages: "پیام", staff: "همکار", closes: "بستن حساب", obligations: "سررسید", prices: "قیمت", products: "کالا", batches: "سری ساخت", links: "لینک", hours: "ساعت کار", closures: "تعطیلی" };
    const label = (r: Record<string, unknown> | null) => (r ? [r.name, r.label, r.day, r.clock, r.status].filter((x) => typeof x === "string").map((x) => faDigits(x as string)).join("، ") : "");
    return (
      <div className="two">
        {st ? (
          <Panel guide="hub" title="این رایانه">
            <p>{st.at ? `آخرین هماهنگی با سایت: ${when(new Date(st.at))}.` : "هنوز با سایت هماهنگ نشده است."}</p>
            {st.problem && <p className="bad">{st.problem} کار مطب ادامه دارد و بعداً هماهنگ می‌شود.</p>}
            {!st.clinical && st.at && <p className="hint">یادداشت، درمان و عکس فقط در همین رایانه می‌ماند. مرتب نسخه‌ی پشتیبان بگیرید.</p>}
            <Act action={hubSync} stay wait={110_000}><button className="btn" type="submit">همین حالا هماهنگ شود</button></Act>
          </Panel>
        ) : (
          <Panel guide="hub" title="رایانه‌های مطب">
            {list.length > 0 && <ul className="plain">{list.map((h) => <li key={h.id}><span>مطب {offices[h.office].name}<small>{h.seen_at ? `آخرین اتصال ${when(h.seen_at)}` : "هنوز وصل نشده"}</small></span><Act action={hubEnd} now="gone"><Hidden id={h.id} /><button className="text" type="submit">بستن دسترسی</button></Act></li>)}</ul>}
            
            {s.role !== "doctor" ? <p className="hint">کلید این رایانه همه‌ی پرونده‌ها را باز می‌کند، پس پزشک آن را می‌سازد.</p> : <Act action={hubNew} className="stack" stay><label className="f"><span>مطب</span><select name="office">{s.offices.map((o) => <option key={o} value={o}>{offices[o].name}</option>)}</select></label><button className="btn ghost" type="submit">ساختن کلید</button></Act>}
          </Panel>
        )}
        <Panel guide="hub-both" title="تغییرهای هم‌زمان">
          {clash.length ? <ul className="plain">{clash.map((c) => <li key={c.id}><span>{titles[c.tbl] ?? c.tbl}: {label(c.stood ?? c.gave_way)}<small>{words[c.why] ?? "پذیرفته نشد."}{c.stood && c.gave_way && ` کنار رفت: ${label(c.gave_way)}`}</small></span><Act action={conflictOk} now="gone"><Hidden id={c.id} /><button className="text" type="submit">دیدم</button></Act></li>)}</ul> : <p className="hint">چیزی نیست.</p>}
        </Panel>
      </div>
    );
  }
  async function Mail() {
    const [all, trouble, ask] = await Promise.all([members(db), mailTrouble(db), reviewRules(db)]);
    return (
      <div className="two">
      <Panel guide="alerts" title="خبرها با ایمیل">
        {!mailOn() && <p className="notice">فرستادن ایمیل هنوز روشن نشده است.</p>}
        <Act action={alertsSave} className="stack" stay>
          
          <ul className="hears">{all.filter((m) => m.active).map((m) => (
            <li key={m.id}><input type="hidden" name="person" value={m.id} /><span><b>{m.name}</b><small>{roleName[m.role]}{!m.verified && "، ایمیلش هنوز تأیید نشده"}</small></span>
              <div className="seg">{([["doctor", "هشدار"], ...m.offices.map((o) => [o, offices[o].name] as const)] as const).map(([k, label]) => <label key={k}><input type="checkbox" name={`to.${m.id}`} value={k} defaultChecked={m.alerts.includes(k)} /><span>{label}</span></label>)}</div></li>
          ))}</ul>
          {mailOn() && <label className="check"><input type="checkbox" name="test" value="1" /><span>یک ایمیل آزمایشی هم فرستاده شود</span></label>}
          <button className="btn" type="submit">ذخیره</button>
        </Act>
        
        {trouble && trouble.failed + trouble.waiting > 0 && <p className="bad">{trouble.failed ? `${faDigits(trouble.failed)} ایمیل نرسید. ` : ""}{trouble.waiting ? `${faDigits(trouble.waiting)} ایمیل در صف است. ` : ""}{trouble.last && troubleSaid(trouble.last)}</p>}
      </Panel>
      <Panel guide="reviews" title="درخواست نظر">
        <Act action={reviewsSave} className="stack" stay>
          
          {officeIds.map((o) => <label key={o} className="f"><span>لینک صفحه‌ی مطب {offices[o].name} در گوگل</span><input name={o} type="url" dir="ltr" defaultValue={ask[o] ?? ""} maxLength={400} /></label>)}
          <label className="f"><span>چند روز بعد از ویزیت</span><input name="days" inputMode="numeric" defaultValue={faDigits(ask.days)} required /></label>
          <button className="btn" type="submit">ذخیره</button>
        </Act>
      </Panel>
      </div>
    );
  }
  async function Agents() {
    if (isHub()) return <Panel title="دستیار هوشمند خودم"><div className="stack"><p>دستیار به سایت وصل می‌شود، نه به این رایانه. تأیید کارهایش هم آنجاست.</p><div className="do start"><a className="btn" href={`${ORIGIN}/clinic/settings?view=agents`}>باز کردن در سایت</a></div></div></Panel>;
    const [asks, list, open] = await Promise.all([asksFor(db, s), agentsOf(db, s, true), recordOpen(db)]), url = `${ORIGIN}/mcp`;
    return (
      <div className="stack-panels" data-guide="agents">
        {asks.length > 0 && <Panel guide="agents-asks" title="منتظر تأیید شما"><ul className="asks-list">{asks.map((k) => (
          <li key={k.id}><header><b>{toolOf(k.tool)?.title}</b><small>{k.agent}، {when(k.at)}</small></header>
            <dl>{k.lines.map(([a, b], i) => <div key={i}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
            <div className="do start"><Act action={agentAnswer}><Hidden id={k.id} yes="1" /><button className="btn small" type="submit">انجام شود</button></Act><Act action={agentAnswer} now="gone"><Hidden id={k.id} /><button className="text" type="submit">نه</button></Act></div></li>
        ))}</ul></Panel>}
        <Panel guide="agents-connect" title="اتصال">
          <div className="set"><input readOnly dir="ltr" value={url} aria-label="نشانی اتصال" /><Copy text={url} className="btn">کپی نشانی</Copy></div>
          <div className="folds-in">
            <details className="more"><summary>در کلود</summary><ol className="how"><li>تنظیمات، بخش اتصال‌ها (Connectors)، افزودن اتصال دلخواه.</li><li>همین نشانی را بگذارید و «وصل شود» را بزنید.</li><li>صفحه‌ی مطب باز می‌شود. وارد شوید و بگویید چه چیزی را ببیند.</li></ol></details>
            <details className="more"><summary>در چت‌جی‌پی‌تی و برنامه‌های دیگر</summary><ol className="how"><li>در تنظیمات برنامه، جایی که اتصال یا ابزار تازه اضافه می‌شود.</li><li>همین نشانی را بگذارید. اگر روش ورود پرسید، OAuth را انتخاب کنید.</li><li>در صفحه‌ی مطب وارد شوید و اجازه بدهید.</li></ol></details>
            <details className="more"><summary>بعد چه بگویم؟</summary><ul className="how"><li>«امروز چه خبر است؟»</li><li>«فهرست تماس‌های امروز را بساز.»</li><li>«برای خانم رستگار سه‌شنبه بعدازظهر وقت پیدا کن.»</li><li>«جواب پیام‌ها را آماده کن تا ببینم.»</li></ul></details>
          </div>
        </Panel>
        <Panel guide="agents-list" title="دستیارهای وصل‌شده" className="flush">
          {list.length ? <ul className="lines">{list.map((a) => <li key={a.id}><span>{a.name}<small>{a.areas.map((x) => areasOf[x].name).join("، ")}{a.writes ? "" : "، فقط دیدن"}</small></span><small>{a.owner !== s.name && `${a.owner}، `}{a.used_at ? near(today(a.used_at)) : "هنوز استفاده نشده"}</small><Act action={agentEnd} now="gone"><Hidden id={a.id} /><button className="text" type="submit">قطع شود</button></Act></li>)}</ul> : <Empty>هنوز چیزی وصل نیست.</Empty>}
        </Panel>
        {s.role === "doctor" && clinicalOn() && <Panel guide="agents-record"><Act action={agentRecord} stay><Hidden on={open ? "" : "1"} /><div className="switch-line"><span><b>پرونده‌ی پزشکی {open ? "برای دستیار هوشمند شما باز است" : "بسته است"}</b><small>یادداشت و درمان از مطب به شرکت سازنده‌ی دستیارتان می‌رود.</small></span><button className="btn ghost small" type="submit">{open ? "بسته شود" : "باز شود"}</button></div></Act></Panel>}
      </div>
    );
  }
  async function Log() {
    const rows = await many<{ id: string; at: Date; action: string; by: string | null; patient: string | null; patient_id: string | null; detail: { reason?: string; who?: string; lot?: string; label?: string; through?: string; name?: string } }>(db, "select a.id, a.at, a.action, s.name as by, p.name as patient, a.patient_id, a.detail from clinic.audit a left join clinic.staff s on s.id = a.staff_id left join clinic.patients p on p.id = a.patient_id order by a.at desc limit 250");
    return (
      <Panel guide="log" title="چه کسی چه کرد" className="flush">
        {rows.length ? <ul className="log">{rows.map((r) => <li key={r.id} className={r.action === "patient.reason" ? "mark" : ""}><time dateTime={r.at.toISOString()}>{when(r.at)}</time><b>{r.by ?? "سیستم"}</b><span>{did[r.action] ?? r.action}{r.patient && <>، <a href={`/clinic/patients/${r.patient_id}`}>{r.patient}</a></>}{r.detail.reason && `: ${r.detail.reason}`}{r.detail.who && `: ${r.detail.who}`}{r.detail.label && `: ${r.detail.label}`}{r.detail.lot && <>، <bdi dir="ltr">{r.detail.lot}</bdi></>}{r.action.startsWith("agent.") && r.detail.name && `: ${r.detail.name}`}{r.detail.through && <small className="via">با {r.detail.through}</small>}</span></li>)}</ul> : <Empty>هنوز چیزی ثبت نشده است.</Empty>}
      </Panel>
    );
  }
  async function System() {
    const store = demo() || isHub() || Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
    const rows: [string, boolean, string][] = [
      ["پرونده‌ی پزشکی", clinicalOn(), "یادداشت، درمان، عکس و صفحه‌ی بیمار"],
      ["عکس‌ها", store, "هر عکس رمزشده نگه داشته می‌شود"],
      ["هوش مصنوعی", aiOn(), "نام و شماره‌ی بیمار فرستاده نمی‌شود"],
      ["ایمیل", mailOn(), "تأیید نوبت، یادآوری و خبرها"],
    ];
    const n = (await many<{ k: string; n: number }>(db, "select 'بیمار' as k, count(*)::int as n from clinic.patients union all select 'ویزیت', count(*)::int from clinic.visits where status = 'done'"));
    return <Panel guide="system" title="چه چیزی روشن است" side={<span>{n.map((x) => `${faDigits(x.n)} ${x.k}`).join("، ")}</span>} className="slim"><ul className="plain">{rows.map(([name, on, why]) => <li key={name}><span>{name}<small>{why}</small></span><b className={on ? "ok" : "soft"}>{on ? "روشن" : "خاموش"}</b></li>)}</ul></Panel>;
  }
}
