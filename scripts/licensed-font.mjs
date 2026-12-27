// Adds the licensed typeface to a build. The file is never in this repository, because its licence
// forbids sharing it. It is read from a private Blob store connected to the Vercel project, and only
// when the licence code is set. Anything missing means the open fonts, never a failed build.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";

const dir = new URL("../src/assets/fonts/licensed/", import.meta.url);
const out = new URL("main.woff2", dir);
// The variable web font. An upload from the dashboard may carry a random suffix.
const WANTED = /(^|\/)IRANYekanXVF(-[A-Za-z0-9]+)?\.woff2$/i;
const open = (why) => console.log(`fonts: open fonts (${why})`);

async function fromStore() {
  const { get, list } = await import("@vercel/blob");
  const { blobs } = await list();
  const found = blobs.find((b) => WANTED.test(b.pathname));
  if (!found) return null;
  const res = await get(found.pathname, { access: "private" });
  return res?.stream ? Buffer.from(await new Response(res.stream).arrayBuffer()) : null;
}

// Only the copy this script made. Anything else in the folder stays.
await rm(out, { force: true });
if (!process.env.FONT_LICENSE_CODE?.trim()) open("no FONT_LICENSE_CODE");
else {
  try {
    // LICENSED_FONT_FILE is for a local build on a computer that holds the licence.
    const bytes = process.env.LICENSED_FONT_FILE ? await readFile(process.env.LICENSED_FONT_FILE) : await fromStore();
    if (bytes?.subarray(0, 4).toString() !== "wOF2") open("the .woff2 file is not in the store");
    else {
      await mkdir(dir, { recursive: true });
      await writeFile(out, bytes);
      console.log("fonts: licensed family added");
    }
  } catch (error) {
    open(`could not read the store: ${error.message}`);
  }
}
