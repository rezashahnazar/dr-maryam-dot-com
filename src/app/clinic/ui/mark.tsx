/**
 * The sign of anything a model prepared: two discs, as in the site's opening, and what they share. While it works they
 * drift apart and meet again. It is drawn, never a letter or a star, and always in --ai.
 */
export function AiMark({ busy, quiet }: { busy?: boolean; quiet?: boolean }) {
  return (
    <svg className="aim" data-busy={busy || undefined} viewBox="0 0 20 14" width="17" height="12" {...(quiet ? { "aria-hidden": true } : { role: "img", "aria-label": "هوش مصنوعی" })}>
      <circle cx="7" cy="7" r="6" /><circle cx="13" cy="7" r="6" />
    </svg>
  );
}
