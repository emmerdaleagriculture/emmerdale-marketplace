'use client';

import { useEffect, useState } from 'react';
import { useKeptForm } from '@/lib/keptForm';
import Link from 'next/link';
import { signUpAction } from './actions';
import { emptyFormState } from '@/lib/form';
import { EmailField } from '@/components/forms/EmailField';
import { Turnstile, turnstileEnabled } from '@/components/forms/Turnstile';
import { readFirstTouch, type FirstTouch } from '@/lib/firstTouch';
import f from '@/components/forms/forms.module.css';
import a from '../auth.module.css';

export function SignupForm({ next, from }: { next?: string; from?: string }) {
  const [state, , pending, form] = useKeptForm(signUpAction, emptyFormState);
  const [captchaToken, setCaptchaToken] = useState('');
  // Render timestamp for the server-side minimum-fill-time bot trap. Set after
  // mount to avoid a server/client hydration mismatch.
  const [formTs, setFormTs] = useState('');
  useEffect(() => setFormTs(String(Date.now())), []);
  // Where this contractor came from — the ad behind the tab, if any — so a
  // recruitment campaign can be judged by who actually signed up.
  const [touch, setTouch] = useState<FirstTouch | null>(null);
  useEffect(() => setTouch(readFirstTouch()), []);
  const captchaPending = turnstileEnabled && !captchaToken;

  if (state.ok) {
    return (
      <div className={a.card}>
        <p className={f.success} style={{ fontSize: 16 }}>
          {state.message}
        </p>
        <div className={a.altLink}>
          <Link href="/login">Go to log in →</Link>
        </div>
      </div>
    );
  }

  return (
    <form {...form} className={a.card}>
      {state.error && <p className={f.error}>{state.error}</p>}

      <input type="hidden" name="form_ts" value={formTs} />
      {next && <input type="hidden" name="next" value={next} />}
      <input type="hidden" name="src_landing" value={from ?? ''} />
      <input type="hidden" name="src_utm_source" value={touch?.utm_source ?? ''} />
      <input type="hidden" name="src_utm_medium" value={touch?.utm_medium ?? ''} />
      <input type="hidden" name="src_utm_campaign" value={touch?.utm_campaign ?? ''} />
      <input type="hidden" name="src_gclid" value={touch?.gclid ?? ''} />
      <input type="hidden" name="src_referrer" value={touch?.referrer ?? ''} />
      {/* Honeypot — real users never see or fill this. */}
      <div
        aria-hidden="true"
        style={{ position: 'absolute', left: '-9999px', height: 0, overflow: 'hidden' }}
      >
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {/* Not a plain input: a contractor who mistypes their domain is approved
          and then never told, because the address resolves and swallows the
          mail. That is how harri.shone@gamil.com went nine days without
          hearing, on a form that had this component available the whole time. */}
      <EmailField
        name="email"
        required
        hint="Your confirmation link and every job invitation come to this address."
      />
      <label className={f.field}>
        <span className={f.label}>Password</span>
        <input
          className={f.input}
          type="password"
          name="password"
          required
          minLength={8}
          autoComplete="new-password"
        />
        <span className={f.hint}>At least 8 characters.</span>
      </label>

      <label className={f.checkRow} style={{ marginTop: 8 }}>
        <input type="checkbox" name="accept" required />
        <span>
          I accept the{' '}
          <Link href="/terms" target="_blank">
            terms
          </Link>{' '}
          and{' '}
          <Link href="/privacy" target="_blank">
            privacy policy
          </Link>
          , including the obligation to use customer details solely for responding
          to the specific enquiry.
        </span>
      </label>

      <Turnstile resetOn={state} onToken={setCaptchaToken} />
      {captchaPending && (
        <p className={f.hint} style={{ marginBottom: 12 }}>
          Waiting for the security check to finish…
        </p>
      )}

      <div className={a.actions}>
        <button className={f.btnPrimary} type="submit" disabled={pending || captchaPending}>
          {pending ? 'Creating account…' : 'Create account'}
        </button>
        <span className={a.altLink}>
          Already registered? <Link href="/login">Log in</Link>
        </span>
      </div>
    </form>
  );
}
