import { offices } from "@/content/practice";
import { returnKind, returnsDue, type Return } from "@/lib/care";
import { addDays, faDigits, near, shortDay, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { itemName } from "@/lib/pricebook";
import { returnClose } from "../../actions";
import { need } from "../../session";
import { Act, Sheet } from "../../ui/client";
import { BookForm, Empty, Hidden, Panel, Phone, Top } from "../../ui/parts";

const invite = (r: Return) => {
  const o = offices[r.office];
  return `sms:+98${r.mobile.slice(1)}?&body=${encodeURIComponent(`سلام. از مطب دکتر مریم حاجی‌بابایی یادآوری می‌کنیم که وقت مراجعه‌ی بعدی شماست.\nبرای هماهنگی نوبت: ${o.phone}`)}`;
};

export default async function Returns() {
  const s = await need(), now = today(), list = await returnsDue(pool(), s.offices, addDays(now, 45), now);
  const parts: [string, Return[]][] = [
    ["وقتش گذشته", list.filter((r) => r.due < now)],
    ["این هفته", list.filter((r) => r.due >= now && r.due <= addDays(now, 7))],
    ["بعد از آن", list.filter((r) => r.due > addDays(now, 7))],
  ];
  return (
    <>
      <Top title="برگشت‌ها" sub="کسانی که وقت بررسی یا تکرار درمانشان رسیده است" />
      {!list.length && <Panel><Empty>تا ۴۵ روز آینده کسی در این فهرست نیست.</Empty></Panel>}
      {parts.filter(([, l]) => l.length).map(([title, l]) => (
        <Panel key={title} title={title} side={<span>{faDigits(l.length)}</span>} className="flush">
          <ul className="back">
            {l.map((r) => (
              <li key={r.id} className={r.booked ? "booked" : ""}>
                <div className="who"><a href={`/clinic/patients/${r.patient_id}`}><b>{r.name}</b></a><small><span>{returnKind[r.kind]}{r.item && ` ${itemName(r.item)}`}</span>{r.note && <span>{r.note}</span>}{s.offices.length > 1 && <span>{offices[r.office].name}</span>}</small></div>
                <span className="due">{near(r.due, now)}<small>{shortDay(r.due)}</small></span>
                {r.booked ? <span className="ok">نوبت دارد، {near(r.booked, now)}</span> : <Phone mobile={r.mobile} />}
                <div className="do">
                  {r.booked ? <Act action={returnClose}><Hidden id={r.id} how="done" /><button className="btn ghost small" type="submit">بستن</button></Act> : (
                    <>
                      <Sheet label="نوبت" title={`نوبت برای ${r.name}`} className="btn small"><BookForm offices={s.offices} who={{ id: r.patient_id, name: r.name, mobile: r.mobile }} office={r.office} day={r.due > now ? r.due : undefined} back={r.id} /></Sheet>
                      <a className="btn ghost small" href={invite(r)}>پیامک</a>
                      <Act action={returnClose}><Hidden id={r.id} how="later" /><button className="text" type="submit">هفته‌ی بعد</button></Act>
                      <Act action={returnClose}><Hidden id={r.id} how="dropped" /><button className="text" type="submit">نمی‌آید</button></Act>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      ))}
    </>
  );
}
