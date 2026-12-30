"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

const icon = (d: ReactNode) => <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
type Place = [path: string, name: string, icon: ReactNode];
/** The day, the practice, and growth. The four of the day that are opened all day long are the phone's own bar. */
const groups: { name: string; places: Place[] }[] = [
  { name: "روز", places: [
    ["/clinic", "امروز", icon(<><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.5 1.5M16.9 16.9l1.5 1.5M18.4 5.6l-1.5 1.5M7.1 16.9l-1.5 1.5" /></>)],
    ["/clinic/calendar", "تقویم", icon(<><rect x="4" y="5.5" width="16" height="14.5" rx="3" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></>)],
    ["/clinic/patients", "بیماران", icon(<><circle cx="12" cy="8.5" r="3.8" /><path d="M4.8 20c.6-3.6 3.5-5.6 7.2-5.6s6.6 2 7.2 5.6" /></>)],
    ["/clinic/messages", "پیام‌ها", icon(<path d="M5 5.5h14a1.6 1.6 0 0 1 1.6 1.6v8.3A1.6 1.6 0 0 1 19 17h-7l-4.4 3.4V17H5a1.6 1.6 0 0 1-1.6-1.6V7.1A1.6 1.6 0 0 1 5 5.5z" />)],
    ["/clinic/returns", "پیگیری‌ها", icon(<><path d="M20 12a8 8 0 1 1-2.6-5.9" /><path d="M20.4 3.6v4h-4" /></>)],
  ] },
  { name: "مطب", places: [
    ["/clinic/money", "حساب", icon(<><rect x="3.5" y="6" width="17" height="12.5" rx="3" /><path d="M3.5 10.5h17M7.5 15h3" /></>)],
    ["/clinic/stock", "انبار", icon(<><path d="M12 3.6l7.6 4v8.8l-7.6 4-7.6-4V7.600z" /><path d="M4.6 7.700l7.4 4 7.4-4M12 11.700v8.5" /></>)],
    ["/clinic/club", "باشگاه", icon(<><rect x="3.500" y="6" width="17" height="12.500" rx="3" /><path d="M12 15.300l-2.500-2.300a1.600 1.600 0 0 1 2.500-2 1.600 1.600 0 0 1 2.500 2z" /></>)],
  ] },
  { name: "رشد", places: [
    ["/clinic/growth", "رشد", icon(<><path d="M4 19.500h16" /><path d="M6.500 16v-3.500M12 16V9M17.500 16V5.500" /></>)],
  ] },
  { name: "تنظیمات", places: [
    ["/clinic/settings", "تنظیمات", icon(<><path d="M4 7.500h9M17.5 7.500H20M4 16.500h2.500M11 16.500h9" /><circle cx="15.2" cy="7.5" r="2.2" /><circle cx="8.7" cy="16.5" r="2.2" /></>)],
  ] },
];
/** One campaign and one article are pages of the room for growth. */
const inside = (at: string) => (/^\/clinic\/(?:campaigns|content)(?:\/|$)/.test(at) ? "/clinic/growth" : at);
const BAR = 4;

export function Nav({ dot, hide = [] }: { dot: Record<string, number>; hide?: string[] }) {
  const shown = groups.map((g) => ({ ...g, places: g.places.filter(([p]) => !hide.includes(p)) })).filter((g) => g.places.length), bar = new Set(shown[0]!.places.slice(0, BAR).map(([p]) => p));
  const at = inside(usePathname()), more = useRef<HTMLDetailsElement>(null);
  const here = (p: string) => (p === "/clinic" ? at === p : at.startsWith(p));
  useEffect(() => { more.current?.removeAttribute("open"); }, [at]);
  const link = ([p, name, svg]: Place) => (
    <a key={p} href={p} aria-current={here(p) ? "page" : undefined}>{svg}<span>{name}</span>{dot[p] ? <b>{dot[p]!.toLocaleString("fa-IR")}</b> : null}</a>
  );
  const rest = shown.map((g) => ({ ...g, places: g.places.filter(([p]) => !bar.has(p)) })).filter((g) => g.places.length);
  return (
    <nav className="rail-nav" aria-label="بخش‌ها">
      {shown[0]!.places.slice(0, BAR).map(link)}
      {rest.map((g) => <div key={g.name} className="rest" role="group" aria-label={g.name}>{g.places.map(link)}</div>)}
      <details ref={more} className={`rest-phone${rest.some((g) => g.places.some(([p]) => here(p))) ? " here" : ""}`}>
        <summary>{icon(<path d="M4.5 7h15M4.5 12h15M4.5 17h15" />)}<span>بیشتر</span></summary>
        <div>{rest.map((g) => <div key={g.name} role="group" aria-label={g.name}>{g.places.map(link)}</div>)}</div>
      </details>
    </nav>
  );
}
