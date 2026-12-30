/** Reads whatever a phone calls a picture. What cannot be read is told apart, because each has its own next step. */
export class BadPicture extends Error { constructor(readonly said: string) { super("picture"); } }

async function kind(file: Blob) {
  const b = new Uint8Array(await file.slice(0, 32).arrayBuffer()), at = (i: number, n: number) => String.fromCharCode(...b.slice(i, i + n));
  return at(4, 4) === "ftyp" && /hei|hev|mif1|msf1/.test(at(8, 16)) ? "heic" : "";
}
/** An element that shows the picture. Some browsers can show a kind of picture that they cannot turn into a bitmap directly. */
async function shown(file: Blob) {
  const url = URL.createObjectURL(file), im = new Image();
  try { im.src = url; await im.decode(); return await createImageBitmap(im); } finally { URL.revokeObjectURL(url); }
}
export async function readPicture(file: Blob): Promise<ImageBitmap> {
  if (!file.size) throw new BadPicture("این فایل خالی است. شاید هنوز از فضای ابری پایین نیامده باشد. آن را یک بار در گالری باز کنید و دوباره انتخاب کنید.");
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { /* another way first */ }
  try { return await shown(file); } catch { /* and now the reason */ }
  throw new BadPicture((await kind(file).catch(() => "")) === "heic"
    ? "این مرورگر عکس‌های فشرده‌ی گوشی (HEIC) را باز نمی‌کند. همین‌جا با دوربین عکس بگیرید، یا در تنظیمات دوربین گوشی حالت سازگارتر (JPEG) را انتخاب کنید."
    : "این عکس خوانده نشد. شاید فایل ناقص است. عکس دیگری انتخاب کنید.");
}
