import { CARD, type Shape } from "@/lib/cardface";

/** The same shapes the printer gets, on the screen. */
export const Face = ({ shapes, label }: { shapes: readonly Shape[]; label: string }) => (
  <svg className="face" viewBox={`0 0 ${CARD.w} ${CARD.h}`} role="img" aria-label={label}>{shapes.map((s, i) => <path key={i} d={s.d} transform={`matrix(${s.m.join(" ")})`} fill={s.fill} fillRule={s.even ? "evenodd" : undefined} />)}</svg>
);
