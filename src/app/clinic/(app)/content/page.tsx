import { notFound, redirect } from "next/navigation";
import { treatments } from "@/content/treatments";
import { may } from "@/lib/ai";
import { faDigits, shortDay, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { voiceOn } from "@/lib/model";
import { channelsOf, connected } from "@/lib/inbound";
import { channels } from "@/lib/inbox";
import { allPieces, pieceOf, type Saved } from "@/lib/pieces";
import { REEL_SAID } from "@/lib/samples";
import { ORIGIN } from "@/lib/site";
import { piecePost } from "../../actions";
import { need } from "../../session";
import { Act } from "../../ui/client";
import { PieceEdit, ReelIn } from "../../ui/piece";
import { contentTabs, PieceOut, Posts, QuestionPage, Questions } from "../../ui/community/questions";
import { Empty, Hidden, Panel, Tabs, Top } from "../../ui/parts";
import { isOpen } from "@/lib/community";
import { waitingQuestions } from "@/lib/questions";
import { markOf } from "@/lib/same";

const state = (p: Saved) => (p.published_at ? "در سایت" : p.doubts.some((d) => !d.ok) ? `${faDigits(p.doubts.filter((d) => !d.ok).length)} مورد باید تأیید شود` : "پیش‌نویس");
/** From a reel to a caption, slides and a page, in her words. */
export default async function Content({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await need(), q = await searchParams, db = pool();
  if (s.role === "assistant") redirect("/clinic");
  if (q.view === "questions" && q.ask) return <QuestionPage s={s} id={q.ask} />;
  const view = q.view === "questions" || q.view === "posts" ? q.view : "pieces", tabs = async () => <Tabs guide="content-tabs" base="/clinic/content" now={view} items={await contentTabs(await waitingQuestions(db))} />;
  if (view !== "pieces") return <><Top title="محتوا" />{await tabs()}{view === "questions" ? <Questions s={s} /> : <Posts s={s} />}</>;
  const on = await may(db, "piece");
  if (q.id) {
    const p = await pieceOf(db, q.id);
    if (!p) notFound();
    const out = p.published_at && (await isOpen(db, "posts")), mine = await channelsOf(db), to = out ? [] : (["telegram", "bale"] as const).filter((c) => mine[c] && (demo() || connected(c)) && p.published_at && s.role === "doctor");
    return (
      <>
        <Top title={p.title || "بدون عنوان"} sub={state(p)}><a className="btn ghost" href="/clinic/content">همه</a>{p.published_at && p.slug && <a className="btn ghost" href={`/read/${p.slug}`} target="_blank" rel="noopener">دیدن در سایت</a>}{to.map((c) => p.posted[c] ? <span key={c} className="hint">در کانال {channels[c]} هست</span> : <Act key={c} action={piecePost} stay><Hidden id={p.id} to={c} /><button className="btn ghost" type="submit">فرستادن به کانال {channels[c]}</button></Act>)}</Top>
        <PieceEdit key={p.id} doctor={s.role === "doctor"} origin={ORIGIN.replace("https://www.", "")} treatments={treatments.map((t) => [t.slug, t.name])} piece={{ id: p.id, was: markOf(p.updated_at), said: p.said, title: p.title, caption: p.caption, slides: p.slides, body: p.body, doubts: p.doubts, slug: p.slug ?? "", treatment: p.treatment ?? "", published: Boolean(p.published_at), drafted: Boolean(p.body) && !p.published_at && +p.updated_at - +p.created_at < 1000 }} />
        {out && <PieceOut s={s} piece={p} />}
      </>
    );
  }
  const all = await allPieces(db);
  return (
    <>
      <Top title="محتوا" />
      {await tabs()}
      <div className="two">
        <Panel guide="content-list" title="نوشته‌ها" className="flush">
          {all.length ? <ul className="pieces">{all.map((p) => <li key={p.id}><a href={`/clinic/content?id=${p.id}`}><b>{p.title || p.said.slice(0, 60)}</b><small>{state(p)}، {shortDay(today(p.updated_at))}</small></a></li>)}</ul> : <Empty>هنوز نوشته‌ای نیست.</Empty>}
        </Panel>
        <Panel guide="content-new" title="از یک ریل تازه"><ReelIn on={on} voice={on && voiceOn()} sample={demo() ? REEL_SAID : undefined} /></Panel>
      </div>
    </>
  );
}
