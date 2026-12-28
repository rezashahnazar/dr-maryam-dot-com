import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { lostTitle } from "@/components/pages/Lost";

export const metadata: Metadata = { title: lostTitle.en, robots: { index: false } };
export const dynamic = "force-dynamic";
/** Every other address under /en, so that "not found" is said in English there. */
export default function Page() { notFound(); }
