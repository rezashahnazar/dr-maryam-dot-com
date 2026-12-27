import { officeIds, offices } from "@/content/practice";
import { priceGroups } from "@/content/price-list";
import { aiOn } from "@/lib/ai";
import { faDigits, today, when } from "@/lib/days";
import { many, pool } from "@/lib/db";
import { clinicalOn, demo } from "@/lib/mode";
import { currentPrices } from "@/lib/pricebook";
import { faDate } from "@/lib/prices";
import { members, roleName } from "@/lib/staff";
import { pricesSave, staffActive, staffAgain, staffInvite } from "../../actions";
import { need } from "../../session";
import { Act, Sheet, Toman } from "../../ui/client";
import { BackupMake, DeviceSetup } from "../../ui/device";
import { Empty, Hidden, Panel, Phone, Tabs, Top } from "../../ui/parts";

const did: Record<string, string> = {
  "patient.open": "پرونده را باز کرد", "patient.reason": "دلیل باز کردن پرونده", "patient.add": "پرونده ساخت", "patient.edit": "مشخصات را تغییر داد", "treatment.add": "درمان ثبت کرد", "treatments.void": "درمان را خط زد", "notes.void": "یادداشت را خط زد",
  "photo.add": "عکس اضافه کرد", "photo.remove": "عکس را پاک کرد", "consent.given": "رضایت ثبت کرد", "consent.withdrawn": "پس گرفتن رضایت را ثبت کرد", "payment.add": "پرداخت ثبت کرد", "payments.void": "پرداخت را خط زد", "charges.void": "هزینه را خط زد", "expenses.void": "هزینه‌ی مطب را خط زد",
  "stock.in": "بسته به انبار اضافه کرد", "stock.waste": "دور ریختن ثبت کرد", "stock.count": "موجودی را اصلاح کرد", "product.add": "کالا تعریف کرد", "day.close": "حساب روز را بست", "prices.save": "قیمت‌ها را ذخیره کرد", "staff.invite": "دعوت فرستاد", "staff.join": "حسابش را فعال کرد", "staff.first": "حساب اول را ساخت", "staff.on": "حساب را باز کرد", "staff.off": "حساب را بست",
  signin: "وارد شد", backup: "نسخه‌ی پشتیبان گرفت", "pass.make": "لینک صفحه‌ی بیمار ساخت", "pass.end": "صفحه‌ی بیمار را بست", "link.add": "لینک ساخت", "obligation.done": "سررسید را انجام داد", "return.done": "پیگیری را بست", "return.dropped": "پیگیری را کنار گذاشت", "return.later": "پیگیری را عقب انداخت", "checkin.seen": "به خبر بیمار رسیدگی کرد",
};

export default async function Settings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await need(), q = await searchParams, db = pool(), boss = s.role !== "assistant";
  const tabs: [string, string][] = [...(boss ? [["staff", "کارکنان"], ["prices", "قیمت‌ها"], ["log", "گزارش کارها"]] as [string, string][] : []), ["device", "این دستگاه"], ...(s.role === "doctor" ? [["backup", "نسخه‌ی پشتیبان"]] as [string, string][] : []), ...(boss ? [["system", "سیستم"]] as [string, string][] : [])];
  const view = tabs.find(([k]) => k === q.view)?.[0] ?? tabs[0]![0];
  return (
    <>
      <Top title="تنظیمات" />
      <Tabs base="/clinic/settings" now={view} items={tabs} />
      {view === "staff" && <StaffView />}
      {view === "prices" && <Prices />}
      {view === "log" && <Log />}
      {view === "device" && <Panel title="کار بدون اینترنت روی این دستگاه" className="slim"><DeviceSetup /></Panel>}
      {view === "backup" && <Panel title="نسخه‌ی پشتیبان" className="slim"><BackupMake /></Panel>}
      {view === "system" && <System />}
    </>
  );

  async function StaffView() {
    const all = await members(db);
    return (
      <div className="two">
        <Panel title="کارکنان" className="flush">
          <ul className="people">{all.map((m) => (
            <li key={m.id} className={m.active ? "" : "void"}>
              <div><b>{m.name}</b><small>{roleName[m.role]}{m.role === "assistant" && `، ${m.offices.map((o) => offices[o].name).join(" و ")}`}{!m.joined && (m.invited ? "، هنوز وارد نشده" : "، دعوتش تمام شده")}{!m.active && "، بسته"}</small></div>
              <Phone mobile={m.mobile} />
              {m.id !== s.id && (m.role !== "doctor" || s.role === "doctor") ? (
                <Sheet label="تغییر" title={m.name} className="btn ghost small">
                  {m.active && <Act action={staffAgain} className="stack" stay><Hidden id={m.id} /><button className="btn ghost wide" type="submit">{m.joined ? "رمزش را فراموش کرده، لینک تازه" : "لینک دعوت تازه"}</button></Act>}
                  <Act action={staffActive}><Hidden id={m.id} on={m.active ? "no" : "yes"} /><button className={`btn wide ${m.active ? "danger" : "ghost"}`} type="submit">{m.active ? "بستن حساب و خروج از همه‌ی دستگاه‌ها" : "باز کردن حساب"}</button></Act>
                </Sheet>
              ) : <span>{m.id === s.id ? "شما" : ""}</span>}
            </li>
          ))}</ul>
        </Panel>
        <Panel title="دعوت همکار">
          <Act action={staffInvite} className="stack" stay>
            <label className="f"><span>نام و نام خانوادگی</span><input name="name" required minLength={3} autoComplete="off" /></label>
            <label className="f"><span>موبایل (نام کاربری)</span><input name="mobile" type="tel" dir="ltr" required autoComplete="off" /></label>
            <label className="f"><span>نقش</span><select name="role"><option value="assistant">دستیار: نوبت، پرداخت، انبار و پیام مطب خودش</option><option value="doctor">پزشک: همه چیز</option><option value="admin">مدیر سیستم: تنظیمات و گزارش، پرونده فقط با دلیل</option></select></label>
            <div className="f"><span>مطب دستیار</span><div className="seg">{officeIds.map((o) => <label key={o}><input type="checkbox" name="offices" value={o} /><span>{offices[o].name}</span></label>)}</div></div>
            <button className="btn wide" type="submit">ساختن لینک دعوت</button>
          </Act>
        </Panel>
      </div>
    );
  }
  async function Prices() {
    const p = await currentPrices();
    return (
      <Act action={pricesSave} className="prices" stay>
        <div className="bar-save"><p>{p ? <>فهرست سایت به تاریخ {faDate(p.asOf)}. با ذخیره، تاریخ {faDate(today())} می‌شود.</> : "هنوز قیمتی ثبت نشده است."}</p><button className="btn" type="submit">ذخیره و به‌روز کردن سایت</button></div>
        {priceGroups.map((g) => (
          <Panel key={g.id} title={g.name} side={<span className="heads">{officeIds.map((o) => <i key={o}>{offices[o].name}</i>)}</span>} className="flush">
            <ul>{g.items.map((i) => <li key={i.id}><span>{i.name}{i.note && <small>{i.note}</small>}</span>{officeIds.map((o, k) => <Toman key={o} name={`${i.id}.${o}`} value={p?.figures[i.id]?.[k] ? p.figures[i.id]![k]! * 1000 : null} placeholder="ندارد" label={`${i.name}، ${offices[o].name}`} />)}</li>)}</ul>
          </Panel>
        ))}
      </Act>
    );
  }
  async function Log() {
    const rows = await many<{ id: number; at: Date; action: string; by: string | null; patient: string | null; patient_id: string | null; detail: { reason?: string; who?: string; lot?: string; label?: string } }>(db, "select a.id, a.at, a.action, s.name as by, p.name as patient, a.patient_id, a.detail from clinic.audit a left join clinic.staff s on s.id = a.staff_id left join clinic.patients p on p.id = a.patient_id order by a.id desc limit 250");
    return (
      <Panel title="چه کسی چه کرد" className="flush">
        {rows.length ? <ul className="log">{rows.map((r) => <li key={r.id} className={r.action === "patient.reason" ? "mark" : ""}><time dateTime={r.at.toISOString()}>{when(r.at)}</time><b>{r.by ?? "سیستم"}</b><span>{did[r.action] ?? r.action}{r.patient && <>، <a href={`/clinic/patients/${r.patient_id}`}>{r.patient}</a></>}{r.detail.reason && `: ${r.detail.reason}`}{r.detail.who && `: ${r.detail.who}`}{r.detail.label && `: ${r.detail.label}`}{r.detail.lot && <>، <bdi dir="ltr">{r.detail.lot}</bdi></>}</span></li>)}</ul> : <Empty>هنوز چیزی ثبت نشده است.</Empty>}
      </Panel>
    );
  }
  async function System() {
    const store = demo() || Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID), mail = Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
    const rows: [string, boolean, string][] = [
      ["پرونده‌ی پزشکی", clinicalOn(), "یادداشت، درمان، عکس و صفحه‌ی بیمار. پس از موافقت کتبی میزبان، با CLINICAL_RECORDS=on روشن می‌شود."],
      ["محل نگهداری عکس", store, "فضای خصوصی Blob. هر عکس پیش از ذخیره با کلید همان بیمار رمز می‌شود."],
      ["پیش‌نویس هوشمند", aiOn(), "با OPENROUTER_API_KEY و AI_MODEL روشن می‌شود. نام و شماره پیش از ارسال حذف می‌شود."],
      ["ایمیل درخواست تازه", mail, "با RESEND_API_KEY و MAIL_FROM. نام بیمار در ایمیل نیست."],
    ];
    const n = (await many<{ k: string; n: number }>(db, "select 'بیمار' as k, count(*)::int as n from clinic.patients union all select 'ویزیت', count(*)::int from clinic.visits where status = 'done'"));
    return <Panel title="چه چیزی روشن است" side={<span>{n.map((x) => `${faDigits(x.n)} ${x.k}`).join("، ")}</span>} className="slim"><ul className="plain">{rows.map(([name, on, why]) => <li key={name}><span>{name}<small>{why}</small></span><b className={on ? "ok" : "soft"}>{on ? "روشن" : "خاموش"}</b></li>)}</ul></Panel>;
  }
}
