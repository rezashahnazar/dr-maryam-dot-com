/** Paints the tissue of the skin drawing away from the page, so scrolling and pressing never wait for it. */
import { SkinAtlas } from "./skin.js";

const here = self as unknown as { onmessage: ((e: MessageEvent<number>) => void) | null; postMessage(x: ImageBitmap, moved: Transferable[]): void };
here.onmessage = (e) => { const done = (SkinAtlas.tissue(e.data) as OffscreenCanvas).transferToImageBitmap(); here.postMessage(done, [done]); };
