import type { Metadata } from "next";
import "./desk.css";

export const metadata: Metadata = { title: "پذیرش", robots: { index: false, follow: false } };

export default function DeskLayout({ children }: { children: React.ReactNode }) {
  return <div className="desk">{children}</div>;
}
