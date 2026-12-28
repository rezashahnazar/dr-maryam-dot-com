import { at, type Lang } from "@/content/lang";
import { words } from "@/content/words";
import type { Trail } from "@/lib/schema";

/** The way back up, over a page's heading. The page itself is last in the list, for search engines, and is not repeated here: the heading says it. */
export function Crumbs({ lang = "fa", trail }: { lang?: Lang; trail: Trail }) {
  return (
    <nav className="crumbs" aria-label={words[lang].path}>
      <ol>{trail.slice(0, -1).map(([name, path]) => <li key={path}><a href={at(lang, path)}>{name}</a></li>)}</ol>
    </nav>
  );
}
/** Every page starts from the opening page. */
export const trailTo = (lang: Lang, ...rest: Trail): Trail => [[words[lang].home, "/"], ...rest];
