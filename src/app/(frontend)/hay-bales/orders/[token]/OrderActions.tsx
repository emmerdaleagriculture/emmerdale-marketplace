'use client';

import { useState } from 'react';
import { useKeptForm } from '@/lib/keptForm';
import { emptyFormState } from '@/lib/form';
import { confirmHayReceivedAction, reportHayProblemAction } from '../../actions';
import f from '@/components/forms/forms.module.css';
import h from '@/components/hay/hay.module.css';

/** "They arrived" and "Something's wrong", for a paid or fulfilled order. */
export function OrderActions({ token, fulfilled, way }: { token: string; fulfilled: boolean; way: string }) {
  const [confirmState, , confirming, confirmForm] = useKeptForm(confirmHayReceivedAction, emptyFormState);
  const [problemState, , reporting, problemForm] = useKeptForm(reportHayProblemAction, emptyFormState);
  const [showProblem, setShowProblem] = useState(false);

  if (confirmState.ok) return <p className={f.success}>{confirmState.message}</p>;
  if (problemState.ok) return <p className={f.success}>{problemState.message}</p>;

  return (
    <div>
      <form ref={confirmForm.ref} action={confirmForm.action} onSubmit={confirmForm.onSubmit} className={h.inlineForm}>
        <input type="hidden" name="token" value={token} />
        {confirmState.error && <p className={f.error}>{confirmState.error}</p>}
        <div className={h.rowActions}>
          <button className={f.btnYellow} type="submit" disabled={confirming}>
            {confirming ? 'Saving…' : way === 'delivery' ? 'My bales have arrived' : 'I’ve collected my bales'}
          </button>
          <button className={f.btnGhost} type="button" onClick={() => setShowProblem((v) => !v)}>
            {fulfilled ? 'Something’s wrong' : 'Report a problem'}
          </button>
        </div>
      </form>
      {showProblem && (
        <form ref={problemForm.ref} action={problemForm.action} onSubmit={problemForm.onSubmit} className={h.form} style={{ marginTop: 14 }}>
          <input type="hidden" name="token" value={token} />
          {problemState.error && <p className={f.error}>{problemState.error}</p>}
          <label className={f.field}>
            <span className={f.label}>What went wrong?</span>
            <textarea
              className={f.textarea}
              name="problem"
              required
              rows={3}
              maxLength={1500}
              placeholder="e.g. only 15 of the 20 bales came; two were mouldy"
            />
            <span className={f.hint}>We hold the supplier’s payment until it’s sorted.</span>
          </label>
          <div>
            <button className={f.btnPrimary} type="submit" disabled={reporting}>
              {reporting ? 'Sending…' : 'Send to Emmerdale Agriculture'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
