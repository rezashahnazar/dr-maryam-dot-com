import mark from "@/assets/brand/mark.svg";

/** Her logo, drawing itself once around its own circle. Only at a few doors: coming in, being welcomed, being received, being lost. */
export const Drawn = ({ size = 56 }: { size?: number }) => <span className="drawn" aria-hidden="true" style={{ ["--s" as string]: `${size}px`, ["--m" as string]: `url("${mark.src}")` }} />;
/** Something is done: the tick is drawn, not shown. */
export const Tick = () => <svg className="done-tick" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M3 8.6l3.3 3.2L13 4.8" /></svg>;
