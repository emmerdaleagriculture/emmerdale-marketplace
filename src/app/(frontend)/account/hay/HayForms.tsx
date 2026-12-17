'use client';

import { useState } from 'react';
import { useKeptForm } from '@/lib/keptForm';
import { emptyFormState } from '@/lib/form';
import { BALE_SIZES, FORAGES, MAX_PRICE_BREAKS, hayFeePerBale, penceToPounds, type DiscountTier } from '@/lib/hay/catalog';
import { markHayFulfilledAction, saveHayListingAction, saveHaySupplierAction } from './actions';
import f from '@/components/forms/forms.module.css';
import h from '@/components/hay/hay.module.css';

export type SupplierValues = {
  yard_postcode: string;
  collect: boolean;
  collect_notes: string | null;
  delivers: boolean;
  delivery_min_bales: number | null;
  delivery_radius_miles: number | null;
  delivery_fee_pence: number;
  delivery_per_mile_pence: number;
  repeat_offered: boolean;
  paused: boolean;
};

const Check = ({ name, label, defaultChecked, onChange }: { name: string; label: string; defaultChecked?: boolean; onChange?: (v: boolean) => void }) => (
  <label className={f.checkRow}>
    <input type="checkbox" name={name} defaultChecked={defaultChecked} onChange={(e) => onChange?.(e.target.checked)} />
    <span>{label}</span>
  </label>
);

export function SupplierForm({ initial }: { initial: SupplierValues | null }) {
  const [state, , pending, kept] = useKeptForm(saveHaySupplierAction, emptyFormState);
  const [collect, setCollect] = useState(initial?.collect ?? true);
  const [delivers, setDelivers] = useState(initial?.delivers ?? false);
  return (
    <form ref={kept.ref} action={kept.action} onSubmit={kept.onSubmit} className={h.form}>
      {state.error && <p className={f.error}>{state.error}</p>}
      {state.ok && <p className={f.success}>{state.message}</p>}
      <label className={f.field}>
        <span className={f.label}>Yard postcode</span>
        <input className={f.input} name="yard_postcode" required defaultValue={initial?.yard_postcode ?? ''} autoComplete="postal-code" />
        <span className={f.hint}>Where the bales are. Customers see the town and distance, and get the postcode once they’ve paid.</span>
      </label>

      <Check name="collect" label="Customers can collect from the yard (click and collect)" defaultChecked={collect} onChange={setCollect} />
      {collect && (
        <label className={f.field}>
          <span className={f.label}>Collection notes (optional)</span>
          <input
            className={f.input}
            name="collect_notes"
            maxLength={300}
            defaultValue={initial?.collect_notes ?? ''}
            placeholder="e.g. weekdays 8 to 5, Saturday mornings; we load small bales by hand"
          />
        </label>
      )}

      <Check name="delivers" label="I deliver" defaultChecked={delivers} onChange={setDelivers} />
      {delivers && (
        <div className={h.tiers}>
          <label className={f.field}>
            <span className={f.label}>Smallest delivery (bales)</span>
            <input className={f.input} name="delivery_min_bales" type="number" min={1} inputMode="numeric" required defaultValue={initial?.delivery_min_bales ?? ''} />
          </label>
          <label className={f.field}>
            <span className={f.label}>How far you’ll deliver (miles)</span>
            <input className={f.input} name="delivery_radius_miles" type="number" min={1} max={1000} inputMode="numeric" required defaultValue={initial?.delivery_radius_miles ?? ''} />
          </label>
          <label className={f.field}>
            <span className={f.label}>Charge per delivery (£)</span>
            <input className={f.input} name="delivery_fee" inputMode="decimal" defaultValue={initial?.delivery_fee_pence ? penceToPounds(initial.delivery_fee_pence) : ''} placeholder="0" />
          </label>
          <label className={f.field}>
            <span className={f.label}>Plus per mile (£)</span>
            <input className={f.input} name="delivery_per_mile" inputMode="decimal" defaultValue={initial?.delivery_per_mile_pence ? penceToPounds(initial.delivery_per_mile_pence) : ''} placeholder="0" />
          </label>
          <p className={f.hint} style={{ gridColumn: '1 / -1', margin: 0 }}>
            Miles are measured from your yard to the customer’s postcode, estimated by road. Use either charge, both, or
            neither for free delivery.
          </p>
        </div>
      )}

      <Check name="repeat_offered" label="I’ll do regular repeat orders (e.g. every fortnight)" defaultChecked={initial?.repeat_offered} />
      <Check name="paused" label="Pause my listings (holiday, sold out for now)" defaultChecked={initial?.paused} />

      <div>
        <button className={f.btnPrimary} type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}

export type ListingValues = {
  id: string;
  forage: string;
  bale_size: string;
  stock_bales: number;
  price_pence: number;
  discounts: DiscountTier[];
  description: string | null;
  active: boolean;
};

export function ListingForm({ initial, onDone }: { initial?: ListingValues; onDone?: () => void }) {
  const [state, , pending, kept] = useKeptForm(saveHayListingAction, emptyFormState, { resetWhen: (s) => !initial && !!s.ok });
  const [price, setPrice] = useState(initial ? penceToPounds(initial.price_pence) : '');
  const [size, setSize] = useState(initial?.bale_size ?? 'small');
  const fee = hayFeePerBale(size);
  const tiers = initial?.discounts ?? [];
  // Rows shown: every saved break plus one empty, up to the limit; "Add a
  // price break" opens another. An emptied row is simply dropped on save.
  const [rows, setRows] = useState(Math.min(MAX_PRICE_BREAKS, Math.max(1, tiers.length + 1)));
  const pence = Math.round(Number(price) * 100);
  return (
    <form ref={kept.ref} action={kept.action} onSubmit={kept.onSubmit} className={h.form}>
      {state.error && <p className={f.error}>{state.error}</p>}
      {state.ok && (
        <p className={f.success}>
          {state.message}{' '}
          {onDone && (
            <button type="button" className={f.linkButton} onClick={onDone}>
              Close
            </button>
          )}
        </p>
      )}
      {initial && <input type="hidden" name="listing_id" value={initial.id} />}
      <div className={h.tiers}>
        <label className={f.field}>
          <span className={f.label}>What</span>
          <select className={h.select} name="forage" defaultValue={initial?.forage ?? 'hay'}>
            {FORAGES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className={f.field}>
          <span className={f.label}>Bale</span>
          <select className={h.select} name="bale_size" value={size} onChange={(e) => setSize(e.target.value)}>
            {BALE_SIZES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className={f.field}>
          <span className={f.label}>Bales for sale</span>
          <input className={f.input} name="stock_bales" type="number" min={0} inputMode="numeric" required defaultValue={initial?.stock_bales ?? ''} />
          <span className={f.hint}>Goes down by itself as customers buy.</span>
        </label>
        <label className={f.field}>
          <span className={f.label}>Your price per bale (£)</span>
          <input className={f.input} name="price" inputMode="decimal" required value={price} onChange={(e) => setPrice(e.target.value)} placeholder="e.g. 4.50" />
          <span className={f.hint}>
            What you’re paid.
            {pence > 0 &&
              ` The customer pays about £${((pence + fee) / 0.985 / 100).toFixed(2)} a bale, with our ${fee < 100 ? `${fee}p` : `£${fee / 100}`} fee and card costs on top.`}
          </span>
        </label>
      </div>

      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className={f.label}>Price breaks (optional)</legend>
        <div className={h.tiers}>
          {Array.from({ length: rows }, (_, i) => (
            <TierRow key={i} i={i} tier={tiers[i]} />
          ))}
        </div>
        {rows < MAX_PRICE_BREAKS && (
          <button type="button" className={f.linkButton} onClick={() => setRows((n) => Math.min(MAX_PRICE_BREAKS, n + 1))}>
            + Add a price break
          </button>
        )}
        <span className={f.hint}>
          e.g. from 50 bales, £4.00 each. The customer gets the best price their number reaches, and someone
          ordering just under a break is shown what they’d pay a bale if they bought up to it. Up to{' '}
          {MAX_PRICE_BREAKS}; clear a row to remove it.
        </span>
      </fieldset>

      <label className={f.field}>
        <span className={f.label}>Description (optional)</span>
        <textarea
          className={f.textarea}
          name="description"
          rows={2}
          maxLength={500}
          defaultValue={initial?.description ?? ''}
          placeholder="e.g. 2026 meadow hay, barn stored, dust free, about 20kg a bale"
        />
        <span className={f.hint}>No phone numbers or web addresses: customers get your details once they’ve paid.</span>
      </label>
      <label className={f.checkRow}>
        <input type="checkbox" name="active" defaultChecked={initial?.active ?? true} />
        <span>For sale</span>
      </label>
      <div>
        <button className={f.btnPrimary} type="submit" disabled={pending}>
          {pending ? 'Saving…' : initial ? 'Save listing' : 'Add listing'}
        </button>
      </div>
    </form>
  );
}

function TierRow({ i, tier }: { i: number; tier?: DiscountTier }) {
  return (
    <>
      <label className={f.field}>
        <span className={f.label}>From (bales)</span>
        <input className={f.input} name={`tier_min_${i}`} type="number" min={2} inputMode="numeric" defaultValue={tier?.min_bales ?? ''} />
      </label>
      <label className={f.field}>
        <span className={f.label}>Price per bale (£)</span>
        <input className={f.input} name={`tier_price_${i}`} inputMode="decimal" defaultValue={tier ? penceToPounds(tier.price_pence) : ''} />
      </label>
    </>
  );
}

/** A listing shown as a line, with Edit opening its form. */
export function ListingRow({ listing, summary }: { listing: ListingValues; summary: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ borderTop: '1px solid var(--rule)', padding: '12px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'start' }}>
        <div>{summary}</div>
        <button type="button" className={f.btnGhost} onClick={() => setOpen((v) => !v)}>
          {open ? 'Close' : 'Edit'}
        </button>
      </div>
      {open && (
        <div style={{ marginTop: 12 }}>
          <ListingForm initial={listing} onDone={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

export function FulfilButton({ orderId, way }: { orderId: string; way: string }) {
  const [state, , pending, kept] = useKeptForm(markHayFulfilledAction, emptyFormState);
  if (state.ok) return <p className={f.success}>{state.message}</p>;
  return (
    <form ref={kept.ref} action={kept.action} onSubmit={kept.onSubmit}>
      <input type="hidden" name="order_id" value={orderId} />
      {state.error && <p className={f.error}>{state.error}</p>}
      <button className={f.btnYellow} type="submit" disabled={pending}>
        {pending ? 'Saving…' : way === 'delivery' ? 'Mark delivered' : 'Mark collected'}
      </button>
    </form>
  );
}
