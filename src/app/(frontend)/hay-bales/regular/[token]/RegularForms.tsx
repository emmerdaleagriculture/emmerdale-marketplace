'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useKeptForm } from '@/lib/keptForm';
import { emptyFormState } from '@/lib/form';
import { isNativeApp } from '@/lib/app/isApp';
import { openInAppBrowser } from '@/lib/app/browser';
import { payRegularAction, setRegularStatusAction, type OrderState } from '../../actions';
import f from '@/components/forms/forms.module.css';
import h from '@/components/hay/hay.module.css';

const EMPTY: OrderState = {};

export function PayNext({ token, totalPence, label }: { token: string; totalPence: number; label: string }) {
  const [state, , pending, kept] = useKeptForm(payRegularAction, EMPTY);
  const router = useRouter();
  const [native, setNative] = useState(false);
  useEffect(() => setNative(isNativeApp()), []);
  useEffect(() => {
    if (state.url) openInAppBrowser(state.url).then((how) => how === 'closed' && router.refresh());
  }, [state, router]);
  return (
    <form ref={kept.ref} action={kept.action} onSubmit={kept.onSubmit}>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="expected_total" value={state.total ?? totalPence} />
      {native && <input type="hidden" name="in_app" value="1" />}
      {state.error && <p className={f.error}>{state.error}</p>}
      <button className={f.btnYellow} type="submit" disabled={pending}>
        {pending ? 'Opening payment…' : state.total ? 'Pay the new price' : `Pay ${label} for the next delivery`}
      </button>
    </form>
  );
}

export function StatusButtons({ token, status, smsOk }: { token: string; status: string; smsOk: boolean }) {
  const [state, , pending, kept] = useKeptForm(setRegularStatusAction, emptyFormState);
  return (
    <form ref={kept.ref} action={kept.action} onSubmit={kept.onSubmit}>
      <input type="hidden" name="token" value={token} />
      {state.error && <p className={f.error}>{state.error}</p>}
      {state.ok && <p className={f.success}>{state.message}</p>}
      <div className={h.rowActions}>
        {status === 'active' ? (
          <button className={f.btnGhost} type="submit" name="to" value="paused" disabled={pending}>
            Pause
          </button>
        ) : (
          <button className={f.btnPrimary} type="submit" name="to" value="active" disabled={pending}>
            Restart
          </button>
        )}
        <button
          className={f.btnGhost}
          type="submit"
          name="to"
          value="cancelled"
          disabled={pending}
          onClick={(e) => {
            if (!window.confirm('Stop this regular order? No more pay links will be sent.')) e.preventDefault();
          }}
        >
          Stop for good
        </button>
      </div>
      <input type="hidden" name="sms_ok" value={smsOk ? '1' : '0'} />
    </form>
  );
}
