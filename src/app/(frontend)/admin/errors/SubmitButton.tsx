'use client';

import { useFormStatus } from 'react-dom';
import e from './errors.module.css';

/** Running the checks takes seconds, so the button has to say it heard you. */
export function SubmitButton({ label, busy, about }: { label: string; busy: string; about?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={e.button} disabled={pending} aria-label={about && !pending ? `${label}: ${about}` : undefined}>
      {pending ? busy : label}
    </button>
  );
}
