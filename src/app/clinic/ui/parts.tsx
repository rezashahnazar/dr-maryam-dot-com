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
import { PaySheet } from "./pay";
import { Time } from "./time";

/** Read once for a page, however many forms are on it. */
export const shut = cache(() => closuresFrom(pool()));

const number = new Intl.NumberFormat("fa-IR");
export const money = (n: number) => number.format(n);
export const Money = ({ n, unit = true }: { n: number; unit?: boolean }) => <span className="money"><bdi>{money(n)}</bdi>{unit && <i> تومان</i>}</span>;
export const Phone = ({ mobile }: { mobile: string }) => <a className="phone" href={`tel:${mobile}`}><bdi dir="ltr">{faDigits(`${mobile.slice(0, 4)} ${mobile.slice(4, 7)} ${mobile.slice(7)}`)}</bdi></a>;
export const Clock = ({ at }: { at: string | null }) => <bdi dir="ltr" className="clock">{at ? faDigits(at) : ""}</bdi>;

export function Top({ title, sub, children, guide }: { title: ReactNode; sub?: ReactNode; children?: ReactNode; guide?: string }) {
  return <header className="top"><div data-guide={guide}><h1>{title}{guide && <HelpAt at={guide} />}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="acts" data-guide={guide?.replace(/-top$/, "-new")}>{children}</div>}</header>;
}
/** `guide` is the name by which the guides point at this part. */
export function Panel({ title, side, children, className = "", guide }: { title?: ReactNode; side?: ReactNode; children: ReactNode; className?: string; guide?: string }) {
  return <section className={`panel ${className}`} data-guide={guide}>{title && <header><h2>{title}{guide && <HelpAt at={guide} />}</h2>{side}</header>}{children}</section>;
}
/** A part that waits closed: its name, and in one or two words how it stands. */
export function Fold({ title, side, children, guide, open }: { title: ReactNode; side?: ReactNode; children: ReactNode; guide?: string; open?: boolean }) {
  return <details className="fold" data-guide={guide} open={open}><summary><b>{title}</b>{side && <span>{side}</span>}</summary><div>{children}</div></details>;
}
const arrow = (d: string) => <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
/** Back and forward in time, around the name of where you are. */
export function Stepper({ label, back, next, home }: { label: ReactNode; back: string; next?: string | null; home?: string | null }) {
  return <nav className="stepper"><a href={back} aria-label="قبل">{arrow("M6 3.500l4.500 4.500L6 12.500")}</a><b>{label}</b>{next ? <a href={next} aria-label="بعد">{arrow("M10 3.500L5.500 8l4.500 4.500")}</a> : <i />}{home && <a className="home" href={home}>امروز</a>}</nav>;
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
          <label className="f"><span>ایمیل، برای یادآوری</span><input name="email" type="email" dir="ltr" maxLength={120} autoComplete="off" /></label>
        </>
      )}
      <div className="when"><SlotPicker staffOffices={mine} office={office} day={day} /><label className="f"><span>ساعت</span><Time name="clock" required value={walkin} /></label></div>
      <button className="btn wide" type="submit">{walkin ? "ثبت و باز کردن پرونده" : "ثبت نوبت"}</button>
    </Act>
  );
}

/** Two who come together stand beside each other in the day. */
const Along = ({ v }: { v: Pick<Visit, "pair"> }) => (v.pair ? <span>{v.pair.open ? "برای همراهش هم وقت نگه داشته شده" : "همراه دارد"}{v.pair.clock && `، ${faDigits(v.pair.clock)}`}</span> : null);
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
        {/* what is usual is not said */}
        <small>
          <Word of={{ arrived: statusName.arrived, missed: statusName.missed }} />
          {v.before === 0 && v.status === "confirmed" && <span>بار اول</span>}
          {v.owed > 0 && <span className="owes">{money(v.owed)} مانده</span>}
          {clash && <span className="bad">هم‌زمان با نوبت دیگر</span>}
          <Along v={v} />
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
        {v.status === "arrived" && file && (record ? <a className="btn small" href={file}>پرونده</a> : <PaySheet patient={v.patient_id!} name={v.name} visit={v.id} office={v.office} owed={v.owed} leaves />)}
        {v.status === "done" && v.owed > 0 && v.patient_id && <PaySheet patient={v.patient_id} name={v.name} visit={v.id} office={v.office} owed={v.owed} className="btn small ghost" />}
        <Sheet icon className="dots" title={v.name} label={<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><g fill="currentColor"><circle cx="4" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="16" cy="10" r="1.6" /></g></svg>}>
          <p className="line"><Phone mobile={v.mobile} /><span>{longDay(v.day)}، {offices[v.office].name}</span></p>
          {(v.before > 0 || v.link) && <p className="line"><span>{v.before > 0 && `مراجعه‌ی ${faDigits(v.before + 1)}`}</span><span>{v.link && `از ${v.link}`}</span></p>}
          <div className="stack">
            {v.status === "confirmed" && <a className="btn ghost wide" href={remind(v)}>پیامک یادآوری</a>}
            {file && <a className="btn ghost wide" href={file}>باز کردن پرونده</a>}
            {v.status === "arrived" && v.patient_id && <Step to="done" className="btn ghost wide">ویزیت تمام شد</Step>}
            {v.status === "arrived" && <Step to="confirmed" className="btn ghost wide" clock={v.clock}>هنوز نیامده</Step>}
            {v.status === "done" && <Step to="arrived" className="btn ghost wide">باز کردن دوباره‌ی ویزیت</Step>}
            {v.status === "missed" && <Step to="confirmed" className="btn ghost wide">برگرداندن</Step>}
            {v.status === "confirmed" && <Step to="missed" className="btn ghost wide">نیامد</Step>}
          </div>
          {(v.status === "confirmed" || v.status === "missed") && (
            <>
              <h3>تغییر روز یا ساعت</h3>
              <Act action={later} className="cols">
                <Hidden id={v.id} />
                <label className="f"><span>روز</span><select name="day" defaultValue={v.day}>{[...new Set([v.day, ...deskDays(v.office, closed)])].sort().map((d) => <option key={d} value={d}>{longDay(d)}</option>)}</select></label>
                <label className="f"><span>ساعت</span><Time name="clock" required value={v.clock ?? ""} /></label>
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
      <div className="who"><b>{v.name}</b><Phone mobile={v.mobile} /><small><span>{longDay(v.day)}</span><span>{offices[v.office].name}</span><Along v={v} /></small></div>
      <Act action={step} className="set" now="gone"><Hidden id={v.id} to="confirmed" /><Time name="clock" required value={v.clock ?? ""} label={`ساعت نوبت ${v.name}`} /><button className="btn small" type="submit">قطعی شد</button></Act>
      <Act action={step} now="gone"><Hidden id={v.id} to="cancelled" /><button className="text" type="submit">لغو</button></Act>
    </Row>
  );
}
