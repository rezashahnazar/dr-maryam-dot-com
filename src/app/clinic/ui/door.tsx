import { Drawn } from "@/client/drawn";

/** The pages before someone is inside. */
export const Door = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <main className="door"><Drawn size={72} /><p className="whose">دکتر مریم حاجی‌بابایی</p><h1>{title}</h1>{children}</main>
);
