import { Fragment } from "react";
import { audiences, eventIds, events, reasons, wordsOf, type EventId, type Why } from "@/content/notices";
import { faDigits, when } from "@/lib/days";
import { one, pool } from "@/lib/db";
import { isHub } from "@/lib/hub";
import { mailOn } from "@/lib/mail";
import { media } from "@/lib/media";
import { demo } from "@/lib/mode";
import { example, failures, findHeard, myChoices, numbers, timeline, type Heard } from "@/lib/notice-room";
import { groupOf, practiceOf, viaOf } from "@/lib/notify";
import { devicesOf, pushOn } from "@/lib/push";
import { ORIGIN } from "@/lib/origin";
import { Refused } from "@/lib/refused";
import type { Staff } from "@/lib/staff";
import { STAFF_QUIET } from "@/content/notices";
import { noticeAgain, noticeDrop, noticeLimits, noticeMine } from "../../actions";
import { Act } from "../../ui/client";
import { MediaRow, MyDevice, TestMine } from "../../ui/notices";
import { Empty, Hidden, Panel } from "../../ui/parts";
import { Time } from "../../ui/time";

const n = (x: number) => faDigits(x);

/** What one person here hears, by which way, at which hours, and on which of their devices. */
export async function MineView({ s }: { s: Staff }) {
  const db = pool(), [c, devices] = await Promise.all([myChoices(db, s), devicesOf(db, { staff: s.id })]), ways = [...media.values()].filter((m) => m.id !== "app" && c.rows.some((r) => r.media.some((x) => x.id === m.id)));
  const waits = c.rows.some((r) => r.media.some((m) => m.mayWait)), quiet = c.quiet === undefined ? STAFF_QUIET : c.quiet;
  if (isHub()) return <Panel title="خبرهای من" className="slim"><div className="stack"><p>اینجا خبرها داخل خود برنامه می‌آید. ایمیل و اعلان را از سایت تنظیم کنید.</p><div className="do start"><a className="btn" href={`${ORIGIN}/clinic/settings?view=mine`}>باز کردن در سایت</a></div></div></Panel>;
  return (
    <div className="two">
      <Panel guide="mine-choices" title="چه خبری، از چه راهی">
        <Act action={noticeMine} className="stack" stay>
          <div className="matrix" style={{ "--ways": ways.length } as React.CSSProperties}>
            <p aria-hidden="true"><span />{ways.map((m) => <b key={m.id}>{m.name}</b>)}</p>
            {c.rows.map((r) => <div key={r.id} role="group" aria-label={r.name}><span>{r.name}</span>{ways.map((w) => { const m = r.media.find((x) => x.id === w.id); return m ? <label key={w.id}><input type="checkbox" className="toggle" name="on" value={`${w.id}.${r.id}`} defaultChecked={m.on || m.summary} aria-label={w.name} /></label> : <i key={w.id} />; })}</div>)}
          </div>
          {waits && <label className="switch-line"><span><b>ایمیل درخواست‌ها و لغوها، یک‌جا</b><small>به جای هر بار، فقط در خلاصه‌ی صبح</small></span><input type="checkbox" className="toggle" name="summary" value="1" defaultChecked={c.rows.some((r) => r.media.some((m) => m.summary))} /></label>}
          <h3>ساعت سکوت</h3>
          <label className="switch-line"><span><b>شب‌ها گوشی‌ام زنگ نخورد</b><small>خبر می‌ماند و بعد از این ساعت می‌آید</small></span><input type="checkbox" className="toggle" name="quiet" value="1" defaultChecked={quiet !== null} /></label>
          <div className="cols"><label className="f"><span>از</span><Time name="from" value={(quiet ?? STAFF_QUIET).from} required /></label><label className="f"><span>تا</span><Time name="to" value={(quiet ?? STAFF_QUIET).to} required /></label></div>
          <label className="switch-line"><span><b>برای هشدار بیمار بیدارم کن</b></span><input type="checkbox" className="toggle" name="wakes" value="1" defaultChecked={c.wakes} /></label>
          <button className="btn" type="submit">ذخیره</button>
        </Act>
      </Panel>
      <Panel guide="mine-devices" title="دستگاه‌ها">
        <div className="stack">
          <MyDevice demo={!pushOn()} />
          {devices.length > 0 && <ul className="plain">{devices.map((d) => <li key={d.id}><span>{d.label || "یک دستگاه"}<small>{d.used_at ? `آخرین اعلان ${when(d.used_at)}` : `از ${when(d.created_at)}`}{d.shared && "، رایانه‌ی مشترک"}</small></span><Act action={noticeDrop} now="gone"><Hidden id={d.id} /><button className="text" type="submit">برداشتن</button></Act></li>)}</ul>}
          <TestMine />
        </div>
      </Panel>
    </div>
  );
}

const tabs = [["", "وضعیت"], ["events", "خبرها و متن‌ها"], ["limits", "ساعت و سقف"]] as const;
/** The control room: what went and what did not, every event with its ways and words, and the limits. */
export async function RoomView({ s, q }: { s: Staff; q: Record<string, string | undefined> }) {
  const tab = tabs.find(([k]) => k === q.tab)?.[0] ?? "", who = q.who || q.find;
  return (
    <div className="stack-panels">
      <nav className="tabs" data-guide="notices-tabs">{tabs.map(([k, name]) => <a key={k} href={`/clinic/settings?view=notices${k && `&tab=${k}`}`} aria-current={!who && k === tab ? "page" : undefined}>{name}</a>)}</nav>
      {who ? <One s={s} who={q.who} find={q.find} /> : tab === "events" ? <Events s={s} /> : tab === "limits" ? <Limits /> : <State days={q.days === "30" ? 30 : 7} />}
    </div>
  );
}

async function State({ days }: { days: 7 | 30 }) {
  const db = pool(), [x, bad, hook] = await Promise.all([numbers(db, days), failures(db), one<{ value: { events?: string[] } }>(db, "select value from clinic.settings where key = 'hook.email'")]);
  const loud = x.media.filter((m) => m.id !== "app"), top = Math.max(1, ...x.days.map((d) => Object.values(d.sent).reduce((a, b) => a + b, 0))), any = x.media.some((m) => m.sent + m.failed + m.waiting);
  const cell = (v: number, cls = "") => <td className={v ? cls : "soft"}>{n(v)}</td>;
  return (
    <>
      <div className="two">
        <Panel guide="notices-state" title="چه رفت و چه رسید" side={<span className="pick-days"><a href="/clinic/settings?view=notices" aria-current={days === 7 || undefined}>۷ روز</a><a href="/clinic/settings?view=notices&days=30" aria-current={days === 30 || undefined}>۳۰ روز</a></span>}>
          {!any ? <Empty>با اولین نوبت و پیام، اینجا می‌بینید چه رفته و چه رسیده است.</Empty> : (
            <>
              <table className="went"><thead><tr><th scope="col"><span className="sr">راه</span></th><th scope="col">رفت</th><th scope="col">رسید</th><th scope="col">باز شد</th><th scope="col">نرسید</th><th scope="col">در راه</th></tr></thead>
                <tbody>{x.media.map((m) => <tr key={m.id}><th scope="row">{m.id !== "app" && <i className={m.id} />}{m.name}</th>{cell(m.sent)}{m.id === "email" && !m.reached && m.sent && !hook?.value.events ? <td className="soft" title="برای دیدن این عدد، ایمیل را یک بار در «پیام‌های رسیده» وصل کنید">؟</td> : cell(m.reached)}{cell(m.opened)}{cell(m.failed, "bad")}{cell(m.waiting)}</tr>)}</tbody></table>
              <ol className="ticks" aria-label="ایمیل و اعلان در هر روز" data-long={days === 30 || undefined}>{x.days.map((d) => { const all = loud.reduce((k, m) => k + (d.sent[m.id] ?? 0), 0); return <li key={d.day} title={`${d.label}: ${loud.map((m) => `${n(d.sent[m.id] ?? 0)} ${m.name}`).join("، ")}${d.failed ? `، ${n(d.failed)} نرسید` : ""}`}>{d.failed > 0 && <em aria-hidden="true">!</em>}<div style={{ height: `${(all / top) * 100}%` }}>{loud.map((m) => (d.sent[m.id] ? <i key={m.id} className={m.id} style={{ flex: d.sent[m.id] }} /> : null))}</div><span>{faDigits(d.label.split(" ")[0]!)}</span></li>; })}</ol>
            </>
          )}
        </Panel>
        <Panel guide="notices-failed" title="نرسیده‌ها" className="flush">
          {bad.length ? <ul className="lines miss">{bad.map((f) => <li key={f.id}><span><b>{f.who}</b><small>{f.what}، {f.medium}: {reasons[f.why] ?? "فرستاده نشد"}، {when(f.at)}</small></span>{f.act === "again" ? <Act action={noticeAgain} now="gone"><Hidden id={f.id} /><button className="btn ghost small" type="submit">دوباره</button></Act> : <a className="btn ghost small" href={f.href}>{f.act === "address" ? "اصلاح نشانی" : "دیدن"}</a>}</li>)}</ul> : <Empty>همه‌ی خبرهای این ماه رسیده است.</Empty>}
        </Panel>
      </div>
      <div className="two">
        <Panel title="به تفکیک خبر" className="flush">
          {x.events.length ? <table className="went wide"><thead><tr><th scope="col">خبر</th><th scope="col">رفت</th><th scope="col">رسید</th><th scope="col">باز شد</th><th scope="col">نرسید</th></tr></thead><tbody>{x.events.map((e) => <tr key={e.id}><th scope="row">{e.name}{e.skipped.length > 0 && <small title={e.skipped.map((k) => `${n(k.n)} بار: ${reasons[k.why as Why] ?? k.why}`).join("\n")}>{n(e.skipped[0]!.n)} بار نرفت: {reasons[e.skipped[0]!.why as Why]}</small>}</th>{cell(e.sent)}{cell(e.reached)}{cell(e.opened)}{cell(e.failed, "bad")}</tr>)}</tbody></table> : <Empty>هنوز چیزی فرستاده نشده است.</Empty>}
        </Panel>
        <Panel guide="notices-one" title="یک نفر چه گرفت"><Find /></Panel>
      </div>
    </>
  );
}
const Find = ({ value = "" }: { value?: string }) => <form action="/clinic/settings" className="set"><input type="hidden" name="view" value="notices" /><input type="search" name="find" defaultValue={value} required minLength={2} placeholder="نام بیمار یا همکار" aria-label="نام" autoComplete="off" /><button className="btn ghost" type="submit">پیدا کن</button></form>;

async function One({ s, who, find }: { s: Staff; who?: string; find?: string }) {
  const db = pool();
  if (!who) {
    const list = await findHeard(db, find ?? "");
    return <Panel title="یک نفر چه گرفت" className="slim"><div className="stack"><Find value={find} />{list.length ? <ul className="plain">{list.map((p) => <li key={p.ref}><a href={`/clinic/settings?view=notices&who=${encodeURIComponent(p.ref)}`}><b>{p.name}</b><small>{p.staff ? "همکار" : "بیمار"}</small></a></li>)}</ul> : <p className="hint">کسی با این نام پیدا نشد.</p>}</div></Panel>;
  }
  try {
    const t = await timeline(db, s, who);
    return <Panel title={t.name} side={<a className="text" href="/clinic/settings?view=notices">برگشت</a>} className="flush slim">{t.items.length ? <HeardList items={t.items} /> : <Empty>هنوز چیزی برایش فرستاده نشده است.</Empty>}</Panel>;
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return <Panel title="یک نفر چه گرفت" className="slim"><div className="stack"><p>{e.message}</p>{who.startsWith("patient:") && <div className="do start"><a className="btn" href={`/clinic/patients/${who.slice(8)}`}>باز کردن پرونده</a></div>}</div></Panel>;
  }
}
/** Everything told to one person, each way with what became of it or why it was not used. */
export const HeardList = ({ items }: { items: Heard[] }) => (
  <ul className="got">{items.map((x) => <li key={x.id}><p><b>{x.name}</b><time dateTime={x.at.toISOString()}>{when(x.at)}</time></p><dl>{x.steps.map((k) => <div key={k.medium} data-state={k.state}><dt>{k.medium}</dt><dd>{k.said}{k.why && <small>{k.why}</small>}</dd></div>)}</dl>{x.over && <small>{x.over}</small>}</li>)}</ul>
);

async function Events({ s }: { s: Staff }) {
  const r = await practiceOf(pool()), list = eventIds.filter((id) => !events[id].quiet), ways = [...media.values()];
  const group = (title: string, parts: [string, (id: EventId) => boolean][]) => (
    <Panel title={title} className="flush">
      <div className="matrix flat" style={{ "--ways": ways.length } as React.CSSProperties}>
        {parts.map(([name, mine]) => <Fragment key={name}><p><span>{name}</span>{ways.map((m) => <b key={m.id} aria-hidden="true">{m.id === "app" && title === "به بیماران" ? "صفحه‌اش" : m.name}</b>)}</p>{list.filter(mine).map((id) => {
          const e = events[id], can = new Set([...e.via, ...(e.may ?? []), ...ways.filter((m) => !["app", "push", "email"].includes(m.id)).map((m) => m.id)]);
          const langs = e.given ? [] : (e.en ? ["fa", "en"] as const : ["fa"] as const).map((lang) => { const w = wordsOf(id, lang, r.words), b = wordsOf(id, lang); return { lang, now: { title: w.title, line: w.line, subject: w.letter?.subject ?? "", body: w.letter?.body ?? "" }, base: { title: b.title, line: b.line, subject: b.letter?.subject ?? "", body: b.letter?.body ?? "" }, sample: example(lang) as Record<string, string>, mine: Boolean(r.words[id]?.[lang]) }; });
          return <MediaRow key={id} id={id} name={e.name} side={e.note ?? ((e.also ?? []).length ? `و ${e.also!.map((a) => audiences[a]).join("، ")}` : "")} ways={ways.map((m) => ({ id: m.id, name: m.name, on: viaOf(r, id).includes(m.id), can: can.has(m.id) && !(m.id === "app" && e.to !== "patient") }))} langs={langs} staff={e.to !== "patient"} edit={e.to !== "patient" || s.role === "doctor"} bell={e.to === "patient" ? "پیامی از مطب دارید." : e.bell?.replace("{مطب}", "کرج") ?? ""} />;
        })}</Fragment>)}
      </div>
    </Panel>
  );
  return <div className="stack-panels" data-guide="notices-events">{group("به بیماران", [["نوبت، حساب و پاسخ مطب", (id) => events[id].to === "patient" && groupOf(id) === "visit"], ["مراقبت بعد از ویزیت", (id) => events[id].to === "patient" && groupOf(id) === "care"], ["خبر و پیشنهاد، فقط با بله‌ی خود بیمار", (id) => events[id].to === "patient" && groupOf(id) === "news"]])}{group("به همکاران", (["office", "doctor", "admin", "one"] as const).map((a) => [audiences[a], (id: EventId) => events[id].to === a]))}<p className="hint">کد ورود، دعوت همکار و خبر عوض شدن رمز همیشه با ایمیل می‌رود و خاموش نمی‌شود.</p></div>;
}

async function Limits() {
  const r = await practiceOf(pool());
  return (
    <Panel guide="notices-limits" title="ساعت و سقف" className="slim">
      <Act action={noticeLimits} className="stack" stay>
        <div className="f"><span>گوشی بیماران در این ساعت‌ها زنگ نمی‌خورد</span><div className="hours-pair"><Time name="quiet.from" value={r.quiet.from} required label="از" /><span>تا</span><Time name="quiet.to" value={r.quiet.to} required label="تا" /></div></div>
        <div className="f"><span>خبر و پیشنهاد فقط در این ساعت‌ها می‌رود</span><div className="hours-pair"><Time name="news.from" value={r.news.from} required label="از" /><span>تا</span><Time name="news.to" value={r.news.to} required label="تا" /></div></div>
        <div className="cols"><label className="f"><span>حداکثر خبر و پیشنهاد به هر نفر</span><input name="news.max" inputMode="numeric" defaultValue={n(r.news.max)} required /></label><label className="f"><span>در چند روز</span><input name="news.days" inputMode="numeric" defaultValue={n(r.news.days)} required /></label></div>
        <label className="f"><span>اگر پزشک هشدار را باز نکرد، بعد از چند دقیقه به نفر بعد خبر برسد</span><input name="climb" inputMode="numeric" defaultValue={n(r.climb)} required /></label>
        <button className="btn" type="submit">ذخیره</button>
      </Act>
      {!mailOn() && !demo() && <p className="notice">فرستادن ایمیل هنوز روشن نشده است.</p>}
    </Panel>
  );
}
