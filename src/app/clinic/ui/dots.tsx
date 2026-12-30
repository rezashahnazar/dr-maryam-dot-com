import type { ReactNode } from "react";
import { lineVoid } from "../actions";
import { Act, Sheet } from "./client";
import { Hidden } from "./parts";

/** What else can be done with one row, behind three dots, so that a long list stays a list. */
export const Dots = ({ title, children }: { title: string; children: ReactNode }) => <Sheet icon className="dots" title={title} label={<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><g fill="currentColor"><circle cx="4" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="16" cy="10" r="1.6" /></g></svg>}>{children}</Sheet>;
/** Crossing something out always asks why, and the row stays where it was with a line through it. */
export const Cross = ({ id, table, action = lineVoid }: { id: string; table?: string; action?: typeof lineVoid }) => <Act action={action} className="stack" now="void"><Hidden id={id} table={table} /><label className="f"><span>چرا خط بخورد؟</span><input name="why" required minLength={3} maxLength={200} autoComplete="off" /></label><button className="btn danger wide" type="submit">خط بخورد</button></Act>;
