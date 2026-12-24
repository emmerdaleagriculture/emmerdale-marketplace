'use client';

import { useActionState } from 'react';
import { useRouter } from 'next/navigation';
import { openInAppBrowser } from '@/lib/app/browser';
import type { FormState } from '@/lib/form';
import { restartSplitAction } from '../../../actions';
import f from '@/components/forms/forms.module.css';

const EMPTY: FormState = {};

/** An unpaid order: go back to its payment page, or let the bales go and change it. */
export function PendingSplit({ token, payUrl, payLabel }: { token: string; payUrl: string | null; payLabel: string }) {
  const [state, action, busy] = useActionState(restartSplitAction, EMPTY);
  const router = useRouter();
  return (
    <form action={action} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 12 }}>
      <input type="hidden" name="token" value={token} />
      {payUrl && (
        <button
          type="button"
          className={f.btnYellow}
          onClick={() => openInAppBrowser(payUrl).then((how) => how === 'closed' && router.refresh())}
        >
          {payLabel}
        </button>
      )}
      <button type="submit" className={f.btnGhost} disabled={busy}>
        {busy ? 'One moment…' : 'Change this order'}
      </button>
      {state.error && <p className={f.error}>{state.error}</p>}
    </form>
  );
}
