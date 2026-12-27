/** Pieces the clinic's screens share. They run on the server. */
import { cache, type ReactNode } from "react";
import { offices, type OfficeId } from "@/content/practice";
import { faDigits, longDay, today } from "@/lib/days";
import { statusName, type Visit } from "@/lib/visits";
import { pool } from "@/lib/db";
import { closuresFrom } from "@/lib/schedule";
import { deskDays } from "@/lib/slots";
import { book, joinTo, later, step, visitMinutes } from "../actions";
import { Act, Row, Sheet, Word } from "./client";
import { HelpAt } from "./guide";

/** Read once for a page, however many forms are on it. */
export const shut = cache(() => closuresFrom(pool()));

const number = new Intl.NumberFormat("fa-IR");
export const money = (n: number) => number.format(n);
export const Money = ({ n, unit = true }: { n: number; unit?: boolean }) => <span className="money"><bdi>{money(n)}</bdi>{unit && <i> تومان</i>}</span>;
export const Phone = ({ mobile }: { mobile: string }) => <a className="phone" href={`tel:${mobile}`}><bdi dir="ltr">{faDigits(`${mobile.slice(0, 4)} ${mobile.slice(4, 7)} ${mobile.slice(7)}`)}</bdi></a>;
export const Clock = ({ at }: { at: string | null }) => <bdi dir="ltr" className="clock">{at ? faDigits(at) : "—"}</bdi>;

export function Top({ title, sub, children, guide }: { title: ReactNode; sub?: ReactNode; children?: ReactNode; guide?: string }) {
  return <header className="top"><div data-guide={guide}><h1>{title}{guide && <HelpAt at={guide} />}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="acts" data-guide={guide?.replace(/-top$/, "-new")}>{children}</div>}</header>;
}
/** `guide` is the name by which the guides point at this part. */
export function Panel({ title, side, children, className = "", guide }: { title?: ReactNode; side?: ReactNode; children: ReactNode; className?: string; guide?: string }) {
  return <section className={`panel ${className}`} data-guide={guide}>{title && <header><h2>{title}{guide && <HelpAt at={guide} />}</h2>{side}</header>}{children}</section>;
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;
export function Tabs({ base, now, items, guide }: { base: string; now: string; items: [string, ReactNode][]; guide?: string }) {
  return <nav className="tabs" data-guide={guide}>{items.map(([k, label]) => <a key={k} href={`${base}${base.includes("?") ? "&" : "?"}view=${k}`} aria-current={k === now ? "page" : undefined}>{label}</a>)}</nav>;
}
export const Hidden = (all: Record<string, string | null | undefined>) => <>{Object.entries(all).map(([k, v]) => <input key={k} type="hidden" name={k} value={v ?? ""} />)}</>;

/** Opens the phone's own messages, ready to send. No detail about the visit's reason is in it. */
export function remind(v: Pick<Visit, "office" | "day" | "clock" | "mobile">) {
  const o = offices[v.office];
  const words = `سلام. نوبت شما در مطب ${o.name} دکتر مریم حاجی‌بابایی: ${longDay(v.day)}${v.clock ? `، ساعت ${faDigits(v.clock)}` : ""}.\nنشانی: ${o.address}\n${o.map}\nبرای تغییر نوبت: ${o.phone}`;
  return `sms:+98${v.mobile.slice(1)}?&body=${encodeURIComponent(words)}`;
}

export async function SlotPicker({ staffOffices, office, day }: { staffOffices: readonly OfficeId[]; office?: OfficeId; day?: string }) {
  const closed = await shut(), list = staffOffices.flatMap((o) => deskDays(o, closed).map((d) => [d, o] as const)).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const first = list.find(([d, o]) => (!office || o === office) && (!day || d >= day)) ?? list[0];
  return (
    <label className="f"><span>روز و مطب</span>
      <select name="slot" required defaultValue={first ? `${first[1]} ${first[0]}` : ""}>
        {list.map(([d, o]) => <option key={`${o} ${d}`} value={`${o} ${d}`}>{`${d === today() ? "امروز، " : ""}${longDay(d)}، ${offices[o].name}`}</option>)}
      </select>
    </label>
  );
}
export function BookForm({ offices: mine, who, office, day, back, walkin }: { offices: readonly OfficeId[]; who?: { id: string; name: string; mobile: string }; office?: OfficeId; day?: string; back?: string; walkin?: string }) {
  return (
    <Act action={book} className="stack">
      <Hidden patient={who?.id} return={back} walkin={walkin ? "1" : ""} />
      {who ? <Hidden name={who.name} mobile={who.mobile} /> : (
        <>
          <label className="f"><span>نام و نام خانوادگی</span><input name="name" required minLength={3} maxLength={80} autoComplete="off" /></label>
          <label className="f"><span>موبایل</span><input name="mobile" type="tel" inputMode="tel" dir="ltr" required maxLength={20} autoComplete="off" /></label>
          <label className="f"><span>ایمیل (اختیاری، برای تأیید و یادآوری)</span><input name="email" type="email" dir="ltr" maxLength={120} autoComplete="off" /></label>
        </>
      )}
      <SlotPicker staffOffices={mine} office={office} day={day} />
      <label className="f"><span>ساعت</span><input type="time" name="clock" required defaultValue={walkin} step={300} /></label>
      <button className="btn wide" type="submit">{walkin ? "ثبت و باز کردن پرونده" : "ثبت نوبت"}</button>
    </Act>
  );
}

/** One visit in a day's list, with its next step in reach and the rest behind a menu. */
export async function VisitRow({ v, mine, clash, record, known = [] }: { v: Visit; mine: readonly OfficeId[]; clash?: boolean; record: boolean; known?: { id: string; name: string }[] }) {
  const closed = await shut();
  const Step = ({ to, children, className = "btn small", clock }: { to: string; children: ReactNode; className?: string; clock?: string | null }) => (
    <Act action={step} now={to}><Hidden id={v.id} to={to} clock={clock} /><button className={className} type="submit">{children}</button></Act>
  );
  const file = v.patient_id && `/clinic/patients/${v.patient_id}?visit=${v.id}`;
  return (
    <Row kind="visit" status={v.status} id={`v-${v.id}`}>
      <Clock at={v.clock} />
      <div className="who">
        {file ? <a href={file}><b>{v.name}</b></a> : <b>{v.name}</b>}
        <small>
          <Word of={statusName} />
          {v.before > 0 ? <span>مراجعه‌ی {faDigits(v.before + 1)}</span> : v.status !== "missed" && <span>بار اول</span>}
          {v.link && <span>از {v.link}</span>}
          {v.owed > 0 && <span className="owes">{money(v.owed)} مانده</span>}
          {clash && <span className="bad">هم‌زمان با نوبت دیگر</span>}
        </small>
      </div>
      <div className="do">
        {v.status === "confirmed" && <Step to="arrived">آمد</Step>}
        {v.status === "arrived" && !v.patient_id && (
          <Sheet label="انتخاب پرونده" title="این بیمار کیست؟" className="btn small">
            <p className="hint">این شماره قبلاً با نام دیگری ثبت شده است.</p>
            <div className="stack">
              {known.map((k) => <Act key={k.id} action={joinTo}><Hidden id={v.id} patient={k.id} /><button className="btn ghost wide" type="submit">{k.name}</button></Act>)}
              <Act action={joinTo}><Hidden id={v.id} patient="new" /><button className="btn wide" type="submit">پرونده‌ی تازه برای {v.name}</button></Act>
            </div>
          </Sheet>
        )}
        {v.status === "arrived" && file && (record ? <a className="btn small" href={file}>پرونده</a> : <a className="btn small" href={file}>پرداخت</a>)}
        <Sheet icon className="dots" title={v.name} label={<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><g fill="currentColor"><circle cx="4" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="16" cy="10" r="1.6" /></g></svg>}>
          <p className="line"><Phone mobile={v.mobile} /><span>{longDay(v.day)}، {offices[v.office].name}</span></p>
          <div className="stack">
            {v.status === "confirmed" && <a className="btn ghost wide" href={remind(v)}>پیامک یادآوری</a>}
            {file && <a className="btn ghost wide" href={file}>باز کردن پرونده</a>}
            {v.status === "arrived" && v.patient_id && <Step to="done" className="btn ghost wide">ویزیت تمام شد</Step>}
            {v.status === "arrived" && <Step to="confirmed" className="btn ghost wide" clock={v.clock}>هنوز نیامده</Step>}
            {v.status === "done" && <Step to="arrived" className="btn ghost wide">باز کردن دوباره‌ی ویزیت</Step>}
            {v.status === "missed" && <Step to="confirmed" className="btn ghost wide" clock={v.clock}>برگرداندن</Step>}
            {v.status === "confirmed" && <Step to="missed" className="btn ghost wide">نیامد</Step>}
          </div>
          {(v.status === "confirmed" || v.status === "missed") && (
            <>
              <h3>تغییر روز یا ساعت</h3>
              <Act action={later} className="cols">
                <Hidden id={v.id} />
                <label className="f"><span>روز</span><select name="day" defaultValue={v.day}>{[...new Set([v.day, ...deskDays(v.office, closed)])].sort().map((d) => <option key={d} value={d}>{longDay(d)}</option>)}</select></label>
                <label className="f"><span>ساعت</span><input type="time" name="clock" required defaultValue={v.clock ?? ""} step={300} /></label>
                <button className="btn" type="submit">جابه‌جا شود</button>
              </Act>
              <h3>مدت</h3>
              <Act action={visitMinutes} className="cols"><Hidden id={v.id} /><label className="f"><span>دقیقه</span><input name="minutes" inputMode="numeric" defaultValue={faDigits(v.minutes)} /></label><button className="btn ghost" type="submit">ذخیره</button></Act>
              {v.status === "confirmed" && <details className="more"><summary>لغو نوبت</summary><Act action={step} now="gone"><Hidden id={v.id} to="cancelled" /><button className="btn danger small" type="submit">لغو شود</button></Act></details>}
            </>
          )}
        </Sheet>
      </div>
      {mine.length > 1 && <span className="at">{offices[v.office].name}</span>}
    </Row>
  );
}
/** A request that still needs a phone call. */
export function RequestRow({ v }: { v: Visit }) {
  return (
    <Row kind="ask" status="new" id={`v-${v.id}`}>
      <div className="who"><b>{v.name}</b><Phone mobile={v.mobile} /><small><span>{longDay(v.day)}</span><span>{offices[v.office].name}</span>{v.clock && <span className="state">ساعت {faDigits(v.clock)} را خواسته</span>}{v.link && <span>از {v.link}</span>}</small></div>
      <Act action={step} className="set" now="gone"><Hidden id={v.id} to="confirmed" /><input type="time" name="clock" required defaultValue={v.clock ?? ""} aria-label={`ساعت نوبت ${v.name}`} step={300} /><button className="btn small" type="submit">قطعی شد</button></Act>
      <Act action={step} now="gone"><Hidden id={v.id} to="cancelled" /><button className="text" type="submit">لغو</button></Act>
    </Row>
  );
}
