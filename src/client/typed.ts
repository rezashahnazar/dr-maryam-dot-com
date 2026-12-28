/**
 * What someone has typed and not sent yet. When a page has to be loaded again, because a new version came or because they
 * have to sign in once more, their words cross over with them: they lie in this tab's own memory only while the page is
 * away, and come back into the same fields. Passwords, codes, cards and files never do.
 */
const KEY = "typed", MINUTES = 20;
type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
type Word = { form: string; name: string; value: string; on?: boolean };
type Kept = { path: string; at: number; words: Word[]; /** Whoever lands elsewhere is brought back to the page. */ back?: boolean; say?: string };

/** In the order they were touched last: an office before its days, a day before its hours. */
const touched = new Set<Field>();
const isField = (x: EventTarget | null): x is Field => x instanceof HTMLInputElement || x instanceof HTMLTextAreaElement || x instanceof HTMLSelectElement;
const SECRET = /^(?:password|file|hidden|search|submit|button)$/, tick = (f: Field) => f.type === "radio" || f.type === "checkbox";
/** A box that stands alone has no name, and is known by what it is called on the screen. */
const nameOf = (f: Field) => (f.form && f.name ? f.name : f.form || tick(f) ? "" : f.getAttribute("aria-label") ? `@${f.getAttribute("aria-label")}` : "");
const carries = (f: Field) => Boolean(nameOf(f)) && !SECRET.test(f.type) && !/one-time-code|password|cc-/.test(f.getAttribute("autocomplete") ?? "") && !f.matches("[data-card]");
/** The same form on the next page: by the names in it, and by whose row it stands in. */
const formOf = (f: Field) => [...(f.form?.elements ?? [])].filter(isField).filter((x) => x.name && !/^(?:once|token|was|\$ACTION)/.test(x.name)).map((x) => (x.type === "hidden" ? `${x.name}=${x.value}` : x.name)).filter((x, i, all) => all.indexOf(x) === i).join().slice(0, 600);
const waiting = () => [...touched].filter((f) => f.isConnected && carries(f) && (tick(f) || f.value.trim()));
/** Whether loading this page again would cost someone their words. */
export const typed = () => waiting().some((f) => !tick(f));

const path = () => location.pathname + location.search;
/** False when this browser keeps nothing for a page, as some do in a private window. */
export function keepTyped(o: { back?: boolean; say?: string } = {}): boolean {
  try {
    const words = waiting().map((f): Word => ({ form: formOf(f), name: nameOf(f), value: f.value, ...(tick(f) && { on: (f as HTMLInputElement).checked }) }));
    sessionStorage.setItem(KEY, JSON.stringify({ path: path(), at: Date.now(), words, ...o } satisfies Kept));
    return true;
  } catch { return false; }
}
/** React hears a change only when the browser itself seems to have made it. */
function put(f: Field, w: Word) {
  if (tick(f)) { if ((f as HTMLInputElement).checked !== w.on) f.click(); return; }
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(f), "value")!.set!.call(f, w.value);
  for (const e of ["input", "change"]) f.dispatchEvent(new Event(e, { bubbles: true }));
}
function bring(words: Word[]) {
  const left = [...words], until = Date.now() + 10 * 60_000;
  const look = () => {
    for (let i = 0; i < left.length; ) {
      const w = left[i]!, f = [...document.querySelectorAll<Field>(w.name.startsWith("@") ? `[aria-label="${CSS.escape(w.name.slice(1))}"]` : `[name="${CSS.escape(w.name)}"]`)].find((x) => isField(x) && carries(x) && nameOf(x) === w.name && (!tick(x) || x.value === w.value) && formOf(x) === w.form);
      // An hour that is not here yet may appear once its day is chosen, so what was ticked after it waits as well.
      if (!f) { if (w.on !== undefined) break; i++; continue; }
      left.splice(i, 1); put(f, w);
    }
    if (!left.length || Date.now() > until) watch.disconnect();
  };
  const watch = new MutationObserver(() => requestAnimationFrame(look));
  watch.observe(document.body, { childList: true, subtree: true });
  look();
}
/** Listens to what is typed, and brings back what crossed over. `go` opens another page of the same part. */
export function rememberTyped(go: (href: string) => void, say: (words: string) => void) {
  const hear = (e: Event) => { if (isField(e.target)) { touched.delete(e.target); touched.add(e.target); } };
  // A form empties itself once its work is done.
  const done = (e: Event) => { for (const f of (e.target as HTMLFormElement).elements ?? []) touched.delete(f as Field); };
  document.addEventListener("input", hear, true); document.addEventListener("reset", done, true);
  let clock: ReturnType<typeof setTimeout> | undefined;
  try {
    const k = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Kept | null, fresh = k && Date.now() - k.at < MINUTES * 60_000;
    if (k && (!fresh || k.path === path())) sessionStorage.removeItem(KEY);
    if (k && fresh && k.path === path()) {
      // After the page has come alive, or React would put the empty fields back.
      clock = setTimeout(() => { bring(k.words); if (k.say) say(k.say); }, 60);
    } else if (k?.back && fresh && location.pathname === "/clinic" && /^\/clinic(?:[/?]|$)/.test(k.path)) {
      // Once. A page that sends them away again must not catch them in a circle.
      sessionStorage.setItem(KEY, JSON.stringify({ ...k, back: false } satisfies Kept));
      go(k.path);
    }
  } catch { /* no memory here, and nothing to bring back */ }
  return () => { clearTimeout(clock); document.removeEventListener("input", hear, true); document.removeEventListener("reset", done, true); };
}
