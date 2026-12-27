"use client";

import { startTransition, useLayoutEffect, useRef, type FormEvent } from "react";

/**
 * React empties a form after every action, also when the answer was "this is not right". Here a form is emptied only
 * once its work is done, so nobody types a visit twice because of one wrong date.
 */
export function useForm<S extends { error?: string }>(state: S, run: (f: FormData) => void) {
  const ref = useRef<HTMLFormElement>(null), first = useRef(state);
  useLayoutEffect(() => { if (state !== first.current && !state.error) ref.current?.reset(); }, [state]);
  return {
    ref,
    onSubmit: (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
      startTransition(() => run(data));
    },
  };
}
