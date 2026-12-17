'use client';

import { useState } from 'react';
import { useKeptForm } from '@/lib/keptForm';
import { emptyFormState } from '@/lib/form';
import { recordHayPayoutAction, refundHayOrderAction, resolveHayProblemAction } from './actions';
import f from '@/components/forms/forms.module.css';
import h from '@/components/hay/hay.module.css';

export function PayoutForm({ orderId, owed }: { orderId: string; owed: string }) {
  const [state, , pending, kept] = useKeptForm(recordHayPayoutAction, emptyFormState);
  if (state.ok) return <p className={f.success}>{state.message}</p>;
  return (
    <form ref={kept.ref} action={kept.action} onSubmit={kept.onSubmit} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      <input type="hidden" name="order_id" value={orderId} />
      <input className={f.input} name="amount" defaultValue={owed} inputMode="decimal" style={{ width: 90 }} aria-label="Amount sent (£)" />
      <button className={f.btnPrimary} type="submit" disabled={pending}>
        {pending ? '…' : 'Paid'}
      </button>
      {state.error && <p className={f.error}>{state.error}</p>}
    </form>
  );
}

export function ResolveForm({ orderId }: { orderId: string }) {
  const [state, , pending, kept] = useKeptForm(resolveHayProblemAction, emptyFormState);
  if (state.ok) return <p className={f.success}>{state.message}</p>;
  return (
    <form ref={kept.ref} action={kept.action} onSubmit={kept.onSubmit} className={h.inlineForm}>
      <input type="hidden" name="order_id" value={orderId} />
      <button className={f.btnGhost} type="submit" disabled={pending}>
        {pending ? '…' : 'Resolved: pay supplier'}
      </button>
      {state.error && <p className={f.error}>{state.error}</p>}
    </form>
  );
}

export function RefundForm({ orderId, total }: { orderId: string; total: string }) {
  const [open, setOpen] = useState(false);
  const [state, , pending, kept] = useKeptForm(refundHayOrderAction, emptyFormState);
  if (state.ok) return <p className={f.success}>{state.message}</p>;
  if (!open) {
    return (
      <button type="button" className={f.btnGhost} onClick={() => setOpen(true)}>
        Refund…
      </button>
    );
  }
  return (
    <form ref={kept.ref} action={kept.action} onSubmit={kept.onSubmit} className={h.form} style={{ marginTop: 8 }}>
      <input type="hidden" name="order_id" value={orderId} />
      <input className={f.input} name="reason" placeholder="Reason (both sides see it)" required />
      <label className={f.checkRow}>
        <input type="checkbox" name="restock" />
        <span>Put the bales back on sale</span>
      </label>
      <div>
        <button className={f.btnDanger} type="submit" disabled={pending}>
          {pending ? 'Refunding…' : `Refund ${total} in full`}
        </button>
      </div>
      {state.error && <p className={f.error}>{state.error}</p>}
    </form>
  );
}
