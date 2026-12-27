import { bySlug } from "@/content/treatments";
import type { Pair } from "@/lib/gallery";
import { Slide } from "./Slide";

/** Before and after, each pair under one line that moves. */
export function Pairs({ pairs, titles = true }: { pairs: readonly Pair[]; titles?: boolean }) {
  return (
    <ul className="pairs">
      {pairs.map((p) => {
        const name = bySlug(p.treatment)?.name ?? "";
        return (
          <li key={p.id}>
            <Slide before={`/before-after/${p.id}/before`} after={`/before-after/${p.id}/after`} name={name} width={p.width} height={p.height} />
            {titles && <h3><a href={`/treatments/${p.treatment}`}>{name}</a></h3>}
            <p>{p.apart} بعد{p.caption && `. ${p.caption}`}</p>
          </li>
        );
      })}
    </ul>
  );
}
