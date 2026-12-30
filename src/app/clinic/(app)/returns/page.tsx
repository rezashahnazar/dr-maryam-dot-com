import { offices } from "@/content/practice";
import { sees } from "@/lib/access";
import { returnKind, returnsDue, type Return } from "@/lib/care";
import { addDays, faDigits, near, shortDay, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { byEmail, unanswered } from "@/lib/followups";
import { clinicalOn } from "@/lib/mode";
import { itemName } from "@/lib/pricebook";
import { followHeard, returnClose } from "../../actions";
import { need } from "../../session";
import { Act, Row, Sheet } from "../../ui/client";
import { BookForm, Empty, Hidden, Panel, Phone, Top } from "../../ui/parts";

const invite = (r: Return) => {
  const o = offices[r.office];
  return `sms:+98${r.mobile.slice(1)}?&body=${encodeURIComponent(`سلام. از مطب دکتر مریم حاجی‌بابایی یادآوری می‌کنیم که وقت مراجعه‌ی بعدی شماست.\nبرای هماهنگی نوبت: ${o.phone}`)}`;
};

export default async function Returns() {
  const s = await need(), now = today(), [list, quiet] = await Promise.all([returnsDue(pool(), s.offices, addDays(now, 45), now), clinicalOn() && s.role !== "admin" ? unanswered(pool(), s.offices, now) : []]);
  const parts: [string, Return[]][] = [
    ["وقتش گذشته", list.filter((r) => r.due < now)],
    ["این هفته", list.filter((r) => r.due >= now && r.due <= addDays(now, 7))],
    ["بعد از آن", list.filter((r) => r.due > addDays(now, 7))],
  ];
  return (
    <>
      <Top title="پیگیری‌ها" />
      {quiet.length > 0 && (
        <Panel title="احوال‌پرسی تلفنی" side={<span>{faDigits(quiet.length)}</span>} className="flush">
          <ul className="back">{quiet.map((f) => (
            <Row key={f.id} kind="" status="">
              <div className="who"><a href={`/clinic/patients/${f.patient_id}`}><b>{f.name}</b></a><small><span>بعد از {itemName(f.item)}</span>{f.status === "sent" && <span>به ایمیل جواب نداده</span>}</small></div>
              <span className="due">{near(f.due, now)}<small>{shortDay(f.due)}</small></span>
              <Phone mobile={f.mobile} />
              <div className="do"><Act action={followHeard} now="gone"><Hidden id={f.id} /><button className="btn small" type="submit">صحبت کردیم</button></Act></div>
            </Row>
          ))}</ul>
        </Panel>
      )}
      {!list.length && !quiet.length && <Panel guide="ret-list"><Empty>تا ۴۵ روز آینده کسی در این فهرست نیست.</Empty></Panel>}
      {parts.filter(([, l]) => l.length).map(([title, l]) => (
        <Panel key={title} guide="ret-list" title={title} side={<span>{faDigits(l.length)}</span>} className="flush">
          <ul className="back">
            {l.map((r) => (
              <Row key={r.id} kind="" status={r.booked ? "booked" : ""}>
                <div className="who"><a href={`/clinic/patients/${r.patient_id}`}><b>{r.name}</b></a><small><span>{returnKind[r.kind]}{sees.treatments(s) && r.item && ` ${itemName(r.item)}`}</span>{s.role !== "admin" && r.note && <span>{r.note}</span>}{s.offices.length > 1 && <span>{offices[r.office].name}</span>}</small></div>
                <span className="due">{near(r.due, now)}<small>{shortDay(r.due)}</small></span>
                {r.booked ? <span className="ok">نوبت {near(r.booked, now)}</span> : <Phone mobile={r.mobile} />}
                <div className="do">
                  {r.booked ? <Act action={returnClose} now="gone"><Hidden id={r.id} how="done" /><button className="btn ghost small" type="submit">بستن</button></Act> : (
                    <>
                      <Sheet label="نوبت" title={`نوبت برای ${r.name}`} className={r.due <= now ? "btn small" : "btn ghost small"}><BookForm offices={s.offices} who={{ id: r.patient_id, name: r.name, mobile: r.mobile }} office={r.office} day={r.due > now ? r.due : undefined} back={r.id} /></Sheet>
                      <a className="btn ghost small" href={invite(r)}>پیامک</a>
                      <Act action={returnClose} now="gone"><Hidden id={r.id} how="later" /><button className="text" type="submit">هفته‌ی بعد</button></Act>
                      <Act action={returnClose} now="gone"><Hidden id={r.id} how="dropped" /><button className="text" type="submit">نمی‌آید</button></Act>
                    </>
                  )}
                </div>
              </Row>
            ))}
          </ul>
        </Panel>
      ))}
    </>
  );
}
