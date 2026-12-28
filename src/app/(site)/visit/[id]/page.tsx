import { Visit, visitMeta } from "@/components/pages/Visit";

export const metadata = visitMeta("fa");
export const dynamic = "force-dynamic";
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <Visit lang="fa" id={(await params).id} />; }
