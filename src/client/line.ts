/**
 * The page's end of the open line. While it holds, news arrives within two seconds. Where it cannot be held, through an
 * old proxy or on a server that says no, `polls` says so and the page asks from time to time instead.
 */
export type Heard = { n?: string; v?: string; t?: string };
export function listen(url: string, hear: (x: Heard) => void, out: () => void) {
  let es: EventSource | null = null, on = false, tries = 0, wait: ReturnType<typeof setTimeout> | undefined;
  const close = () => { clearTimeout(wait); es?.close(); es = null; on = false; };
  const open = () => {
    if (es || typeof EventSource === "undefined") return;
    es = new EventSource(url);
    const take = (e: Event) => { on = true; tries = 0; hear(JSON.parse((e as MessageEvent<string>).data) as Heard); };
    for (const name of ["hello", "pulse", "told"]) es.addEventListener(name, take);
    es.addEventListener("out", () => { close(); out(); });
    es.onerror = () => {
      on = false;
      // The browser opens a line that ended by itself. One that was refused stays closed, and is tried again later.
      if (es?.readyState === 2) { close(); wait = setTimeout(open, Math.min(300_000, 20_000 * 2 ** tries++)); }
    };
  };
  return { open, close, get polls() { return !on; } };
}
