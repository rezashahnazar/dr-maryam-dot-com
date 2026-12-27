import { doctor, offices } from "@/content/practice";
import { faDigits, longDay, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { counts, listRequests, type View, type Visit } from "@/lib/visits";
import { add, logout, update } from "./actions";
import { deskDays } from "./days";
import { Refresh } from "./Refresh";
import { requireDesk } from "./session";

export const dynamic = "force-dynamic";

const views: [View, string][] = [["waiting", "در انتظار تماس"], ["coming", "قطعی‌شده"], ["past", "گذشته و بسته"]];
const statusName = { new: "تازه", confirmed: "قطعی", visited: "آمد", missed: "نیامد", cancelled: "لغو شد" } as const;
const notes: Record<string, string> = {
  failed: "این تغییر انجام نشد. ساعت را وارد کنید، یا صفحه را تازه کنید.",
  added: "نوبت ثبت شد.",
  repeat: "برای این شماره، همین روز و مطب، از قبل درخواست باز هست.",
  bad: "فرم کامل نیست. مطب، روز، نام و موبایل را درست وارد کنید.",
};

function Row({ v, view, clash }: { v: Visit; view: View; clash: boolean }) {
  const open = v.status === "new" || v.status === "confirmed";
  const hidden = (to: string) => (
    <>
      <input type="hidden" name="id" value={v.id} />
      <input type="hidden" name="to" value={to} />
      <input type="hidden" name="view" value={view} />
    </>
  );
  return (
    <li className={`req ${v.status}`}>
      <div className="who">
        <h3>{v.name}</h3>
        <a href={`tel:${v.mobile}`}><bdi dir="ltr">{faDigits(v.mobile)}</bdi></a>
      </div>
      <div className="when">
        <span>مطب {offices[v.office].name}</span>
        {v.clock && <b>ساعت <bdi dir="ltr">{faDigits(v.clock)}</bdi></b>}
        <small>{statusName[v.status]}، {v.source === "web" ? "از سایت" : "تلفنی"}، کد <bdi dir="ltr">{v.code}</bdi></small>
        {clash && <small className="clash">این ساعت دو نوبت دارد</small>}
      </div>
      <div className="do">
        {open && (
          <form action={update} className="set">
            {hidden("confirmed")}
            <label>
              <span>ساعت</span>
              <input type="time" name="clock" defaultValue={v.clock ?? ""} required />
            </label>
            <button className="btn" type="submit">{v.status === "new" ? "قطعی شد" : "تغییر ساعت"}</button>
          </form>
        )}
        {v.status === "confirmed" && (
          <>
            <form action={update}>{hidden("visited")}<button className="ghost" type="submit">آمد</button></form>
            <form action={update}>{hidden("missed")}<button className="ghost" type="submit">نیامد</button></form>
          </>
        )}
        {(v.status === "visited" || v.status === "missed") && (
          <form action={update}>{hidden("confirmed")}<input type="hidden" name="clock" value={v.clock ?? ""} /><button className="ghost" type="submit">برگرداندن</button></form>
        )}
        {v.status === "cancelled" && <form action={update}>{hidden("new")}<button className="ghost" type="submit">باز کردن دوباره</button></form>}
        {open && (
          <details className="cancel">
            <summary>لغو</summary>
            <form action={update}>{hidden("cancelled")}<button className="ghost danger" type="submit">لغو شود</button></form>
          </details>
        )}
      </div>
    </li>
  );
}

export default async function Desk({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const desk = await requireDesk();
  const q = await searchParams;
  const view: View = views.find(([v]) => v === q.view)?.[0] ?? "waiting";
  const note = typeof q.m === "string" ? notes[q.m] : undefined;
  const p = pool();
  const [list, total] = await Promise.all([listRequests(p, desk.offices, view), counts(p, desk.offices)]);

  const days = [...new Set(list.map((v) => v.day))];
  const slot = (v: Visit) => `${v.office} ${v.day} ${v.clock}`;
  const booked = new Map<string, number>();
  for (const v of list) if (v.status === "confirmed" && v.clock) booked.set(slot(v), (booked.get(slot(v)) ?? 0) + 1);

  return (
    <>
      <Refresh />
      <header>
        <div>
          <h1>پذیرش {desk.scope === "all" ? "هر دو مطب" : `مطب ${offices[desk.scope].name}`}</h1>
          <p>{doctor.name}، امروز {longDay(today())}</p>
        </div>
        <form action={logout}><button className="ghost" type="submit">خروج</button></form>
      </header>

      <nav aria-label="فهرست‌ها">
        {views.map(([v, label]) => (
          <a key={v} href={`/desk?view=${v}`} aria-current={v === view ? "page" : undefined}>
            {label}
            {v !== "past" && <b>{faDigits(total[v])}</b>}
          </a>
        ))}
      </nav>

      {note && <p className="flash" role="status">{note}</p>}

      <details className="add">
        <summary>ثبت نوبت تلفنی</summary>
        <div>
          {desk.offices.map((o) => (
            <form key={o} action={add}>
              <h2>مطب {offices[o].name}</h2>
              <input type="hidden" name="office" value={o} />
              <label><span>روز</span><select name="day" required>{deskDays(o).map((d) => <option key={d} value={d}>{longDay(d)}</option>)}</select></label>
              <label><span>نام و نام خانوادگی</span><input name="name" required minLength={3} maxLength={80} autoComplete="off" /></label>
              <label><span>موبایل</span><input name="mobile" type="tel" inputMode="tel" dir="ltr" required maxLength={20} autoComplete="off" /></label>
              <label><span>ساعت (اگر قطعی است)</span><input type="time" name="clock" /></label>
              <button className="btn" type="submit">ثبت</button>
            </form>
          ))}
        </div>
      </details>

      <main>
        {days.length === 0 && <p className="empty">{view === "waiting" ? "درخواست تازه‌ای در انتظار نیست." : "چیزی در این فهرست نیست."}</p>}
        {days.map((d) => (
          <section key={d}>
            <h2>{longDay(d)}</h2>
            <ul>
              {list.filter((v) => v.day === d).map((v) => (
                <Row key={v.id} v={v} view={view} clash={v.status === "confirmed" && (booked.get(slot(v)) ?? 0) > 1} />
              ))}
            </ul>
          </section>
        ))}
      </main>
    </>
  );
}
