/**
 * Links that open at once. One listener for the whole page instead of a component per link, so every plain <a> has it, also
 * the ones that appear later, and all of them still work when scripts do not. A screen is fetched when a hand or the keyboard
 * comes near its link, and by the time it is pressed it is usually here.
 */
type Router = { push: (href: string) => void; prefetch: (href: string, o?: never) => void };
export type FastLinks = { inside: (u: URL) => boolean; go: (href: string, link: HTMLAnchorElement) => void; ready: (href: string) => void };

export const addressOf = (u: URL) => u.pathname + u.search;
const here = () => location.pathname + location.search;
const linkOf = (e: Event) => { const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]"); return a && !a.target && !a.hasAttribute("download") ? a : null; };

export function fastLinks({ inside, go, ready }: FastLinks) {
  const own = (a: HTMLAnchorElement) => { try { const u = new URL(a.href, location.href); return u.origin === location.origin && inside(u) ? u : null; } catch { return null; } };
  const near = (e: Event) => { const a = linkOf(e), u = a && own(a); if (u && addressOf(u) !== here()) ready(addressOf(u)); };
  const press = (e: MouseEvent) => {
    const a = linkOf(e);
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const u = own(a);
    if (!u || (u.hash && addressOf(u) === here())) return;
    e.preventDefault();
    // The screen that is already open goes back to its top.
    if (addressOf(u) === here()) scrollTo({ top: 0, behavior: "smooth" }); else go(addressOf(u) + u.hash, a);
  };
  const quiet = { passive: true } as const;
  document.addEventListener("pointerover", near, quiet); document.addEventListener("pointerdown", near, quiet); document.addEventListener("focusin", near); document.addEventListener("click", press);
  return () => { document.removeEventListener("pointerover", near); document.removeEventListener("pointerdown", near); document.removeEventListener("focusin", near); document.removeEventListener("click", press); };
}
/** The whole screen, not only its frame. */
export const fetchWhole = (router: Router, href: string, onOld?: () => void) => router.prefetch(href, { kind: "full", onInvalidate: onOld } as never);
