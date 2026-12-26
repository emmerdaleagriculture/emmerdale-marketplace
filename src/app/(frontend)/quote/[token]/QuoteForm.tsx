'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useKeptForm } from '@/lib/keptForm';
import { submitQuoteAction, type QuoteActionState } from './actions';
import { PriceKeypad } from './PriceKeypad';
import { isApp } from '@/lib/app/isApp';
import f from '@/components/forms/forms.module.css';
import a from '@/app/(frontend)/auth.module.css';
import q from './quote.module.css';

const EMPTY: QuoteActionState = {};

export function QuoteForm({
  token,
  areaPriced,
  acres,
  revising,
  defaultValidUntil,
  markupRate = 0.15,
  feeBales = null,
  premium = false,
  open = false,
  premiumRate = 0.05,
  summary = '',
  afterSent = null,
}: {
  token: string;
  areaPriced: boolean;
  acres: number | null;
  revising: boolean;
  defaultValidUntil: string | null;
  /** The commission this contractor's price on this job would carry (the job's stored rate, or premium's). */
  markupRate?: number;
  /** Hay jobs: the bales asked for, for the keypad's £2-a-bale fee. */
  feeBales?: number | null;
  premium?: boolean;
  /** Premium (the 'open' tier): 3%, £25 minimum, card costs paid by us. */
  open?: boolean;
  premiumRate?: number;
  /** "Paddock topping · 4 acres · Lymington", over the keypad. */
  summary?: string;
  /** Shown under "Price sent". */
  afterSent?: ReactNode;
}) {
  // Success swaps the form for a message; a failed send keeps what was typed.
  const [state, , pending, form] = useKeptForm(submitQuoteAction, EMPTY);
  const [quoteType, setQuoteType] = useState<'total' | 'rate' | 'unit'>('total');
  // In the app a total price is keyed on a keypad (PRD task 9); the
  // keypad's figure lands in the same `price` field the website posts.
  const [app, setApp] = useState(false);
  useEffect(() => setApp(isApp()), []);
  const [keyed, setKeyed] = useState('');

  if (state.closed) {
    return <div className={q.closedPanel}>{state.message}</div>;
  }
  if (state.ok) {
    return (
      <>
        <div className={a.card} style={afterSent ? { marginBottom: 20 } : undefined}>
          <p className={f.success} style={{ fontSize: 16, margin: 0 }}>
            {state.message}
          </p>
        </div>
        {afterSent}
      </>
    );
  }

  return (
    <form {...form} className={a.card}>
      {state.error && <p className={f.error}>{state.error}</p>}
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="quote_type" value={quoteType} />

      <div className={a.groupTitle}>{revising ? 'Send a new price' : 'Your price'}</div>

      {/* Work measured by the acre gets the per-acre shape; everything else
          gets per-unit, because hay is priced by the bale and a tractor by
          the day. A contractor with only a Total box has to decide alone
          whether it covers the first delivery or the arrangement. */}
      <div className={f.chips} style={{ marginBottom: 14 }}>
        <button
          type="button"
          className={quoteType === 'total' ? `${f.chip} ${f.chipOn}` : f.chip}
          onClick={() => setQuoteType('total')}
        >
          Total price
        </button>
        {areaPriced ? (
          <button
            type="button"
            className={quoteType === 'rate' ? `${f.chip} ${f.chipOn}` : f.chip}
            onClick={() => setQuoteType('rate')}
          >
            £ per acre + minimum
          </button>
        ) : (
          <button
            type="button"
            className={quoteType === 'unit' ? `${f.chip} ${f.chipOn}` : f.chip}
            onClick={() => setQuoteType('unit')}
          >
            £ per unit
          </button>
        )}
      </div>

      {quoteType === 'unit' ? (
        <>
          <div className={a.row2}>
            <label className={f.field}>
              <span className={f.label}>Price per unit (£)</span>
              <input
                className={f.input}
                type="text"
                name="rate_value"
                inputMode="decimal"
                placeholder="e.g. 12"
                required
              />
            </label>
            <label className={f.field}>
              <span className={f.label}>Unit</span>
              <input
                className={f.input}
                type="text"
                name="unit_label"
                list="quote-units"
                maxLength={24}
                placeholder="bale"
                required
              />
              <datalist id="quote-units">
                <option value="bale" />
                <option value="day" />
                <option value="hour" />
                <option value="load" />
                <option value="tonne" />
                <option value="metre" />
              </datalist>
            </label>
          </div>
          <label className={f.field}>
            <span className={f.label}>How many</span>
            <input
              className={f.input}
              type="text"
              name="unit_quantity"
              inputMode="decimal"
              placeholder="e.g. 20"
              required
            />
            {/* The customer accepts one figure and pays a deposit on it, so a
                rate on its own is not a quote. */}
            <span className={f.hint}>
              The customer sees the rate and the total it comes to. Quote for what
              they asked for. If that isn&rsquo;t clear, say so in the note below.
            </span>
          </label>
        </>
      ) : quoteType === 'total' ? (
        app ? (
          <>
            <PriceKeypad rate={markupRate} bales={feeBales} premium={premium} open={open} premiumRate={premiumRate} summary={summary} onChange={setKeyed} />
            <input type="hidden" name="price" value={keyed} />
          </>
        ) : (
          <label className={f.field}>
            <span className={f.label}>Total price (£)</span>
            <input
              className={f.input}
              type="text"
              name="price"
              inputMode="decimal"
              placeholder="e.g. 450"
              required
            />
          </label>
        )
      ) : (
        <div className={a.row2}>
          <label className={f.field}>
            <span className={f.label}>Rate per acre (£)</span>
            <input
              className={f.input}
              type="text"
              name="rate_value"
              inputMode="decimal"
              placeholder="e.g. 90"
              required
            />
            {acres !== null && (
              <span className={f.hint}>The job measures about {acres} acres.</span>
            )}
          </label>
          <label className={f.field}>
            <span className={f.label}>Minimum charge (£, optional)</span>
            <input
              className={f.input}
              type="text"
              name="rate_minimum"
              inputMode="decimal"
              placeholder="e.g. 250"
            />
          </label>
        </div>
      )}

      {/* Ticked by default: the figure as typed being the figure the customer
          pays is what every price on the site has meant, and most contractors
          here are VAT registered. Untick = there is no VAT in it. */}
      <label className={f.checkRow}>
        <input type="checkbox" name="includes_vat" defaultChecked />
        <span>
          {quoteType === 'total'
            ? 'This price includes VAT'
            : 'These figures include VAT'}
        </span>
      </label>

      {/* This box used to say "not shown to the customer". It now is shown,
          so the label leads with that — a contractor who misses the change
          could put their own price or their number in front of a customer
          who is looking at a different figure and cannot contact them yet. */}
      <label className={f.field}>
        <span className={f.label}>
          Note with your price (optional: <strong>the customer reads this</strong>)
        </span>
        <textarea className={f.textarea} name="note_to_client" rows={2} maxLength={200} />
        <span className={f.hint}>
          Anything worth them knowing: what&rsquo;s included, when you could do
          it, what you&rsquo;d need on site. Leave out your own price, your
          phone number and any links. The customer sees our price, not yours,
          and deals with us until they accept.
        </span>
      </label>

      <label className={f.checkRow}>
        <input type="checkbox" name="site_visit" />
        <span>I&rsquo;d need to see the site before confirming this price</span>
      </label>

      <label className={f.field}>
        <span className={f.label}>Price valid until</span>
        <input
          className={f.input}
          type="date"
          name="valid_until"
          defaultValue={defaultValidUntil ?? undefined}
          max={defaultValidUntil ?? undefined}
        />
        <span className={f.hint}>Your price drops out of the customer&rsquo;s list after this date.</span>
      </label>

      <div className={a.actions} data-thumb>
        <button className={f.btnYellow} type="submit" disabled={pending || (app && quoteType === 'total' && !Number(keyed))}>
          {pending ? 'Sending…' : revising ? 'Send new price' : 'Send my price'}
        </button>
      </div>
    </form>
  );
}
