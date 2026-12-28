import { Sooner, soonerMeta } from "@/components/pages/Sooner";

export const metadata = soonerMeta("en");
export const dynamic = "force-dynamic";
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ time?: string }> }) { return <Sooner lang="en" id={(await params).id} time={(await searchParams).time} />; }
