/** Which agent, if any, something is being done through. The log writes it beside the person's name. */
import { AsyncLocalStorage } from "node:async_hooks";

export const through = new AsyncLocalStorage<{ agent: string }>();
