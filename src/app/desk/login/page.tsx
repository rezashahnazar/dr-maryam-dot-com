import { redirect } from "next/navigation";
import { doctor } from "@/content/practice";
import { login } from "../actions";
import { configured, currentDesk } from "../session";

export const dynamic = "force-dynamic";

const notes: Record<string, string> = {
  wrong: "رمز درست نیست.",
  rate: "تلاش‌های زیادی انجام شد. پانزده دقیقه بعد دوباره امتحان کنید.",
};

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (await currentDesk()) redirect("/desk");
  const { m } = await searchParams;
  return (
    <main className="login">
      <h1>پذیرش</h1>
      <p>{doctor.name}</p>
      {configured() ? (
        <form action={login}>
          <label className="field" htmlFor="password">رمز پذیرش</label>
          <input className="text ltr" id="password" name="password" type="password" autoComplete="current-password" required dir="ltr" />
          <p className="err" role="alert">{typeof m === "string" ? notes[m] : ""}</p>
          <button className="btn big wide" type="submit">ورود</button>
        </form>
      ) : (
        <p className="off">پذیرش آنلاین هنوز راه‌اندازی نشده است. پایگاه داده و رمز پذیرش باید در تنظیمات میزبانی سایت وارد شوند.</p>
      )}
    </main>
  );
}
