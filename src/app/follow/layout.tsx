import type { Metadata } from "next";
import { Root } from "@/components/Root";
import { rootMeta, rootViewport } from "@/lib/meta";

export const metadata: Metadata = { ...rootMeta("fa"), robots: { index: false, follow: false }, referrer: "no-referrer" };
export const viewport = rootViewport;
export default function Layout({ children }: { children: React.ReactNode }) { return <Root>{children}</Root>; }
