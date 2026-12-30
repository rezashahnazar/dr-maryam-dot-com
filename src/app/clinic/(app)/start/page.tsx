import { redirect } from "next/navigation";
import { care, fillerWarning, treatments, type CareId } from "@/content/treatments";
import { officeIds, offices } from "@/content/practice";
import { priceGroups } from "@/content/price-list";
import { mayAnswer, questions, stages, type Stage } from "@/content/start";
import { clubRules } from "@/lib/club";
import { codesOn } from "@/lib/codes";
import { shortDay, faDigits, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { after, checkDays, nowOf, stepsFor, waits, type Step } from "@/lib/decide";
import { lastExam } from "@/lib/exam";
import { factsOf } from "@/lib/facts";
import { ORIGIN } from "@/lib/origin";
import { intakeQuestions } from "@/lib/passes";
import { currentPrices } from "@/lib/pricebook";
import { qrOf } from "@/lib/qr";
import { faDate } from "@/lib/prices";
import { hoursOf, hoursText, onlineOn } from "@/lib/schedule";
import { everyOfficeStaffed, invites, members, roleName } from "@/lib/staff";
import { alarmGroups } from "@/lib/warning";
import { aiExam, decideIt, factsSave, noteHandled, staffInvite } from "../../actions";
import { need } from "../../session";
import { Act, Toman } from "../../ui/client";
import { AiMark } from "../../ui/mark";
import { Hidden, money, Top } from "../../ui/parts";
import { OnPhone } from "../../ui/start";

const tick = <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
/** The model test runs from here too. */
export const maxDuration = 300;

/** The first days: one question on the screen, everything else a quiet list beside it. */
export default async function Start({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await need(), q = await searchParams, db = pool();
  if (s.role === "assistant") redirect("/clinic");
  const steps = await stepsFor(db, s), now = nowOf(steps), x = steps.find((v) => v.id === q.q);
  // The question has its own address, so an answer given halfway, like one of two invitations, does not turn the page.
  if (!x && !q.done && now) redirect(`/clinic/start?q=${now.next.id}`);
  const list = (Object.keys(stages) as Stage[]).map((k) => (
    <div key={k}><small>{stages[k].name}</small>{steps.filter((v) => v.stage === k).map((v) => (
      <a key={v.id} href={`/clinic/start?q=${v.id}`} aria-current={v.id === x?.id ? "page" : undefined} className={v.state}>{v.name}<i>{v.state === "done" ? <span aria-label="انجام شده">{tick}</span> : v.state === "noted" ? "یادداشت" : v.state === "again" ? "دوباره ببینید" : ""}</i></a>
    ))}</div>
  ));
  return (
    <>
      <Top title="شروع کار" />
      <div className="settings begin">
        <nav className="menu wide-only" aria-label="پرسش‌ها" data-guide="start-list">{list}</nav>
        <div>
          {x ? <Ask x={x} /> : <Rest />}
          <details className="menu narrow-only after" data-guide="start-list"><summary>همه‌ی پرسش‌ها</summary>{list}</details>
        </div>
      </div>
    </>
  );

  /** A part is finished, or everything is. */
  function Rest() {
    const stage = q.done && q.done in stages ? (q.done as Stage) : null, more = now && now.stage !== stage ? now : null, later = steps.filter((v) => v.stage === "anytime" && waits(v));
    return (
      <section className="panel quest" data-guide="start-ask">
        <span className="q-big-tick">{tick}</span>
        <h2>{stage ? stages[stage].done : "چیزی منتظر شما نیست"}</h2>
        {more ? <p>{more.stage === "patients" ? "پیش از آنکه بیماران از سایت و صفحه‌ی خودشان استفاده کنند، چند چیز هست که باید شما ببینید. عجله‌ای نیست؛ در صفحه‌ی «امروز» یادآوری می‌کنیم." : `هنوز ${faDigits(more.of - more.done)} پرسش از بخش اول مانده است.`}</p>
          : later.length > 0 && <p>{faDigits(later.length)} پرسش دیگر هست که هیچ عجله‌ای ندارد. هر وقت خواستید از «راهنما» به اینجا برگردید.</p>}
        <div className="do"><a className="btn" href="/clinic">رفتن به «امروز»</a>{(more ?? later[0]) && <a className="btn ghost" href={`/clinic/start?q=${more ? more.next.id : later[0]!.id}`}>ادامه‌ی پرسش‌ها</a>}</div>
      </section>
    );
  }

  async function Ask({ x }: { x: Step }) {
    const part = steps.filter((v) => v.stage === x.stage), i = part.indexOf(x), next = after(steps, x.id), mine = mayAnswer(x, s.role);
    return (
      <section className="panel quest" aria-labelledby="ask-title" data-guide="start-ask">
        <div className="quest-at"><small>{stages[x.stage].name}، {faDigits(i + 1)} از {faDigits(part.length)}</small><div className="progress" aria-hidden="true">{part.map((v) => <i key={v.id} className={v.id === x.id ? "at" : waits(v) ? "" : "on"} />)}</div></div>
        <h2 id="ask-title">{x.title}</h2>
        <p>{x.why}</p>
        {x.state === "again" && <p className="notice">طبق یادداشت شما اصلاح شد: «{x.note}». یک بار دیگر نگاه کنید.</p>}
        {x.state === "noted" && <div className="notice"><p>{s.role === "doctor" ? "یادداشت شما" : "یادداشت پزشک"}: «{x.note}»</p>{s.role === "admin" ? <Act action={noteHandled} stay><Hidden topic={x.id} /><button className="btn small" type="submit">اصلاح شد</button></Act> : <small>منتظر اصلاح است. بعد از آن دوباره نشانتان می‌دهیم.</small>}</div>}
        <Body x={x} mine={mine} />
        {!mine && x.state === "open" && <p className="hint">این را پزشک تأیید می‌کند.</p>}
        <footer>
          {x.state === "done" ? <p>ثبت شده است. هر وقت بخواهید می‌توانید عوضش کنید.</p> : x.state === "open" && <p>تا جواب نداده‌اید: {x.until}</p>}
          <a className="text" href={next ? `/clinic/start?q=${next.id}` : "/clinic"}>{next ? (x.state === "open" ? "بعداً جواب می‌دهم" : "پرسش بعدی") : "بازگشت به «امروز»"}</a>
        </footer>
      </section>
    );
  }

  async function Body({ x, mine }: { x: Step; mine: boolean }) {
    const say = (choice: string, label: string, cls = "btn") => mine && <Act action={decideIt} stay><Hidden topic={x.id} choice={choice} /><button className={cls} type="submit">{label}</button></Act>;
    /** What she wants changed goes to whoever looks after the texts, in her own words. */
    const change = (label = "نه، چیزی باید عوض شود", hint = "مثلاً: این را اضافه کنید، این جمله عوض شود") => mine && (
      <details className="more"><summary>{label}</summary><Act action={decideIt} className="stack" stay><Hidden topic={x.id} choice="note" /><textarea name="note" required maxLength={2000} placeholder={hint} aria-label={label} /><button className="btn ghost" type="submit">فرستادن</button></Act></details>
    );
    if (x.id === "team") {
      const [all, open] = await Promise.all([members(db), invites(db)]), team = all.filter((m) => m.active && m.id !== s.id), where = (o: readonly (keyof typeof offices)[]) => o.map((k) => offices[k].name).join(" و ");
      const here = team.some((m) => m.role === "assistant") || open.some((i) => i.role === "assistant");
      return (
        <>
          {(team.length > 0 || open.length > 0) && <ul className="q-facts-list">
            {team.map((m) => <li key={m.id}><b>{m.name}</b><small>{roleName[m.role]}{m.role === "assistant" && `، ${where(m.offices)}`}</small></li>)}
            {open.map((i) => <li key={i.id}><b><bdi dir="ltr">{i.email ?? "لینک دعوت"}</bdi></b><small>{roleName[i.role]}{i.role === "assistant" && `، ${where(i.offices)}`}، هنوز وارد نشده</small></li>)}
          </ul>}
          <Act action={staffInvite} className="stack" stay>
            <Hidden role="assistant" />
            <label className="f"><span>ایمیل دستیار{here && " بعدی"}</span><input name="email" type="email" dir="ltr" required={codesOn()} autoComplete="off" /></label>
            <div className="f where"><span>کدام مطب؟ یک یا هر دو</span><div className="seg">{officeIds.map((o) => <label key={o}><input type="checkbox" name="offices" value={o} /><span>{offices[o].name}</span></label>)}</div></div>
            <button className={here ? "btn ghost" : "btn"} type="submit">فرستادن دعوت</button>
          </Act>
          <p className="hint">دستیار از لینک داخل ایمیل وارد می‌شود و نام و رمزش را خودش می‌نویسد. بعداً هم می‌توانید در «تنظیمات، کارکنان» کسی را اضافه کنید یا حسابش را ببندید.</p>
          <div className="do">{here ? say("yes", "همین‌ها کافی است") : say("no", "فعلاً تنها کار می‌کنم", "btn ghost")}</div>
        </>
      );
    }
    if (x.id === "hours") {
      const hours = await hoursOf(db);
      return <><ul className="q-facts-list">{officeIds.map((o) => <li key={o}><b>{offices[o].name}</b><small>{offices[o].daysText}</small><span>{hoursText(o, hours) ?? "هنوز نوشته نشده"}</span></li>)}</ul><div className="do">{officeIds.every((o) => hoursText(o, hours)) ? <>{say("yes", "درست است")}<a className="btn ghost" href="/clinic/settings?view=hours&back=start">تغییر ساعت‌ها</a></> : <a className="btn" href="/clinic/settings?view=hours&back=start">نوشتن ساعت‌ها</a>}</div></>;
    }
    if (x.id === "prices") {
      const p = await currentPrices(), toman = (n: number | null | undefined) => (n ? faDigits((n * 1000).toLocaleString("en-US").replace(/,/g, "٬")) : "ندارد");
      if (!p) return <div className="do"><a className="btn" href="/clinic/settings?view=prices&back=start">نوشتن قیمت‌ها</a></div>;
      return (
        <>
          <p className="hint">فهرست {faDate(p.asOf)}، به تومان</p>
          <div className="q-peek" tabIndex={0} role="region" aria-label="فهرست قیمت‌ها"><table><thead><tr><th /><th>{offices.karaj.name}</th><th>{offices.tehran.name}</th></tr></thead>
            {priceGroups.map((g) => { const rows = g.items.filter((it) => p.figures[it.id]); return rows.length > 0 && <tbody key={g.id}><tr><th colSpan={3}>{g.name}</th></tr>{rows.map((it) => <tr key={it.id}><td>{it.name}</td><td>{toman(p.figures[it.id]![0])}</td><td>{toman(p.figures[it.id]![1])}</td></tr>)}</tbody>; })}</table></div>
          <div className="do">{say("yes", "درست است")}<a className="btn ghost" href="/clinic/settings?view=prices&back=start">تغییر قیمت‌ها</a></div>
        </>
      );
    }
    if (x.id === "facts") {
      const f = await factsOf(db);
      return (
        <Act action={factsSave} className="stack" stay>
          <div className="cols">{officeIds.map((o) => <label key={o} className="f"><span>شماره‌ی واحد مطب {offices[o].name}</span><input name={o} inputMode="numeric" maxLength={5} defaultValue={faDigits(f.unit[o] ?? "")} /></label>)}</div>
          <label className="f"><span>هزینه‌ی ویزیت</span><Toman name="visit" value={f.visit} /></label>
          <label className="f"><span>شماره‌ی نظام پزشکی</span><input name="council" inputMode="numeric" maxLength={8} defaultValue={faDigits(f.council ?? "")} /></label>
          <label className="check"><input type="checkbox" name="english" value="1" defaultChecked={f.english} /><span>مطب به بیمار انگلیسی‌زبان هم جواب می‌دهد</span></label>
          <button className="btn" type="submit">ذخیره</button>
        </Act>
      );
    }
    if (x.id === "phone") return <><OnPhone url={`${ORIGIN}/clinic`} code={qrOf(`${ORIGIN}/clinic`)} /><div className="do">{say("yes", "انجام شد")}{say("no", "لازم نیست", "btn ghost")}</div></>;
    if (x.id === "signs") return <><div className="q-told">{alarmGroups().map((g) => <div key={g.answer}><ul>{g.signs.map((v) => <li key={v}>{v}</li>)}</ul><p>{g.answer}</p></div>)}</div><div className="do">{say("yes", "تأیید می‌کنم")}</div>{change()}</>;
    if (x.id === "intake") return <><ol className="q-told-list">{Object.values(intakeQuestions).map((v) => <li key={v}>{v}</li>)}</ol><div className="do">{say("yes", "همین‌ها خوب است")}</div>{change()}</>;
    if (x.id === "care") {
      const names: Record<CareId, string> = { injection: "تزریق‌ها", procedure: "لیزر و جراحی کوچک", skin: "درمان پوست و مو" };
      return <><div className="q-told">{(Object.keys(care) as CareId[]).map((k) => <div key={k}><h3>{names[k]}</h3><p>پیش از درمان بگویید: {care[k].before.join("؛ ")}.</p><p>{care[k].urgent}</p>{k === "injection" && <p>{fillerWarning}</p>}</div>)}</div><div className="do">{say("yes", "تأیید می‌کنم")}</div>{change()}</>;
    }
    if (x.id === "checks") {
      const now = await checkDays(db);
      return (
        <>
          {mine && <Act action={decideIt} className="stack" stay><Hidden topic="checks" choice="yes" /><label className="f"><span>برای همه‌ی تزریق‌ها، چند روز بعد؟</span><input name="days" inputMode="text" placeholder="مثلاً ۲ و ۱۴" defaultValue={now.map((n) => faDigits(n)).join(" و ")} required /></label><button className="btn" type="submit">همین روزها پرسیده شود</button></Act>}
          <p className="hint">هنگام ثبت هر درمان می‌توانید روزها را عوض یا حذف کنید.</p>
          <div className="do">{say("no", "نه، برای هر درمان خودم انتخاب می‌کنم", "btn ghost")}</div>
        </>
      );
    }
    if (x.id === "online") {
      const [on, staffed, hours] = await Promise.all([onlineOn(db), everyOfficeStaffed(db, codesOn()), hoursOf(db)]), timed = officeIds.every((o) => offices[o].days.every((d) => hours[o][d]));
      const list: [string, boolean, string][] = [["در هر مطب کسی درخواست‌ها را می‌بیند", staffed, "/clinic/start?q=team"], ["ساعت هر دو مطب نوشته شده", timed, "/clinic/settings?view=hours&back=start"]];
      return <><ul className="q-facts-list">{list.map(([name, ok, href]) => <li key={name}><b>{name}</b><span className={ok ? "ok" : ""}>{ok ? "آماده" : <a className="text" href={href}>تکمیل</a>}</span></li>)}</ul>{on ? <div className="do">{say("no", "بستن رزرو آنلاین", "btn ghost")}</div> : <div className="do">{staffed && say("yes", "باز شود")}{say("no", "فعلاً بسته بماند", "btn ghost")}</div>}</>;
    }
    if (x.id === "club") {
      const r = await clubRules(db), rates = Object.values(r.rates).filter((n) => n > 0), some = (n: number, name: string) => (n > 0 ? [[name, <>{money(n)} تومان</>] as const] : []);
      const lines: (readonly [string, React.ReactNode])[] = [["اعتبار از هر پرداخت", rates.length ? `${faDigits(Math.min(...rates))} تا ${faDigits(Math.max(...rates))} درصد` : "ندارد"], ["سهم اعتبار در پرداخت بعدی", `تا ${faDigits(r.share)} درصد`], ["مهلت استفاده", `${faDigits(r.months)} ماه`], ...some(r.welcome, "هدیه‌ی عضویت"), ...some(r.birthday, "هدیه‌ی تولد"), ...some(r.back, "مراجعه‌ی به‌موقع")];
      return <><ul className="q-facts-list">{lines.map(([a, b]) => <li key={a}><b>{a}</b><span>{b}</span></li>)}</ul><div className="do">{r.on ? say("no", "بستن باشگاه", "btn ghost") : <>{say("yes", "باز شود")}{say("no", "فعلاً نه", "btn ghost")}</>}<a className="text" href="/clinic/club?view=rules">دیدن و تغییر قانون‌ها</a></div></>;
    }
    if (x.id === "answers") {
      const e = await lastExam(db);
      return (
        <>
          <ol className="q-told-list"><li>اول مدل هوش مصنوعی آزمون می‌دهد{e?.passed ? "، که قبول شده است" : ""}.</li><li>بعد خودتان در مطب از آن سؤال می‌پرسید و زیر هر جواب، «درست بود» یا «درست نبود» را می‌زنید.</li><li>وقتی بیشتر جواب‌ها درست بود، می‌توانید آن را برای بیماران باز کنید.</li></ol>
          <div className="do">{mine && (e?.passed ? <a className="btn" href="/clinic/settings?view=guide&back=start">امتحان کردن در مطب</a> : <Act action={aiExam} stay wait={290_000}><button className="btn ai" type="submit"><AiMark quiet />گرفتن آزمون، یکی دو دقیقه</button></Act>)}{say("no", "فعلاً نه", "btn ghost")}</div>
        </>
      );
    }
    if (x.id === "screen") return <><div className="do">{say("no", "خودم در ویزیت می‌پرسم")}</div>{change("پرسش‌نامه‌ی کوتاه می‌خواهم", "نام یا متن پرسش‌نامه‌ای که می‌پسندید")}</>;
    if (x.id === "texts") return <><ul className="q-links"><li><a href="/" target="_blank">صفحه‌ی اول</a></li>{treatments.map((t) => <li key={t.slug}><a href={`/treatments/${t.slug}`} target="_blank">{t.name}</a></li>)}</ul><div className="do">{say("yes", "خواندم، خوب است")}</div>{change("نه، جایی باید عوض شود", "نام صفحه و جمله‌ای که باید عوض شود")}</>;
    return null;
  }
}
