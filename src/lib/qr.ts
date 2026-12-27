/** A QR code as rows of dark and light. Error correction Q, so a scratched card still reads. */
import qrcode from "qrcode-generator";

export function qrOf(text: string): boolean[][] {
  const q = qrcode(0, "Q");
  q.addData(text, "Byte");
  q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)));
}
