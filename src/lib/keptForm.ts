'use client';

import { startTransition, useActionState, useEffect, useRef, type FormEvent } from 'react';

/**
 * Forms that keep what the user typed.
 *
 * React resets a `<form action={fn}>` once its action finishes, success or
 * not, so every uncontrolled box falls back to its defaultValue. A save that
 * fails validation then wipes what the user typed. Submitting through
 * onSubmit instead skips that reset. The pressed button goes into the
 * FormData, so `name`/`value` on a submit button (an "intent") still arrives.
 */
function formDataOf(e: FormEvent<HTMLFormElement>): FormData {
  e.preventDefault();
  const submitter = (e.nativeEvent as SubmitEvent).submitter;
  const fd = new FormData(e.currentTarget, submitter);
  // FormData's submitter argument is Safari 16.4+ / Chrome 112+; older
  // engines ignore it and the pressed button's intent would be lost (Post on
  // a receipt would save instead). Add it by hand when it is missing.
  if (submitter instanceof HTMLButtonElement || submitter instanceof HTMLInputElement) {
    if (submitter.name && !fd.has(submitter.name)) fd.append(submitter.name, submitter.value);
  }
  return fd;
}

/**
 * useActionState for a form, without the reset. Spread `form` onto the
 * <form> in place of `action={…}`. A form with its own onSubmit must also
 * set action={form.action}, and every path through its onSubmit must call
 * preventDefault (form.onSubmit does), or React runs the action and resets.
 *
 * `resetWhen`: clear the form after a result it returns true for, e.g. a
 * message composer or an "add another" form that should empty on success.
 * Never on failure.
 */
export function useKeptForm<S>(
  action: (prev: Awaited<S>, fd: FormData) => S | Promise<S>,
  initial: Awaited<S>,
  opts: { resetWhen?: (state: Awaited<S>) => boolean } = {},
) {
  const [state, dispatch, pending] = useActionState<S, FormData>(action, initial);
  const ref = useRef<HTMLFormElement>(null);
  const { resetWhen } = opts;
  const last = useRef(state);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (resetWhen?.(state)) ref.current?.reset();
  }, [state, resetWhen]);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    const fd = formDataOf(e);
    startTransition(() => dispatch(fd));
  };
  // `action` stays on the form as well: before hydration it is what posts
  // the form (otherwise the browser would GET the fields into the URL), and
  // once hydrated React skips it because onSubmit has prevented the submit,
  // and with it the reset.
  return [state, dispatch, pending, { ref, onSubmit, action: dispatch }] as const;
}
