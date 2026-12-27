import { notFound, redirect } from "next/navigation";
import { treatments } from "@/content/treatments";
import { may } from "@/lib/ai";
import { faDigits, shortDay, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { voiceOn } from "@/lib/model";
import { allPieces, pieceOf, type Saved } from "@/lib/pieces";
import { REEL_SAID } from "@/lib/samples";
import { ORIGIN } from "@/lib/site";
import { need } from "../../session";
import { PieceEdit, ReelIn } from "../../ui/piece";
import { Empty, Panel, Top } from "../../ui/parts";

const state = (p: Saved) => (p.published_at ? "در سایت" : p.doubts.some((d) => !d.ok) ? `${faDigits(p.doubts.filter((d) => !d.ok).length)} مورد باید تأیید شود` : "پیش‌نویس");
/** From a reel to a caption, slides and a page, in her words. */
export default async function Content({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await need(), q = await searchParams, db = pool();
  if (s.role === "assistant") redirect("/clinic");
  const on = await may(db, "piece");
  if (q.id) {
    const p = await pieceOf(db, q.id);
    if (!p) notFound();
    return (
      <>
        <Top title={p.title || "بدون عنوان"} sub={state(p)}><a className="btn ghost" href="/clinic/content">همه</a>{p.published_at && p.slug && <a className="btn ghost" href={`/read/${p.slug}`} target="_blank" rel="noopener">دیدن در سایت</a>}</Top>
        <PieceEdit key={p.id} doctor={s.role === "doctor"} origin={ORIGIN.replace("https://www.", "")} treatments={treatments.map((t) => [t.slug, t.name])} piece={{ id: p.id, said: p.said, title: p.title, caption: p.caption, slides: p.slides, body: p.body, doubts: p.doubts, slug: p.slug ?? "", treatment: p.treatment ?? "", published: Boolean(p.published_at), drafted: Boolean(p.body) && !p.published_at && +p.updated_at - +p.created_at < 1000 }} />
      </>
    );
  }
  const all = await allPieces(db);
  return (
    <>
      <Top title="محتوا" sub="از یک ریل تا کپشن، اسلاید و صفحه‌ی سایت" />
      <div className="two">
        <Panel title="نوشته‌ها" className="flush">
          {all.length ? <ul className="pieces">{all.map((p) => <li key={p.id}><a href={`/clinic/content?id=${p.id}`}><b>{p.title || p.said.slice(0, 60)}</b><small>{state(p)}، {shortDay(today(p.updated_at))}</small></a></li>)}</ul> : <Empty>هنوز نوشته‌ای نیست.</Empty>}
        </Panel>
        <Panel title="از یک ریل تازه"><ReelIn on={on} voice={on && voiceOn()} sample={demo() ? REEL_SAID : undefined} /></Panel>
      </div>
    </>
  );
}
