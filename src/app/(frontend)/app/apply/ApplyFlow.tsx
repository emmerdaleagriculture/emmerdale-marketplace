'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useKeptForm } from '@/lib/keptForm';
import { baseLookupAction, submitApplicationAction, type LookupState } from './actions';
import { CONDUCT_VERSION } from '@/lib/contractors/conduct';
import { ServicePicker, type ServiceOption } from '@/components/forms/ServicePicker';
import { RadiusMap } from './RadiusMap';
import { emptyFormState } from '@/lib/form';
import f from '@/components/forms/forms.module.css';
import ui from '../app-ui.module.css';
import s from './apply.module.css';

type Step = 'business' | 'coverage' | 'review';
const STEPS: Step[] = ['business', 'coverage', 'review'];

/**
 * Apply to join, from the app (PRD task 9). One form across three screens:
 * the earlier screens' inputs stay mounted (hidden) so a single submit
 * carries everything. No insurance certificate or bank details here: asking
 * for them up front lost most app sign-ups (2026-12-19). Bank details are
 * added from /account/bank before a first payout.
 */
export function ApplyFlow({ services, contactName }: { services: ServiceOption[]; contactName: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>('business');
  const [looked, lookup, looking] = useActionState(baseLookupAction, {} as LookupState);
  // Kept on a failed submit (success redirects), so typed fields survive.
  const [state, , submitting, mainForm] = useKeptForm(submitApplicationAction, emptyFormState);
  const [radius, setRadius] = useState(25);
  const [nationwide, setNationwide] = useState(false);
  const [postcode, setPostcode] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [stepError, setStepError] = useState('');
  // The postcode the last successful lookup placed, so a radius change can
  // reuse its position instead of geocoding again.
  const [placedFor, setPlacedFor] = useState('');
  useEffect(() => {
    if (looked.ok && looked.lat != null) setPlacedFor(postcode.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looked]);
  const formRef = mainForm.ref;
  const lookupForm = useRef<HTMLFormElement>(null);

  const idx = STEPS.indexOf(step);
  const back = () => (idx === 0 ? router.back() : setStep(STEPS[idx - 1]));

  // Re-run the county lookup as the radius moves, a little after it stops.
  useEffect(() => {
    if (!looked.ok || !postcode) return;
    const t = setTimeout(() => lookupForm.current?.requestSubmit(), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [radius]);

  const canSubmit = agreed && !submitting;
  const titles: Record<Step, string> = { business: 'Apply to join', coverage: 'Where you work', review: 'Apply to join' };

  return (
    <main className={s.screen}>
      <div className={s.bar}>
        <button type="button" className={s.back} onClick={back} aria-label="Back">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <span className={s.barTitle}>{titles[step]}</span>
      </div>
      <div className={s.progress}><span style={{ width: `${((idx + 1) / STEPS.length) * 100}%` }} /></div>

      {/* The base postcode lookup, its own tiny form. */}
      <form ref={lookupForm} action={lookup} hidden>
        <input type="hidden" name="base_postcode" value={postcode} readOnly />
        <input type="hidden" name="radius" value={radius} readOnly />
        {looked.ok && looked.lat != null && (
          <>
            <input type="hidden" name="placed" value={placedFor} readOnly />
            <input type="hidden" name="lat" value={looked.lat} readOnly />
            <input type="hidden" name="lng" value={looked.lng ?? ''} readOnly />
            <input type="hidden" name="county" value={looked.county ?? ''} readOnly />
          </>
        )}
      </form>

      <form {...mainForm}>
        <input type="hidden" name="radius" value={radius} />
        <input type="hidden" name="base_postcode" value={postcode} />
        {nationwide && <input type="hidden" name="nationwide" value="on" />}

        <div hidden={step !== 'business'}>
          <h1 className={ui.title}>Your business</h1>
          <p className={s.lede}>What customers will see once they&rsquo;ve booked you, and the work you take on.</p>
          <label className={s.label} htmlFor="business_name">Trading name</label>
          <input id="business_name" className={s.input} name="business_name" required autoComplete="organization" />
          <label className={s.label} htmlFor="contact_name">Your name</label>
          <input id="contact_name" className={s.input} name="contact_name" defaultValue={contactName} required autoComplete="name" />
          <label className={s.label}>What work do you do?</label>
          <ServicePicker services={services} selected={[]} />
        </div>

        <div hidden={step !== 'coverage'}>
          <h1 className={ui.title}>How far will you travel?</h1>
          <p className={s.lede}>From your base. Jobs inside this circle come to you to price.</p>
          <label className={s.label} htmlFor="pc">Base postcode</label>
          <input id="pc" className={s.input} value={postcode} onChange={(e) => setPostcode(e.target.value)} onBlur={() => postcode && lookupForm.current?.requestSubmit()} autoComplete="postal-code" autoCapitalize="characters" placeholder="SO41 8AB" />
          {looked.error && <p className={f.error}>{looked.error}</p>}
          {stepError && <p className={f.error}>{stepError}</p>}
          {!nationwide && (
            <>
              <label className={s.label} htmlFor="radius">Travel radius · <span className={s.radiusVal}>{radius} miles</span></label>
              <input id="radius" className={s.slider} type="range" min={5} max={100} step={5} value={radius} onChange={(e) => setRadius(Number(e.target.value))} />
              {looked.ok && looked.lat != null && looked.lng != null && <RadiusMap lat={looked.lat} lng={looked.lng} miles={radius} />}
              {looked.ok && looked.counties && (
                <p className={s.covers}>
                  Covers {looked.counties.length} {looked.counties.length === 1 ? 'county' : 'counties'}: {looked.counties.slice(0, 6).join(', ')}{looked.counties.length > 6 ? ` and ${looked.counties.length - 6} more` : ''}.
                </p>
              )}
            </>
          )}
          <label className={s.toggle}>
            <input type="checkbox" checked={nationwide} onChange={(e) => setNationwide(e.target.checked)} />
            <span>
              <b>Nationwide, for my services only</b>
              <br />
              <small style={{ color: 'var(--ink-3)' }}>For suppliers who deliver anywhere: hay, straw, haylage. You&rsquo;ll only be sent jobs for the services you picked.</small>
            </span>
          </label>
        </div>

        <div hidden={step !== 'review'}>
          <h1 className={ui.title}>Ready to send?</h1>
          <p className={s.lede}>We check applications by hand, usually within a few hours. You&rsquo;ll get a notification and a text when you&rsquo;re approved.</p>
          <ul className={ui.promises}>
            <li className={ui.promise}><span className={ui.tick} aria-hidden="true">✓</span><span><strong>Covering</strong> {nationwide ? 'nationwide, for your services' : `${radius} miles around ${postcode.toUpperCase() || 'your base'}`}</span></li>
          </ul>
          <label className={s.consent}>
            <input type="checkbox" name="conduct" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            <span>
              I agree to the <Link href="/terms" target="_blank">contractor terms</Link> and Code of Conduct ({CONDUCT_VERSION}), including same-day before and after photos and never taking work off the platform.
            </span>
          </label>
          {state.error && <p className={f.error} style={{ marginTop: 12 }}>{state.error}</p>}
        </div>

        <div className="appFooterCta">
          {/* Keyed apart: React would otherwise reuse the one element, and
              a click that turns Continue into Submit mid-dispatch submits. */}
          {step !== 'review' ? (
            <button
              key="continue"
              type="button"
              className={`${ui.btn} ${ui.btnPrimary}`}
              onClick={(e) => {
                e.preventDefault();
                if (step === 'business') {
                  const form = formRef.current!;
                  if (!form.business_name.value.trim() || !form.contact_name.value.trim() || form.querySelectorAll('input[name="service_ids"]:checked').length === 0) {
                    form.reportValidity();
                    if (form.querySelectorAll('input[name="service_ids"]:checked').length === 0) alert('Pick at least one service.');
                    return;
                  }
                }
                if (step === 'coverage' && !postcode.trim()) {
                  setStepError('Enter your base postcode. We need it even for nationwide suppliers, for your records and payouts.');
                  return;
                }
                setStepError('');
                setStep(STEPS[idx + 1]);
              }}
              disabled={looking}
            >
              Continue
            </button>
          ) : (
            <button key="submit" type="submit" className={`${ui.btn} ${ui.btnPrimary}`} disabled={!canSubmit}>
              {submitting ? 'Sending…' : 'Submit application'}
            </button>
          )}
        </div>
      </form>
    </main>
  );
}
