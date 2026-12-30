import { redirect } from "next/navigation";
import { isHub } from "@/lib/hub";
import { ORIGIN } from "@/lib/origin";
import { need } from "../../session";
import { may } from "@/lib/ai";
import { isOpen } from "@/lib/community";
import { pool } from "@/lib/db";
import { KeepTab } from "../../ui/growth/client";
import { ContentTabs, Posts, QuestionPage, Questions } from "../../ui/community/questions";
import { ReviewReply } from "../../ui/community/client";
import { Control } from "../../ui/growth/control";
import { Fill } from "../../ui/growth/fill";
import { Groups, NewGroup, People } from "../../ui/growth/groups";
import { GrowthHome } from "../../ui/growth/home";
import { Letters, NewCampaign, OneJourney } from "../../ui/growth/letters";
import { PlanView } from "../../ui/growth/plan";
import { NewLink, Sources } from "../../ui/growth/sources";
import { Panel, Tabs, Top } from "../../ui/parts";

const views = [["home", "خلاصه"], ["groups", "گروه‌ها"], ["letters", "ایمیل‌ها"], ["fill", "وقت خالی"], ["sources", "منبع بیماران"], ["plan", "محتوا"], ["control", "کنترل"]] as const;
/** Pages that stand under one of the tabs, and which. */
const under: Record<string, "plan" | "control"> = { questions: "plan", posts: "plan", reviews: "control" };
/** One room for everything that brings patients back, and new ones in. */
export default async function Growth({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await need(), q = await searchParams;
  if (s.role === "assistant") redirect("/clinic");
  if (isHub()) return <><Top title="رشد" /><Panel title="از سایت"><div className="stack"><p>ایمیل‌ها از سایت فرستاده و بازدیدها آنجا شمرده می‌شوند. این بخش را در سایت باز کنید.</p><div className="do start"><a className="btn" href={`${ORIGIN}/clinic/growth`}>باز کردن در سایت</a></div></div></Panel></>;
  if (q.view === "questions" && q.ask) return <QuestionPage s={s} id={q.ask} />;
  const part = q.view && Object.hasOwn(under, q.view) ? q.view : null, view = part ? under[part]! : views.find(([k]) => k === q.view)?.[0] ?? (q.view === "people" ? "people" : "home");
  if (view === "people") return <People s={s} of={q.of ?? "due"} />;
  if (view === "letters" && q.journey) return <OneJourney s={s} kind={q.journey} />;
  return (
    <>
      <Top title="رشد" guide="growth-top">{view === "groups" ? <NewGroup s={s} /> : view === "letters" ? <NewCampaign /> : view === "sources" ? <NewLink /> : null}</Top>
      <Tabs guide="growth-tabs" base="/clinic/growth" now={view} items={views.map(([k, name]) => [k, name])} />
      <KeepTab of={view} />
      {view === "home" && <GrowthHome s={s} />}
      {view === "groups" && <Groups s={s} />}
      {view === "letters" && <Letters s={s} />}
      {view === "fill" && <Fill s={s} />}
      {view === "sources" && <Sources s={s} over={q.over} />}
      {view === "plan" && <ContentTabs now={part ?? "plan"} />}
      {view === "plan" && !part && <PlanView month={q.month} />}
      {part === "questions" && <Questions s={s} />}
      {part === "posts" && <Posts s={s} />}
      {part === "reviews" && <ReviewReply ai={await may(pool(), "answer")} off={!(await isOpen(pool(), "reviews"))} />}
      {view === "control" && !part && <Control s={s} />}
    </>
  );
}
