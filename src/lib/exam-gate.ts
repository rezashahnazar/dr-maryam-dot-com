/** Whether the model and instructions in use now have passed their test. Kept apart, because the test itself uses the guide. */
import { VERSION } from "./ai";
import { one, type Q } from "./db";
import { modelLabel } from "./model";

export const lastPass = async (q: Q) => (await one<{ passed: boolean }>(q, "select passed from clinic.exams where model = $1 and version = $2 order by at desc limit 1", [modelLabel(), VERSION]))?.passed ?? false;
