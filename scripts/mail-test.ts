/**
 * Sends one letter from the clinic's address to Resend's own test inbox, and one to the clinic's own address, to see
 * whether mail leaves and arrives. No other person receives anything:
 *   RESEND_API_KEY=… MAIL_FROM=… pnpm mail:test
 * During a build it runs only when the commit message holds [mail-test], and never stops the build. No key is printed.
 */
import { byMachine, fetchLetter, forUs, nameIn, ownWords, recentLetters, type Letter } from "../src/lib/mailbox";

if (!process.argv.includes("--if-asked") || /\[mail-test\]/.test(process.env.VERCEL_GIT_COMMIT_MESSAGE ?? "")) {
  const { RESEND_API_KEY: key, MAIL_FROM: from } = process.env;
  const ask = async (path: string, body?: object) => {
    const res = await fetch(`https://api.resend.com${path}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
    return { status: res.status, body: (await res.json().catch(() => ({}))) as { id?: string; message?: string; last_event?: string; data?: { name: string; status: string; region: string }[] } };
  };
  try {
    if (!key || !from) console.log("Mail test: RESEND_API_KEY or MAIL_FROM is missing");
    else {
      const at = /@([^>\s]+)/.exec(from)?.[1], list = await ask("/domains"), mine = list.body.data?.find((d) => d.name === at);
      console.log(`Mail test: from @${at}; domain ${mine ? `${mine.status}, ${mine.region}` : `not readable with this key (${list.status} ${list.body.message ?? ""})`}`);
      const sent = await ask("/emails", { from, to: ["delivered@resend.dev"], subject: "آزمایش", text: "آزمایش" });
      console.log(`Mail test: ${sent.body.id ? "taken by Resend" : `refused, ${sent.status} ${sent.body.message ?? ""}`}`);
      if (sent.body.id) {
        await new Promise((r) => setTimeout(r, 8000));
        const now = await ask(`/emails/${sent.body.id}`);
        console.log(`Mail test: ${now.body.last_event ?? `cannot follow it with this key (${now.status})`}`);
      }
      const own = /<([^>]+)>/.exec(from)?.[1] ?? from, mark = `آزمایش رسیدن ${Date.now()}`;
      await ask("/emails", { from, to: [own], subject: mark, text: `آزمایش\n\nOn Sun, Dec 27, 2026 مطب <${own}> wrote:\n> متن قبلی` });
      let got: Letter | undefined;
      for (let i = 0; i < 9 && !got; i++) { await new Promise((r) => setTimeout(r, 5000)); got = (await recentLetters(1)).find((l) => l.subject === mark); }
      const l = got && await fetchLetter(got.id);
      // Only the shape of our own test letter is printed.
      console.log(l ? `Mail test: arrived; ours ${forUs(l)}, from ourselves ${byMachine(l)}, name ${JSON.stringify(nameIn(l))}, words ${JSON.stringify(ownWords(l))}, vouched ${JSON.stringify(l.authentication)}, headers as ${typeof l.headers} ${Object.keys(l.headers ?? {}).slice(0, 12).join(" ")}` : "Mail test: the letter to ourselves did not arrive within 45 seconds");
    }
  } catch (e) { console.log("Mail test: no answer from Resend", (e as Error).message); }
}
