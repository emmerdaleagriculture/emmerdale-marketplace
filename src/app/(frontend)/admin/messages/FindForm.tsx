'use client';

import { useKeptForm } from '@/lib/keptForm';
import { emptyFormState } from '@/lib/form';
import { findByEmailAction } from './actions';
import f from '@/components/forms/forms.module.css';

/** Start a conversation with someone who isn't on the list yet. */
export function FindForm() {
  const [state, , pending, form] = useKeptForm(findByEmailAction, emptyFormState);
  return (
    <form {...form} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '12px 0 20px' }}>
      <input className={f.input} type="email" name="email" placeholder="Their email address" required style={{ minWidth: 260 }} />
      <button className={f.btnGhost} type="submit" disabled={pending}>
        {pending ? 'Finding…' : 'Write to them'}
      </button>
      {state.error && <small className={f.error}>{state.error}</small>}
    </form>
  );
}
