import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { offices } from "@/content/practice";
import { priceGroups } from "@/content/price-list";
import { treatments as treatmentList } from "@/content/treatments";
import { hasReason, mayOpen, sees } from "@/lib/access";
import { aiOn, looseOf, planOf, readyBrief, switchedOff } from "@/lib/ai";
import { placeToday } from "@/lib/attention";
import { areas, returnKind, returnsOf, rules, treatmentsOf, type Treatment } from "@/lib/care";
import { faDigits, longDay, near, persianParts, shortDay, today, when } from "@/lib/days";
import { isId, pool } from "@/lib/db";
import { byEmail, followupsOf } from "@/lib/followups";
import { clinicalOn, demo } from "@/lib/mode";
import { voiceOn } from "@/lib/model";
import { ledger, methodName, methods, owedBy, type Method } from "@/lib/money";
import { clubRules, memberOf, moves, spendable } from "@/lib/club";
import { Born } from "@/app/me/enter";
import { ClubPart } from "../../../ui/clubpart";
import { timeline as heardBy } from "@/lib/notice-room";
import { lookedAt } from "@/lib/notify";
import { HeardList } from "../../settings/notices";
import { checkinsOf, intakeOf, intakeQuestions, passOf, signs } from "@/lib/passes";
import { consentName, consentsOf, notesOf, patientOf, warningsOf, type ConsentKind, type Note } from "@/lib/patients";
import { angles, photosOf, type Photo } from "@/lib/photos";
import { currentPrices, itemName } from "@/lib/pricebook";
import { Refused } from "@/lib/refused";
import { VISIT_SAID } from "@/lib/samples";
import { logOpen } from "@/lib/staff";
import { batches } from "@/lib/stock";
import { statusName, visitsOf, type Visit } from "@/lib/visits";
import { clubJoin, charge, consent, lineVoid, noteAdd, noteVoid, pageAnswer, passEnd, passMake, patientEdit, payment, planEnd, reason, returnAdd, returnClose, rxAdd, seen, step, treatVoid } from "../../../actions";
import { need } from "../../../session";
import { Act, Sheet, Toman } from "../../../ui/client";
import { After, Before, During } from "../../../ui/desk";
import { BookForm, Clock, Empty, Fold, Hidden, Money, Panel, Phone, Top, money } from "../../../ui/parts";
import { Compare, Look, PhotoAdd, type Shot } from "../../../ui/photos";
import { PairMaker } from "../../../ui/gallery";
import { TreatmentForm } from "../../../ui/treatment";
import { markOf } from "@/lib/same";
import { Was } from "../../../ui/was";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

/** A row that can be crossed out, with its reason asked first. */
const Cross = ({ action, fields, label = "خط زدن" }: { action: typeof noteVoid; fields: Record<string, string>; label?: string }) => (
  <details className="more"><summary>{label}</summary><Act action={action} className="set" now="void"><Hidden {...fields} /><input name="why" required minLength={3} placeholder="چرا؟" aria-label="دلیل" /><button className="btn danger small" type="submit">خط بخورد</button></Act></details>
);

function Done({ t, doctor }: { t: Treatment; doctor: boolean }) {
  return (
    <div className={`entry done-t${t.void_at ? " void" : ""}`}>
      <h3>{t.name}{t.amount ? <span>{faDigits(t.amount)} {t.unit}</span> : null}</h3>
      {t.areas.length > 0 && <p className="places">{t.areas.map((a) => <span key={a.area}>{a.area}{a.amount ? <b>{faDigits(a.amount)}</b> : null}</span>)}</p>}
      {t.product && <p className="lot">{t.product}، سری <bdi dir="ltr">{t.lot}</bdi>، انقضا <bdi dir="ltr">{t.expires?.slice(0, 7).replace("-", "/")}</bdi></p>}
      {t.note && <p>{t.note}</p>}
      {t.points.length > 0 && t.photo_id && (
        <Sheet label={`${faDigits(t.points.length)} نقطه روی عکس`} title={t.name} className="text">
          <div className="map still"><img src={`/clinic/photos/${t.photo_id}`} alt="" />{t.points.map((p, i) => <i key={i} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>{p.amount ? faDigits(p.amount) : ""}</i>)}</div>
        </Sheet>
      )}
      {t.void_at ? <small>خط خورده{t.void_why && `: ${t.void_why}`}</small> : doctor && <Cross action={treatVoid} fields={{ id: t.id }} />}
    </div>
  );
}
function Written({ n, doctor }: { n: Note; doctor: boolean }) {
  return (
    <div className={`entry${n.void_at ? " void" : ""}`}>
      {n.kind === "warning" && <h3>هشدار</h3>}
      <p className="body">{n.body}</p>
      {n.void_at ? <small>خط خورده{n.void_why && `: ${n.void_why}`}</small> : doctor && <Cross action={noteVoid} fields={{ id: n.id }} />}
    </div>
  );
}

export default async function PatientPage({ params, searchParams }: Props) {
  const s = await need(), { id } = await params, q = await searchParams, db = pool();
  if (!isId(id)) notFound();
  const p = await patientOf(db, id);
  if (!p) notFound();

  if (s.role === "admin" && !(await hasReason(db, s, id))) {
    return (
      <>
        <Top title="باز کردن پرونده" sub="پرونده‌ی بیمار با اعتماد به پزشک سپرده شده است. دلیل شما ثبت می‌شود و پزشک آن را می‌بیند." />
        <Panel className="slim"><Act action={reason} className="stack"><Hidden patient={id} /><label className="f"><span>چرا باید این پرونده باز شود؟</span><input name="reason" required minLength={8} maxLength={300} /></label><button className="btn" type="submit">ثبت دلیل و باز کردن</button></Act></Panel>
      </>
    );
  }
  try { await mayOpen(db, s, id); } catch (e) { if (e instanceof Refused) notFound(); throw e; }
  await logOpen(db, s.id, id);

  const doctor = s.role === "doctor", record = sees.record(s), done = sees.treatments(s), now = today(), here = placeToday(s, now);
  const [visits, notes, treatments, photos, consents, warnings, returns, lines, owed, pass, checkins, intake] = await Promise.all([
    visitsOf(db, s, id), record ? notesOf(db, id) : [], done ? treatmentsOf(db, id) : [], record ? photosOf(db, id) : [], done ? consentsOf(db, id) : [], done ? warningsOf(db, id) : [],
    returnsOf(db, id), ledger(db, id, s.offices), owedBy(db, id), done ? passOf(db, id) : undefined, done ? checkinsOf(db, id) : [], done ? intakeOf(db, id) : undefined,
  ]);
  const [off, loose, plan, checks] = record ? await Promise.all([switchedOff(db), looseOf(db, id), planOf(db, id), followupsOf(db, id)]) : [[], [], undefined, []];
  const ai = { brief: aiOn() && !off.includes("brief"), visit: aiOn() && !off.includes("visit"), plan: aiOn() && !off.includes("plan") }, ready = record && ai.brief ? await readyBrief(db, id) : null;
  const rulesOf = await clubRules(db), club = rulesOf.on ? await memberOf(db, id, rulesOf) : null, credit = club ? await spendable(db, id, owed) : 0;
  const visit = visits.find((v) => v.id === q.visit) ?? visits.find((v) => v.status === "arrived") ?? null;
  const live = visit && (visit.status === "arrived" || visit.status === "done") ? visit : null;
  const office = live?.office ?? here ?? (s.offices.includes(p.office) ? p.office : s.offices[0]!);
  const given = (k: ConsentKind) => consents.find((c) => c.kind === k)?.given ?? null;
  const shots: Shot[] = photos.map((f: Photo) => ({ id: f.id, angle: f.angle, angleName: angles[f.angle], width: f.width, height: f.height, day: shortDay(today(f.at)) }));
  const last = treatments.find((t) => !t.void_at), alarms = checkins.filter((c) => !c.seen_at && c.feeling !== "fine");
  if (alarms.length) await lookedAt(db, s, alarms.map((c) => `checkin:${c.id}`));
  const told = await heardBy(db, s, `patient:${id}`, 12);
  const age = p.birth_year ? persianParts(now)[0] - p.birth_year : null;

  let form: ReactNode = null;
  if (record && live) {
    const [prices, saved, boxes] = await Promise.all([currentPrices(), rules(db), batches(db, [office])]), at = office === "karaj" ? 0 : 1;
    form = (
      <TreatmentForm patient={id} visit={live.id} office={office} areas={areas}
        groups={priceGroups.map((g) => ({ name: g.name, items: g.items.map((i) => { const r = saved.find((x) => x.item === i.id), n = prices?.figures[i.id]?.[at]; return { id: i.id, name: i.name, toman: n ? n * 1000 : null, review: r?.review_days ?? null, repeat: r?.repeat_days ?? null, checks: r?.check_days ?? [] }; }) }))}
        batches={boxes.filter((b) => b.expires >= now).map((b) => ({ id: b.id, product: b.product, unit: b.unit, items: b.items, lot: b.lot, expires: b.expires.slice(0, 7).replace("-", "/"), left: b.left }))}
        photos={photos.map((f) => ({ id: f.id, angle: angles[f.angle], width: f.width, height: f.height }))} />
    );
  }

  /* everything that happened, day by day */
  type Entry = { day: string; at: number; node: ReactNode };
  const days = new Map<string, Entry[]>();
  const put = (day: string, at: Date | number, node: ReactNode) => days.set(day, [...(days.get(day) ?? []), { day, at: Number(at), node }]);
  for (const v of visits as Visit[]) if (!["new", "cancelled"].includes(v.status)) put(v.day, 0, <p key={v.id} className="came"><span>{statusName[v.status]}، مطب {offices[v.office].name}</span><Clock at={v.clock} /></p>);
  for (const n of notes) put(today(n.at), n.at.getTime(), <Written key={n.id} n={n} doctor={doctor} />);
  for (const t of treatments) put(t.day, 1, <Done key={t.id} t={t} doctor={doctor} />);
  for (const c of checkins) put(today(c.at), c.at.getTime(), <p key={c.id} className={`entry said-${c.feeling}`}>از صفحه‌ی بیمار: {c.feeling === "fine" ? "حالش خوب است." : [c.signs.map((x) => signs[x]).join("، "), c.body].filter(Boolean).join(". ")}</p>);
  for (const f of shots) { const day = today(photos.find((x) => x.id === f.id)!.at); put(day, 2, <Sheet key={f.id} label={<img src={`/clinic/photos/${f.id}`} alt={f.angleName} loading="lazy" />} title={f.angleName} className="shot"><Look shot={f} doctor={doctor} /></Sheet>); }
  const timeline = [...days.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));

  return (
    <>
      <Top title={p.name} sub={<>{age ? `${faDigits(age)} ساله، ` : ""}<Phone mobile={p.mobile} /></>}>
        {live?.status === "arrived" && <Act action={step}><Hidden id={live.id} to="done" /><button className="btn" type="submit">ویزیت تمام شد</button></Act>}
        <Sheet label="نوبت بعدی" title={`نوبت برای ${p.name}`}><BookForm offices={s.offices} who={p} office={office} day={returns[0]?.due} back={returns[0]?.id} /></Sheet>
      </Top>

      {warnings.length > 0 && <ul className="warn">{warnings.map((w) => <li key={w.id}>{w.body}</li>)}</ul>}
      {alarms.map((c) => (
        <div key={c.id} className={`alarm ${c.feeling}`}>
          <p><b>{c.feeling === "warning" ? c.signs.map((x) => signs[x]).join("، ") : "سؤال بیمار"}</b>{c.body && <span>{c.body}</span>}<small>{when(c.at)}</small></p>
          {c.feeling === "question" && s.role !== "admin" && <Sheet label="پاسخ" title={`پاسخ به ${p.name}`} className="btn small"><blockquote><p>{c.body}</p></blockquote><Act action={pageAnswer} className="stack" now="gone"><Hidden id={c.id} /><label className="f"><span>پاسخ</span><textarea name="reply" rows={5} required minLength={2} maxLength={2000} /></label><p className="hint">در صفحه‌ی خود بیمار خوانده می‌شود. روی گوشی‌اش فقط نوشته می‌شود که پیامی دارد.</p><button className="btn wide" type="submit">فرستادن</button></Act></Sheet>}
          {(doctor || c.feeling === "question") && <Act action={seen} now="gone"><Hidden id={c.id} /><button className={c.feeling === "question" ? "text" : "btn small"} type="submit">رسیدگی شد</button></Act>}
        </div>
      ))}

      {done && (last || returns.length > 0) && (
        <dl className="strip">
          {last && <div><dt>آخرین درمان، {near(last.day)}</dt><dd>{last.name}</dd></div>}
          {returns[0] && <div><dt>{returnKind[returns[0].kind]}، {near(returns[0].due)}</dt><dd>{returns[0].item ? itemName(returns[0].item) : returns[0].note || "پیگیری"}</dd></div>}
          <div><dt>{owed < 0 ? "بستانکار" : "مانده"}</dt><dd className={owed > 0 ? "owes" : ""}>{owed ? money(Math.abs(owed)) : "تسویه"}</dd></div>
        </dl>
      )}

      {intake && (
        <details className="panel more wide" open={intake.answers.yes.length > 0 || undefined}>
          <summary>پاسخ‌های پیش از ویزیت، {near(today(intake.at))}</summary>
          {intake.answers.yes.length ? <ul className="yes">{intake.answers.yes.map((k) => <li key={k}>{intakeQuestions[k as keyof typeof intakeQuestions] ?? k} <b>بله</b></li>)}</ul> : <p className="hint">به همه‌ی پرسش‌ها «خیر» گفته است.</p>}
          {intake.answers.note && <p>{intake.answers.note}</p>}
        </details>
      )}

      <div className="two record">
        <div className="col">
          {record && live && (
            <Panel guide="rec-visit" title={`ویزیت ${live.day === now ? "امروز" : longDay(live.day)}`} className="visit-path">
              <ol className="path">
                {(ai.brief || loose.length > 0) && <li><h3>مرور</h3><Before patient={id} on={ai.brief} auto={live.status === "arrived"} ready={ready ? ready.lines.map((l) => ({ text: l.text, when: shortDay(l.day) })) : null} loose={loose.map((l) => ({ id: l.id, quote: faDigits(l.quote), why: l.why, when: shortDay(today(l.at)) }))} /></li>}
                <li><h3>ثبت ویزیت</h3><During patient={id} visit={live.id} on={ai.visit} voice={ai.visit && voiceOn()} sample={demo() ? VISIT_SAID : undefined} /><h4>درمان انجام‌شده</h4>{form}<details className="more wide"><summary>کد رهگیری نسخه‌ی الکترونیک</summary><Act action={rxAdd} className="set"><Hidden patient={id} visit={live.id} /><input name="code" dir="ltr" inputMode="numeric" required maxLength={30} autoComplete="off" aria-label="کد رهگیری نسخه" /><button className="btn ghost small" type="submit">ثبت</button></Act></details></li>
                <li><h3>برنامه‌ی بیمار</h3><After key={plan?.id} patient={id} visit={live.id} on={ai.plan} now={plan && today(plan.signed_at) === now ? plan.body : ""} /></li>
              </ol>
              {demo() && <p className="hint">در نسخه‌ی نمایشی، متن‌های هوش مصنوعی از پیش نوشته شده‌اند.</p>}
            </Panel>
          )}
          {done && live && <Panel guide="rec-photo" title="عکس"><PhotoAdd patient={id} visit={live.id} angles={Object.entries(angles)} allowed={given("care") === true} last={record ? shots : []} />{record && shots.length > 1 && <details className="more wide"><summary>مقایسه‌ی قبل و بعد</summary><Compare shots={shots} /></details>}</Panel>}
          {!live && record && (ai.brief || loose.length > 0) && <Panel title="مرور"><Before patient={id} on={ai.brief} auto={false} ready={ready ? ready.lines.map((l) => ({ text: l.text, when: shortDay(l.day) })) : null} loose={loose.map((l) => ({ id: l.id, quote: faDigits(l.quote), why: l.why, when: shortDay(today(l.at)) }))} /></Panel>}
          {!live && record && shots.length > 1 && <Panel title="قبل و بعد"><Compare shots={shots} /></Panel>}
          {record && given("publication") && shots.length > 1 && <details className="panel more wide"><summary>انتشار قبل و بعد در سایت</summary><PairMaker patient={id} treatments={treatmentList.map((t) => [t.slug, t.name])} photos={shots.map((f) => ({ id: f.id, label: `${f.angleName}، ${f.day}` }))} /></details>}
          <Panel title="سابقه" className="history">
            {timeline.length ? timeline.map(([day, list]) => (
              <section key={day}><h3><time dateTime={day}>{shortDay(day)}</time><small>{near(day)}</small></h3><div>{list.sort((a, b) => a.at - b.at).map((e) => e.node)}</div></section>
            )) : <Empty>هنوز چیزی ثبت نشده است.</Empty>}
          </Panel>
        </div>

        <div className="col">
          <Panel guide="rec-pay" title="پرداخت">
            <Act action={payment} className="stack">
              <Hidden patient={id} visit={live?.id ?? visit?.id} office={office} />
              <div className="f"><span>مبلغ</span><Toman key={owed} name="toman" value={owed > 0 ? owed : null} required label="مبلغ" /></div>
              <div className="seg">{(Object.keys(methods) as Method[]).map((m, i) => <label key={m}><input type="radio" name="method" value={m} defaultChecked={i === 0} /><span>{methods[m]}</span></label>)}</div>
              <button className="btn wide" type="submit">ثبت پرداخت</button>
              {s.role !== "assistant" && <details className="more"><summary>برگشت پول</summary><label className="check"><input type="checkbox" name="refund" value="1" /><span>این مبلغ به بیمار برگردانده شد</span></label></details>}
            </Act>
            {credit > 0 && <Act action={payment}><Hidden patient={id} visit={live?.id ?? visit?.id} office={office} method="credit" toman={String(credit)} /><button className="btn ghost wide" type="submit">{money(credit)} از اعتبارش کم شود</button></Act>}
            <details className="more"><summary>هزینه‌ی دیگر</summary>
              <Act action={charge} className="stack"><Hidden patient={id} visit={live?.id ?? visit?.id} office={office} /><label className="f"><span>شرح</span><input name="label" required defaultValue="ویزیت" maxLength={120} /></label><div className="f"><span>مبلغ</span><Toman name="toman" required label="مبلغ" /></div><button className="btn ghost" type="submit">اضافه شود</button></Act>
            </details>
            {lines.length > 0 && (
              <ul className="lines">
                {lines.slice(0, 4).map((l) => (
                  <li key={l.id} className={`${l.type}${l.void_at ? " void" : ""}`}>
                    <span>{l.type === "payment" ? `${l.toman < 0 ? "برگشت پول، " : ""}${methodName[l.label as Method]}` : l.label}<small>{shortDay(l.day)}{l.by && `، ${l.by}`}</small></span>
                    <b>{l.type === "payment" ? money(-l.toman) : money(l.toman)}</b>
                    {!l.void_at && !l.treatment && (s.role !== "assistant" || l.type === "charge") && <Cross action={lineVoid} fields={{ id: l.id, table: l.type === "charge" ? "charges" : "payments" }} />}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <section className="panel flush folds">
            {rulesOf.on && s.role !== "admin" && (
              <Fold guide="rec-club" title="باشگاه" side={club ? <b>{money(club.ready)}</b> : "عضو نیست"}>
                {club ? <ClubPart id={id} m={club} boss={doctor} history={await moves(db, id)} /> : (
                  <Act action={clubJoin} className="stack"><Hidden patient={id} />
                    <Born /><label className="f"><span>معرف</span><input name="friend" placeholder="موبایل یا کارت" autoComplete="off" /></label>
                    <label className="check"><input type="checkbox" name="news" value="1" /><span>خبر و پیشنهاد برایش فرستاده شود</span></label>
                    <button className="btn wide" type="submit">عضو شود</button>
                  </Act>
                )}
              </Fold>
            )}
            <Fold guide="rec-returns" title="پیگیری‌ها" side={returns[0] ? near(returns[0].due) : "ندارد"}>
              {returns.length > 0 && <ul className="plain">{returns.map((r) => <li key={r.id}><span>{r.item ? `${returnKind[r.kind]} ${itemName(r.item)}` : r.note || "تماس"}<small>{shortDay(r.due)}{r.booked && "، نوبت دارد"}</small></span><Act action={returnClose} now="gone"><Hidden id={r.id} how="dropped" /><button className="text" type="submit">لازم نیست</button></Act></li>)}</ul>}
              <details className="more"><summary>پیگیری تازه</summary>
                <Act action={returnAdd} className="stack"><Hidden patient={id} office={office} /><div className="cols"><label className="f"><span>چند روز دیگر</span><input name="days" inputMode="numeric" required placeholder="۳۰" /></label><label className="f"><span>برای چه</span><input name="note" maxLength={300} autoComplete="off" /></label></div><button className="btn ghost" type="submit">ثبت</button></Act>
              </details>
            </Fold>

            {done && (
              <Fold guide="rec-warn" title="هشدار و رضایت" side={given("care") ? "رضایت دارد" : given("care") === null ? "پرسیده نشده" : "رضایت ندارد"} open={Boolean(live) && given("care") === null}>
                <ul className="plain">
                  {(Object.keys(consentName) as ConsentKind[]).map((k) => <li key={k}><span>{consentName[k]}</span><Act action={consent}><Hidden patient={id} kind={k} given={given(k) ? "no" : "yes"} /><button className={`tick-it${given(k) ? " on" : ""}`} type="submit" aria-pressed={Boolean(given(k))}>{given(k) ? "دارد" : given(k) === null ? "پرسیده نشده" : "ندارد"}</button></Act></li>)}
                </ul>
                <details className="more"><summary>هشدار تازه</summary>
                  <Act action={noteAdd} className="stack"><Hidden patient={id} visit={live?.id} kind="warning" /><label className="f"><span>حساسیت، دارو، بارداری</span><input name="body" required maxLength={300} autoComplete="off" /></label><button className="btn ghost" type="submit">ثبت هشدار</button></Act>
                </details>
              </Fold>
            )}

            {done && clinicalOn() && (
              <Fold guide="rec-page" title="صفحه‌ی خود بیمار" side={pass ? "باز" : "ندارد"}>
                <Act action={passMake} className="stack" stay><Hidden patient={id} /><button className="btn ghost" type="submit">{pass ? "لینک تازه" : "ساختن لینک"}</button></Act>
                {checks.length > 0 && <p className="line"><span>احوال‌پرسی بعدی</span><span>{shortDay(checks[0]!.due)}{!byEmail() || !p.email ? "، تلفنی" : ""}</span></p>}
                {plan && <details className="more"><summary>برنامه‌ی امضاشده</summary><p className="body">{plan.body}</p>{doctor && <Act action={planEnd}><Hidden patient={id} /><button className="text" type="submit">برداشتن از صفحه‌ی بیمار</button></Act>}</details>}
                {pass && <Act action={passEnd}><Hidden patient={id} /><button className="text" type="submit">بستن صفحه</button></Act>}
              </Fold>
            )}

            <Fold guide="rec-told" title="خبرهایی که گرفته" side={told.items[0] ? when(told.items[0].at) : "ندارد"}>
              {told.items.length > 0 ? <HeardList items={told.items} /> : <p className="hint">تأیید نوبت، یادآوری و هر خبر دیگری که برایش می‌رود اینجا می‌ماند، با اینکه رسید یا چرا نرفت.</p>}
            </Fold>

            <Fold title="مشخصات" side={p.link ? `از ${p.link}` : undefined}>
              <Act action={patientEdit} className="stack">
                <Hidden patient={id} /><Was of={markOf(p.name, p.mobile, p.birth_year, p.email)} />
                <label className="f"><span>نام و نام خانوادگی</span><input name="name" defaultValue={p.name} required minLength={3} maxLength={80} /></label>
                <div className="cols"><label className="f"><span>موبایل</span><input name="mobile" type="tel" dir="ltr" defaultValue={faDigits(p.mobile)} required /></label><label className="f"><span>سال تولد</span><input name="year" inputMode="numeric" defaultValue={p.birth_year ? faDigits(p.birth_year) : ""} /></label></div>
                <label className="f"><span>ایمیل</span><input name="email" type="email" dir="ltr" defaultValue={p.email ?? ""} maxLength={120} /></label>
                <label className="check"><input type="checkbox" name="news" value="1" defaultChecked={p.news} /><span>خبر و پیشنهاد می‌خواهد</span></label>
                <button className="btn ghost" type="submit">ذخیره</button>
              </Act>
            </Fold>
          </section>
        </div>
      </div>
    </>
  );
}
