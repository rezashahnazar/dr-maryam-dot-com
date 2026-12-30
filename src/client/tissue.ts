import { SkinAtlas } from "./skin.js";

/** The last one is kept: going from one treatment to the next, the drawing is there at once. */
let kept: { k: number; made: Promise<CanvasImageSource> } | undefined;
const here = (k: number) => SkinAtlas.tissue(k) as HTMLCanvasElement;

function beside(k: number) {
  return new Promise<CanvasImageSource>((done) => {
    // A browser without this, or one that will not start a worker, paints it here, as it always did.
    if (typeof OffscreenCanvas === "undefined" || typeof Worker === "undefined") return done(here(k));
    try {
      const w = new Worker(new URL("./tissue.worker.ts", import.meta.url), { type: "module" }), end = (x: CanvasImageSource) => { w.terminate(); done(x); };
      w.onmessage = (e: MessageEvent<ImageBitmap>) => end(e.data);
      w.onerror = (e) => { e.preventDefault(); end(here(k)); };
      w.postMessage(k);
    } catch { done(here(k)); }
  });
}
export const tissue = (k: number) => (kept?.k === k ? kept : (kept = { k, made: beside(k) })).made;
