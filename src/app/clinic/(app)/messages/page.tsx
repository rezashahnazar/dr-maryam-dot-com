import { redirect } from "next/navigation";
import { offices } from "@/content/practice";
import { treatments } from "@/content/treatments";
import { may, topics } from "@/lib/ai";
import { faDigits, when } from "@/lib/days";
import { pool } from "@/lib/db";
import { connected, isDirect } from "@/lib/inbound";
import { channels, links, messages, talks, type Channel, type Message, type Talk } from "@/lib/inbox";
import { clinicalOn, demo } from "@/lib/mode";
import { signs, unseen } from "@/lib/passes";
import { isHub } from "@/lib/hub";
import { ORIGIN } from "@/lib/site";
import { linkNew, linkSet, messageDone, messageHand, messageNew, pageAnswer, seen } from "../../actions";
import { lookedAt } from "@/lib/notify";
import { need } from "../../session";
import { Act, Row, Copy, Sheet } from "../../ui/client";
import { Answer } from "../../ui/ai-text";
import { Letter } from "../../ui/letter";
import { AiMark } from "../../ui/mark";
import { ReviewReply } from "../../ui/community/client";
import { isOpen } from "@/lib/community";
import { Empty, Hidden, money, Panel, Phone, Tabs, Top } from "../../ui/parts";

export default async function Messages({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  // The doctor and the admin have the links and the reviews in the room for growth, beside everything else that brings people in.
  const s = await need(), q = await searchParams, db = pool(), here = s.role === "assistant" || isHub(), reviews = here && (await isOpen(db, "reviews")), view = ["open", "done", "links", ...(reviews ? ["reviews"] : [])].includes(q.view ?? "") ? q.view! : "open";
  if (!here && q.view === "links") redirect("/clinic/growth?view=sources");
  if (!here && q.view === "reviews") redirect("/clinic/growth?view=reviews");
  const rows = view === "links" || view === "reviews" ? [] : await messages(db, s, view as "open" | "done"), list: Talk[] = view === "open" ? talks(rows) : rows.map((m) => ({ ...m, earlier: [] }));
  const sorts = await may(db, "triage");
  const goes = (m: Message) => Boolean(m.thread && isDirect(m.channel) && (demo() || connected(m.channel)));
  const letter = (m: Message) => m.channel === "email" && m.external_id && !demo() && connected("email") && <Letter id={m.id} />;
  const asked = view === "open" && clinicalOn() && s.role !== "admin" ? await unseen(db, s) : [];
  // Whoever has the list in front of them has seen what it holds, and nobody else is called for it.
  if (view === "open") await lookedAt(db, s, [...asked.map((c) => `checkin:${c.id}`), ...rows.map((m) => `message:${m.id}`)]);
  const mine = (m: Message) => (s.role === "doctor") === (m.need === "doctor");
  return (
    <>
      <Top title="پیام‌ها">
        <Sheet label="ثبت پیام" title="ثبت پیام" className="btn">
          <Act action={messageNew} className="stack">
            <div className="cols"><label className="f"><span>از کجا</span><select name="channel">{(Object.keys(channels) as Channel[]).filter((c) => c !== "page").map((c) => <option key={c} value={c}>{channels[c]}</option>)}</select></label><label className="f"><span>فرستنده</span><input name="who" required maxLength={80} autoComplete="off" /></label></div>
            <label className="f"><span>متن پیام</span><textarea name="body" rows={4} required maxLength={2000} /></label>
            <div className="cols"><label className="f"><span>پاسخ با</span><select name="need"><option value="assistant">دستیار</option><option value="doctor">پزشک</option></select></label><label className="f"><span>مطب</span><select name="office"><option value="">فرقی ندارد</option>{s.offices.map((o) => <option key={o} value={o}>{offices[o].name}</option>)}</select></label></div>
            <button className="btn wide" type="submit">ثبت</button>
          </Act>
        </Sheet>
      </Top>
      <Tabs guide="msg-tabs" base="/clinic/messages" now={view} items={[["open", "بی‌پاسخ"], ["done", "پاسخ داده‌شده"], ...(here ? [["links", "لینک‌های ریل"] as [string, string]] : []), ...(reviews ? [["reviews", "نظرها"] as [string, string]] : [])]} />
      {view === "links" ? <Links /> : view === "reviews" ? <ReviewReply ai={await may(db, "answer")} /> : (
        <>
          {asked.length > 0 && (
            <Panel title="از صفحه‌ی بیماران" className="flush"><ul className="inbox">{asked.map((c) => <Row key={c.id} kind="" status={c.feeling}><div><a href={`/clinic/patients/${c.patient_id}`}><b>{c.name}</b></a><small>{when(c.at)}</small></div><p>{[c.signs.map((x) => signs[x]).join("، "), c.body].filter(Boolean).join(". ")}</p><div className="do"><Phone mobile={c.mobile} />{c.feeling === "question" && <Sheet label="پاسخ" title={`پاسخ به ${c.name}`} className="btn small"><blockquote><p>{c.body}</p></blockquote><Act action={pageAnswer} className="stack" now="gone"><Hidden id={c.id} /><label className="f"><span>پاسخ</span><textarea name="reply" rows={5} required minLength={2} maxLength={2000} /></label><p className="hint">در صفحه‌ی خود بیمار خوانده می‌شود. روی گوشی‌اش فقط نوشته می‌شود که پیامی دارد.</p><button className="btn wide" type="submit">فرستادن</button></Act></Sheet>}{(s.role === "doctor" || c.feeling === "question") && <Act action={seen} now="gone"><Hidden id={c.id} /><button className="btn ghost small" type="submit">رسیدگی شد</button></Act>}</div></Row>)}</ul></Panel>
          )}
          <Panel guide="msg-list" className="flush">
            {list.length ? (
              <ul className="inbox">
                {[...list].sort((a, b) => Number(mine(b)) - Number(mine(a))).map((m) => (
                  <Row key={m.id} kind="" status={mine(m) || view === "done" ? "" : "other"}>
                    <div>{m.patient_id ? <a href={`/clinic/patients/${m.patient_id}`}><b>{m.who}</b></a> : <b>{m.who}</b>}<small>{channels[m.channel]}، {when(m.closed_at ?? m.created_at)}{m.office && `، ${offices[m.office].name}`}</small>{m.hint && !m.hint.line && <em>{topics[m.hint.topic]}</em>}{view === "open" && !mine(m) && <em>با {m.need === "doctor" ? "پزشک" : "دستیار"}</em>}</div>
                    {m.earlier.map((e) => <p key={e.id} className="soft">{e.body}{letter(e)}</p>)}
                    <p>{m.body}{letter(m)}</p>
                    {m.hint?.line && <p className="hint-line"><AiMark /><b>{topics[m.hint.topic]}</b>{m.hint.line}</p>}
                    {view === "open" && m.delivered_at && <p className="reply">جواب ثابت هشدار همان لحظه فرستاده شد.</p>}
                    {view === "done" ? m.reply && <p className={m.auto ? "reply ai" : "reply"}>{m.auto && <AiMark />}{m.reply}{m.auto ? <small>پاسخ خودکار از روی نوشته‌های سایت</small> : m.closer && <small>{m.closer}</small>}</p> : (
                      <div className="do">
                        {(s.role === "doctor" || m.need === "assistant") && (
                          <Sheet label={m.hint?.reply ? <><AiMark quiet />دیدن پاسخ آماده</> : "پاسخ"} title={`پاسخ به ${m.who}`} className={m.hint?.reply ? "btn small ai soft" : "btn small"}>
                            <blockquote>{[...m.earlier, m].map((e) => <p key={e.id}>{e.body}</p>)}</blockquote>
                            <Act action={messageDone} className="stack" now="gone"><Hidden id={m.id} /><Answer label={goes(m) ? "پاسخ" : "پاسخی که دادید"} value={m.hint?.reply ?? ""} draft={m.hint?.reply ? m.hint.id : ""} source={m.body} who={m.who} ask={sorts} copy={!goes(m)} />{goes(m) ? <p className="hint">پاسخ همین حالا در {channels[m.channel]} به {m.who} می‌رسد. اگر خالی بماند، پیام بدون پاسخ بسته می‌شود.</p> : <p className="hint">پاسخ را خودتان در {channels[m.channel]} بفرستید. اینجا فقط ثبت می‌شود.</p>}<button className="btn wide" type="submit">{goes(m) ? "فرستادن" : "پاسخ داده شد"}</button></Act>
                          </Sheet>
                        )}
                        <Act action={messageHand} now="other"><Hidden id={m.id} need={m.need === "doctor" ? "assistant" : "doctor"} /><button className="text" type="submit">{m.need === "doctor" ? "سپردن به دستیار" : "سپردن به پزشک"}</button></Act>
                      </div>
                    )}
                  </Row>
                ))}
              </ul>
            ) : <Empty>{view === "open" ? "پیام بی‌پاسخی نیست." : "هنوز پاسخی ثبت نشده است."}</Empty>}
          </Panel>
        </>
      )}
    </>
  );

  async function Links() {
    const all = await links(db);
    return (
      <div className="two">
        <Panel title="هر ریل به کجا رسید" className="flush">
          {all.length ? (
            <ul className="reach">
              {all.map((l) => (
                <li key={l.id} className={l.active ? "" : "void"}>
                  <div className="who"><b>{l.title}</b><small><bdi dir="ltr">{ORIGIN.replace("https://www.", "")}/r/{l.slug}</bdi></small></div>
                  <dl><div><dt>باز شد</dt><dd>{faDigits(l.opens)}</dd></div><div><dt>نوبت خواست</dt><dd>{faDigits(l.asked)}</dd></div><div><dt>آمد</dt><dd>{faDigits(l.came)}</dd></div>{s.role !== "assistant" && <div><dt>پرداخت</dt><dd>{money(l.toman)}</dd></div>}</dl>
                  <div className="do"><Copy text={`${ORIGIN}/r/${l.slug}`} className="btn ghost small">کپی لینک</Copy><Act action={linkSet}><Hidden id={l.id} on={l.active ? "no" : "yes"} /><button className="text" type="submit">{l.active ? "خاموش" : "روشن"}</button></Act></div>
                </li>
              ))}
            </ul>
          ) : <Empty>برای هر ریل یک لینک کوتاه بسازید و در استوری یا پروفایل بگذارید تا ببینید چند نفر واقعاً به مطب رسیدند.</Empty>}
        </Panel>
        <Panel title="لینک تازه">
          <Act action={linkNew} className="stack">
            <label className="f"><span>عنوان ریل</span><input name="title" required maxLength={80} autoComplete="off" /></label>
            <label className="f"><span>نشانی کوتاه، انگلیسی</span><input name="slug" dir="ltr" required placeholder="lip-filler" maxLength={40} autoComplete="off" /></label>
            <div className="cols"><label className="f"><span>در کدام شبکه</span><select name="channel">{(["instagram", "telegram", "bale", "whatsapp"] as const).map((c) => <option key={c} value={c}>{channels[c]}</option>)}</select></label><label className="f"><span>صفحه‌ی مقصد</span><select name="target"><option value="/">صفحه‌ی اصلی</option><option value="/book">رزرو نوبت</option><option value="/prices">قیمت‌ها</option>{treatments.map((t) => <option key={t.slug} value={`/treatments/${t.slug}`}>{t.name}</option>)}</select></label></div>
            <button className="btn wide" type="submit">ساختن لینک</button>
          </Act>
        </Panel>
      </div>
    );
  }
}
