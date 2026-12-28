import lockup from "@/assets/brand/lockup-header-burgundy.svg";

/** The pages before someone is inside. */
export const Door = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <main className="door"><img src={lockup.src} alt="دکتر مریم حاجی‌بابایی" width={199} height={40} /><h1>{title}</h1>{children}</main>
);
