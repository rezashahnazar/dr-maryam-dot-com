/** Questions from the site and what goes to her channels. Whole parts, each given only who is looking, so they can stand under any heading of the menu. */
import { notFound } from "next/navigation";
import { topicName } from "@/content/community";
import { treatments } from "@/content/treatments";
import { may } from "@/lib/ai";
import { openParts } from "@/lib/community";
import { addDays, faDigits, longDay, shortDay, today, when } from "@/lib/days";
import { pool } from "@/lib/db";
import { followerCounts } from "@/lib/follow";
import { broughtBy, pictureLine, shareLink, wordsFor, type Kind } from "@/lib/passon";
import { openWays, postsList, postsOf, wayName, whenSaid, whySaid, type Post } from "@/lib/posts";
import { byTopic, questionOf, questionsIn, waitingQuestions } from "@/lib/questions";
import { shapeNames } from "@/lib/asked-ai";
import { markOf } from "@/lib/same";
import { ORIGIN } from "@/lib/site";
import type { Staff } from "@/lib/staff";
import { alarmIn } from "@/lib/warning";
import { askAside, askJoin, postAgain, postDrop } from "../../community-actions";
import { Act, Sheet } from "../client";
import { Empty, Fold, Hidden, Panel, Tabs, Top } from "../parts";
import { PassOn } from "@/components/ShareSheet";
import { AnswerEdit, SendOut, Turn } from "./client";

/** The calendar, what people ask and what goes to her channels: three pages of one tab. */
export async function ContentTabs({ now }: { now: string }) {
  const waiting = await waitingQuestions(pool());
  return <Tabs guide="content-tabs" base="/clinic/growth" now={now} items={[["plan", "تقویم"], ["questions", <>پرسش‌های سایت{waiting > 0 && <b className="n">{faDigits(waiting)}</b>}</>], ["posts", "کانال‌ها"]]} />;
}
const people = (n: number) => (n > 1 ? `${faDigits(n)} نفر` : "یک نفر");

export async function Questions({ s }: { s: Staff }) {
  const db = pool(), [fresh, done, aside, parts, follows] = await Promise.all([questionsIn(db, s), questionsIn(db, s, "answered"), questionsIn(db, s, "aside"), openParts(db), followerCounts(db)]), brought = await broughtBy(db, done.map((q) => `question:${q.id}`)), groups = byTopic(fresh), all = follows.reduce((n, f) => n + f.n, 0);
  return (
    <div className="two">
      <Panel guide="ask-list" title="منتظر پاسخ" className="flush" side={!parts.ask ? <a className="soft" href="/clinic/growth?view=control">در سایت بسته است</a> : undefined}>
        {groups.length ? groups.map((g) => (
          <section key={g.topic} className="q-group"><header><b>{g.name}</b><span>{people(g.asks)}</span></header>
            <ul>{g.all.map((q) => <li key={q.id}><a href={`/clinic/growth?view=questions&ask=${q.id}`}><b>{q.body}</b><small>{q.asks > 1 && <em>{people(q.asks)}</em>}{when(q.created_at)}{q.answer && "، پاسخ نیمه‌کاره"}</small></a></li>)}</ul></section>
        )) : <Empty>{parts.ask ? "پرسش تازه‌ای نیست. هر پرسش بدون نام و شماره اینجا می‌آید و تا امضا نکنید کسی آن را نمی‌بیند." : "وقتی «از دکتر بپرسید» را در «کنترل» باز کنید، پرسش‌ها بدون نام و شماره اینجا می‌آید."}</Empty>}
        {aside.length > 0 && <Fold title="کنار گذاشته" side={faDigits(aside.length)}><ul className="plain">{aside.map((q) => <li key={q.id}><span>{q.body}</span><Act action={askAside} now="gone"><Hidden id={q.id} back="1" /><button className="text" type="submit">برگردد</button></Act></li>)}</ul></Fold>}
      </Panel>
      <div className="col">
        <Panel title="پاسخ داده‌شده" className="flush">
          {done.length ? <ul className="pieces">{done.map((q) => { const n = brought.get(`question:${q.id}`); return <li key={q.id}><a href={`/clinic/growth?view=questions&ask=${q.id}`}><b>{q.title}</b><small>{shortDay(today(q.published_at!))}{n && n.opens > 0 && `، ${faDigits(n.opens)} بار از هم‌رسانی باز شد`}{n && n.asked > 0 && `، ${faDigits(n.asked)} نوبت`}</small></a></li>; })}</ul> : <Empty>هر پاسخی که امضا کنید، صفحه‌ی خودش را در سایت دارد.</Empty>}
        </Panel>
        {parts.topics && <Panel guide="ask-follow" title="دنبال‌کنندگان" side={<b>{faDigits(all)}</b>}>{all ? <ul className="plain facts">{follows.filter((f) => f.n).map((f) => <li key={f.topic}><span>{f.name}</span><b>{faDigits(f.n)}</b></li>)}</ul> : <Empty>هر کس موضوعی را در سایت دنبال کند، اینجا شمرده می‌شود. نشانی‌ها دیده نمی‌شود.</Empty>}</Panel>}
      </div>
    </div>
  );
}

export async function QuestionPage({ s, id }: { s: Staff; id: string }) {
  const db = pool(), q = await questionOf(db, s, id);
  if (!q || q.state === "joined") notFound();
  const [ai, parts, fresh, ways, posts] = await Promise.all([may(db, "answer"), openParts(db), questionsIn(db, s), openWays(db), postsOf(db, `question:${id}`)]), doctor = s.role === "doctor", others = fresh.filter((x) => x.id !== id), live = Boolean(q.published_at), poster = { over: "پرسش و پاسخ", title: q.title, text: pictureLine({ body: q.answer }) }, link = shareLink("question", q.id);
  return (
    <>
      <Top title={live ? q.title : "پرسش سایت"} sub={live ? `در سایت، ${shortDay(today(q.published_at!))}` : `${topicName(q.topic)}، ${people(q.asks)}`}><a className="btn ghost" href="/clinic/growth?view=questions">همه</a>{live && <a className="btn ghost" href={`/ask/${q.slug}`} target="_blank" rel="noopener">دیدن در سایت</a>}</Top>
      <div className="two">
        <Panel guide="ask-answer" title={live && s.role === "doctor" ? "پاسخ شما" : "پاسخ"}>
          <blockquote className="q-words"><p>{q.body}</p>{q.others.map((o, i) => <p key={i} className="soft">{o}</p>)}{alarmIn(`${q.body} ${q.others.join(" ")}`) && <p className="bad">در این پرسش علامت هشدار هست. در صفحه‌اش تلفن‌ها بالای پاسخ می‌آید.</p>}</blockquote>
          {q.hears > 0 && <p className="hint">{people(q.hears)} ایمیل گذاشته و همان لحظه‌ی انتشار خبردار می‌شود. نشانی‌ها بعد از آن پاک می‌شود.</p>}
          <AnswerEdit q={{ id: q.id, was: markOf(q.updated_at), title: q.title || (live ? "" : q.body.length <= 160 ? q.body : ""), answer: q.answer, topic: q.topic, treatment: q.treatment ?? "", slug: q.slug ?? "", doubts: q.doubts, drafted: q.drafted, published: live }} ai={ai} doctor={doctor} treatments={treatments.map((t) => [t.slug, t.name])} origin={ORIGIN.replace("https://www.", "")} />
          {!live && <div className="do start">
            {others.length > 0 && <Sheet label="با پرسش دیگری یکی است" title="یکی کردن دو پرسش" className="text"><p className="hint">کدام یکی بماند؟ شمار پرسنده‌ها جمع می‌شود.</p><ul className="plain">{others.slice(0, 40).map((o) => <li key={o.id}><span>{o.body}</span><Act action={askJoin}><Hidden id={q.id} into={o.id} /><button className="btn ghost small" type="submit">این بماند</button></Act></li>)}</ul></Sheet>}
            <Act action={askAside}><Hidden id={q.id} /><button className="text" type="submit">پاسخ نمی‌دهم، کنار برود</button></Act>
          </div>}
        </Panel>
        <div className="col">
          {live ? <>
            <Panel guide="ask-turn" title="از همین پاسخ">{(Object.keys(shapeNames) as (keyof typeof shapeNames)[]).map((k) => <Turn key={k} id={q.id} shape={k} name={shapeNames[k]} value={q.made[k] ?? ""} ai={ai} />)}</Panel>
            <Panel guide="posts-send" title={parts.posts ? "تصویر و کانال‌ها" : "تصویر استوری و پست"}>{parts.posts ? <SendOut about={`question:${q.id}`} words={wordsFor({ title: q.title, body: q.answer, caption: q.made.caption ?? "" })} poster={poster} link={link} ways={ways.map((w) => ({ id: w, name: wayName[w] }))} days={postDays()} doctor={doctor} /> : <PassOn poster={poster} words={wordsFor({ title: q.title, body: q.answer, caption: q.made.caption ?? "" }, 420)} link={link} />}{posts.length > 0 && <PostRows list={posts} doctor={doctor} />}</Panel>
          </> : <Panel title="بعد از امضا"><Empty>پاسخ صفحه‌ی خودش را در سایت می‌گیرد، و از همین‌جا متن ریل، کپشن و تصویر استوری می‌شود.</Empty></Panel>}
        </div>
      </div>
    </>
  );
}

export const postDays = (): [string, string][] => Array.from({ length: 21 }, (_, i) => { const d = addDays(today(), i); return [d, i === 0 ? "امروز" : i === 1 ? "فردا" : longDay(d)]; });
const stateSaid: Record<Post["state"], string> = { waiting: "در نوبت", sending: "در راه", sent: "رفت", unsure: "نامعلوم", failed: "نرفت", off: "برداشته شد" };
export const PostRows = ({ list, doctor }: { list: Post[]; doctor: boolean }) => (
  <ul className="post-rows">{list.map((p) => (
    <li key={p.id}><span><b>{p.title || "بدون عنوان"}</b><small>{wayName[p.channel]}، {whenSaid(p.sent_at ?? p.at)}{p.why && (p.state === "failed" || p.state === "unsure" || p.state === "off") && `. ${whySaid(p.why)}`}</small></span><em className={p.state === "failed" || p.state === "unsure" ? "bad" : p.state === "sent" ? "ok" : "soft"}>{stateSaid[p.state]}</em>
      {doctor && (p.state === "failed" || p.state === "unsure") && <Act action={postAgain} stay><Hidden id={p.id} /><button className="btn ghost small" type="submit">دوباره برود</button></Act>}
      {doctor && ["waiting", "failed", "unsure"].includes(p.state) && <Act action={postDrop} now="gone"><Hidden id={p.id} /><button className="text" type="submit">{p.state === "waiting" ? "نرود" : "بسته شود"}</button></Act>}</li>
  ))}</ul>
);
/** Everything that went to her channels, and what is still to go. */
export async function Posts({ s }: { s: Staff }) {
  const db = pool(), [list, ways, parts] = await Promise.all([postsList(db), openWays(db), openParts(db)]), wait = list.filter((p) => p.state !== "sent" && p.state !== "off"), done = list.filter((p) => p.state === "sent" || p.state === "off"), doctor = s.role === "doctor";
  return (
    <div className="two">
      <Panel guide="posts-list" title="در نوبت" className="flush" side={ways.length ? <span className="soft">{ways.map((w) => wayName[w]).join("، ")}</span> : undefined}>
        {wait.length ? <PostRows list={wait} doctor={doctor} /> : <Empty>{!parts.posts ? <>این بخش خاموش است. در <a href="/clinic/growth?view=control">پرسش، دعوت و هدیه</a> روشن می‌شود.</> : ways.length ? "چیزی در نوبت نیست. از صفحه‌ی هر نوشته یا پاسخ منتشرشده، با یک دکمه به کانال‌ها می‌رود." : <>هنوز کانالی وصل نیست. نشانی کانال را در <a href="/clinic/settings?view=channels">پیام‌های رسیده</a> بنویسید.</>}</Empty>}
      </Panel>
      <Panel title="رفته" className="flush">{done.length ? <PostRows list={done} doctor={doctor} /> : <Empty>آنچه به کانال‌ها رفته، با ساعتش اینجا می‌ماند.</Empty>}</Panel>
    </div>
  );
}
/** The same way out for a page made from a reel. */
export async function PieceOut({ s, piece }: { s: Staff; piece: { id: string; title: string; body: string; caption: string } }) {
  const db = pool(), about = `piece:${piece.id}`, [ways, posts] = await Promise.all([openWays(db), postsOf(db, about)]), kind: Kind = "piece";
  return <div className="two"><Panel guide="posts-send" title="تصویر و کانال‌ها"><SendOut about={about} words={wordsFor(piece)} poster={{ over: "خواندنی‌ها", title: piece.title, text: pictureLine(piece) }} link={shareLink(kind, piece.id)} ways={ways.map((w) => ({ id: w, name: wayName[w] }))} days={postDays()} doctor={s.role === "doctor"} />{posts.length > 0 && <PostRows list={posts} doctor={s.role === "doctor"} />}</Panel></div>;
}
