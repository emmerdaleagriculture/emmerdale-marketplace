'use client';

import { useState } from 'react';
import { useKeptForm } from '@/lib/keptForm';
import { clearClientNoteAction, withdrawClientQuoteAction } from './distribution-actions';
import type { FormState } from '@/lib/form';
import f from '@/components/forms/forms.module.css';

const EMPTY: FormState = {};

/**
 * RetractButton: takes a contractor's note off the customer's price card. Nothing reviews a
 * note before it is published, so this is the retraction — sat next to the
 * note itself rather than in the operator panel, because you decide to pull
 * one the moment you read it.
 *
 * Two steps, because job_events refuses an operator action without a reason
 * and because the note is already in front of the customer: the second click
 * is the one that does it.
 *
 * kind="price" is the same retraction for the whole price: it comes off the
 * customer's list (withdrawClientQuoteAction), and the contractor is
 * sent the reason as written, in their admin messages and by email
 * (sq_price_withdrawn), unless you tick the box because you've told them.
 */
const COPY = {
  note: { button: 'Clear', placeholder: 'Why are you pulling it?', busy: 'Clearing…', done: 'cleared' },
  price: { button: 'Withdraw', placeholder: 'Why? The contractor is sent this', busy: 'Withdrawing…', done: 'withdrawn' },
};

export function RetractButton({
  submissionId,
  clientQuoteId,
  kind = 'note',
}: {
  submissionId: string;
  clientQuoteId: string;
  kind?: 'note' | 'price';
}) {
  const [state, , pending, form] = useKeptForm(
    kind === 'price' ? withdrawClientQuoteAction : clearClientNoteAction,
    EMPTY,
  );
  const [asking, setAsking] = useState(false);
  const copy = COPY[kind];

  if (state.ok) return <small> · {state.message && kind === 'price' ? state.message : copy.done}</small>;

  if (!asking) {
    return (
      <button
        type="button"
        className={f.btnGhost}
        onClick={() => setAsking(true)}
        style={{ padding: '2px 8px', fontSize: 11, marginLeft: 8 }}
      >
        {copy.button}
      </button>
    );
  }

  return (
    <form {...form} style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <input type="hidden" name="submission_id" value={submissionId} />
      <input type="hidden" name="client_quote_id" value={clientQuoteId} />
      <input
        className={f.input}
        name="reason"
        placeholder={copy.placeholder}
        required
        maxLength={200}
        style={{ fontSize: 12, padding: '4px 8px', minWidth: 220 }}
      />
      {kind === 'price' && (
        <label style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}>
          <input type="checkbox" name="no_notify" value="1" />
          Don’t tell them
        </label>
      )}
      <button
        type="submit"
        className={f.btnGhost}
        disabled={pending}
        style={{ padding: '2px 8px', fontSize: 11 }}
      >
        {pending ? copy.busy : 'Confirm'}
      </button>
      <button
        type="button"
        className={f.btnGhost}
        onClick={() => setAsking(false)}
        style={{ padding: '2px 8px', fontSize: 11 }}
      >
        Cancel
      </button>
      {state.error && <small className={f.error}>{state.error}</small>}
    </form>
  );
}
