'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useKeptForm } from '@/lib/keptForm';
import { isNativeApp } from '@/lib/app/isApp';
import { openInAppBrowser } from '@/lib/app/browser';
import { EmailField } from '@/components/forms/EmailField';
import { trackStep } from '@/components/PageTracker';
import { placeHayOrderAction, placeSplitOrderAction, type OrderState } from '../../actions';
import f from '@/components/forms/forms.module.css';
import h from '@/components/hay/hay.module.css';

const EMPTY: OrderState = {};

export function OrderForm({
  listingId,
  way,
  bales,
  postcode,
  forage,
  size,
  totalPence,
  totalLabel,
  repeatOffered = false,
  splitKey,
}: {
  /** The one listing being bought, or `splitKey` for a mix of suppliers. */
  listingId?: string;
  splitKey?: string;
  way: 'delivery' | 'collect';
  bales: number;
  postcode: string;
  forage: string;
  size: string;
  totalPence: number;
  totalLabel: string;
  repeatOffered?: boolean;
}) {
  const [state, , pending, kept] = useKeptForm(splitKey ? placeSplitOrderAction : placeHayOrderAction, EMPTY);
  const router = useRouter();
  const [native, setNative] = useState(false);
  useEffect(() => setNative(isNativeApp()), []);
  useEffect(() => {
    // How far the order got. The error's text is ours, not theirs, but it is
    // still kept out: the kind of failure is the statistic.
    // A moved price comes back as an error too; it is told apart by its total.
    if (state.url) trackStep('checkout:to_stripe');
    else if (state.total) trackStep('checkout:price_moved');
    else if (state.error) trackStep('checkout:error');
  }, [state]);
  useEffect(() => {
    if (!state.url) return;
    const next = state.next;
    openInAppBrowser(state.url).then((how) => how === 'closed' && (next ? router.push(next) : router.refresh()));
  }, [state, router]);
  // A moved price is shown and the next press pays it: the customer has seen it.
  const total = state.total ?? totalPence;
  const [repeat, setRepeat] = useState('');

  return (
    <form ref={kept.ref} action={kept.action} onSubmit={kept.onSubmit} className={h.form}>
      {state.error && <p className={f.error}>{state.error}</p>}
      {listingId && <input type="hidden" name="listing_id" value={listingId} />}
      {splitKey && <input type="hidden" name="split_key" value={splitKey} />}
      <input type="hidden" name="way" value={way} />
      <input type="hidden" name="bales" value={bales} />
      <input type="hidden" name="pc" value={postcode} />
      <input type="hidden" name="forage" value={forage} />
      <input type="hidden" name="size" value={size} />
      <input type="hidden" name="expected_total" value={total} />
      {native && <input type="hidden" name="in_app" value="1" />}
      <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', height: 0, overflow: 'hidden' }}>
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <label className={f.field}>
        <span className={f.label}>Your name</span>
        <input className={f.input} name="name" required autoComplete="name" />
      </label>
      <EmailField name="email" required hint="Your receipt and order link go here." />
      <label className={f.field}>
        <span className={f.label}>Phone</span>
        <input className={f.input} type="tel" name="phone" required autoComplete="tel" />
        <span className={f.hint}>
          {splitKey ? 'Each supplier' : 'The supplier'} rings this to arrange {way === 'delivery' ? 'delivery' : 'collection'}.
        </span>
      </label>
      {way === 'delivery' && (
        <label className={f.field}>
          <span className={f.label}>Delivery address</span>
          <textarea
            className={f.textarea}
            name="address"
            required
            rows={3}
            maxLength={400}
            autoComplete="street-address"
            placeholder={`House or farm name, road, town (${postcode})`}
          />
        </label>
      )}
      <label className={f.field}>
        <span className={f.label}>Anything the supplier should know? (optional)</span>
        <textarea
          className={f.textarea}
          name="notes"
          rows={2}
          maxLength={800}
          placeholder={
            way === 'delivery'
              ? 'e.g. gate code, where to stack them, best days'
              : 'e.g. which day suits you to collect'
          }
        />
      </label>

      {repeatOffered && (
        <div className={f.field}>
          <label className={f.field}>
            <span className={f.label}>One-off, or regular?</span>
            <select className={h.select} name="repeat_weeks" value={repeat} onChange={(e) => setRepeat(e.target.value)}>
              <option value="">Just this once</option>
              <option value="1">The same every week</option>
              <option value="2">The same every 2 weeks</option>
              <option value="4">The same every 4 weeks</option>
              <option value="8">The same every 8 weeks</option>
            </select>
          </label>
          {repeat && (
            <>
              <span className={f.hint}>
                You pay for this one now. A few days before each next one we send you a link to pay for it, at the
                supplier’s price then; nothing is taken automatically, and you can pause or stop any time.
              </span>
              <label className={f.checkRow}>
                <input type="checkbox" name="sms_ok" defaultChecked />
                <span>Text me the link as well as emailing it</span>
              </label>
            </>
          )}
        </div>
      )}

      <button className={f.btnYellow} type="submit" disabled={pending}>
        {pending ? 'Opening payment…' : state.total ? `Pay the new price` : `Pay ${totalLabel}`}
      </button>
    </form>
  );
}
