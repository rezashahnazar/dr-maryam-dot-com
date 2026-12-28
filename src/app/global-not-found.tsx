import type { Metadata } from "next";
import { Lost, lostTitle } from "@/components/pages/Lost";
import { Root } from "@/components/Root";
import { rootMeta, rootViewport } from "@/lib/meta";
import "./(site)/site.css";

export const metadata: Metadata = { ...rootMeta("fa"), title: `${lostTitle.fa} | ${rootMeta("fa").applicationName}`, robots: { index: false } };
export const viewport = rootViewport;
/** For addresses that lead nowhere. With several root layouts, this page has to bring its own document. */
export default function NotFound() { return <Root><Lost /></Root>; }
