'use client';

import { useEffect, useRef, useState } from 'react';
import { useKeptForm } from '@/lib/keptForm';
import { emptyFormState } from '@/lib/form';
import { BALE_SIZES, FORAGES, MAX_PRICE_BREAKS, hayFeePerBale, penceToPounds, type DiscountTier } from '@/lib/hay/catalog';
import { markHayFulfilledAction, removeHayListingAction, saveHayListingAction, saveHaySupplierAction, type ListingFormState } from './actions';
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

/** Scroll to a listing row once the refreshed page has it, and flash it. */
function showListing(id: string) {
  let tries = 0;
  const look = () => {
    const el = document.getElementById(`listing-${id}`);
    if (!el) {
      if (++tries < 120) requestAnimationFrame(look);
      return;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove(h.fresh);
    void el.offsetWidth; // restart the flash if it is still running
    el.classList.add(h.fresh);
    window.setTimeout(() => el.classList.remove(h.fresh), 4000);
  };
  look();
}

/**
 * The "add a listing" form. After an add it starts again from a fresh form
 * (every box empty, price and bale size included, which are controlled and a
 * form reset would leave behind) and shows the supplier the new row in their
 * list, so a saved listing doesn't look unsaved and get entered again.
 */
export function AddListing() {
  const [round, setRound] = useState(0);
  const [added, setAdded] = useState(false);
  return (
    <>
      {added && <p className={f.success}>Listing added. It’s in your list above; press Edit on it to change anything.</p>}
      <ListingForm
        key={round}
        onAdded={(id) => {
          setAdded(true);
          setRound((n) => n + 1);
          showListing(id);
        }}
      />
    </>
  );
}

export function ListingForm({ initial, onDone, onAdded }: { initial?: ListingValues; onDone?: () => void; onAdded?: (listingId: string) => void }) {
  const [state, , pending, kept] = useKeptForm<ListingFormState>(saveHayListingAction, emptyFormState);
  const reported = useRef<ListingFormState>(state);
  useEffect(() => {
    if (state === reported.current) return;
    reported.current = state;
    if (state.ok && state.listingId) onAdded?.(state.listingId);
  }, [state, onAdded]);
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
      {state.error && !state.duplicate && <p className={f.error}>{state.error}</p>}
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
      {/* Beside the button, not at the top: on a phone the top of the form
          is off screen and "Add anyway" would appear with no reason. */}
      {state.duplicate && <p className={h.notice} style={{ margin: 0 }}>{state.error}</p>}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {state.duplicate && !initial ? (
          <button className={f.btnPrimary} type="submit" name="confirm_duplicate" value="1" disabled={pending}>
            {pending ? 'Saving…' : 'Add anyway'}
          </button>
        ) : (
          <button className={f.btnPrimary} type="submit" disabled={pending}>
            {pending ? 'Saving…' : initial ? 'Save listing' : 'Add listing'}
          </button>
        )}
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

/**
 * A listing shown as a line, with Edit opening its form and Remove asking
 * once before it goes. `regulars`: customers with a regular order on it.
 */
export function ListingRow({ listing, summary, regulars = 0 }: { listing: ListingValues; summary: React.ReactNode; regulars?: number }) {
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  return (
    <div id={`listing-${listing.id}`} style={{ borderTop: '1px solid var(--rule)', padding: '12px 0', scrollMarginTop: 80 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'start' }}>
        <div>{summary}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className={f.btnGhost}
            onClick={() => {
              setOpen((v) => !v);
              setRemoving(false);
            }}
          >
            {open ? 'Close' : 'Edit'}
          </button>
          {!open && !removing && (
            <button type="button" className={f.btnGhost} onClick={() => setRemoving(true)}>
              Remove
            </button>
          )}
        </div>
      </div>
      {removing && <RemoveListing id={listing.id} regulars={regulars} onKeep={() => setRemoving(false)} />}
      {open && (
        <div style={{ marginTop: 12 }}>
          <ListingForm initial={listing} onDone={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

/** "Remove it?" with the consequence spelt out; the row goes once it's done. */
function RemoveListing({ id, regulars, onKeep }: { id: string; regulars: number; onKeep: () => void }) {
  const [state, , pending, kept] = useKeptForm(removeHayListingAction, emptyFormState);
  return (
    <form ref={kept.ref} action={kept.action} onSubmit={kept.onSubmit} className={h.notice} style={{ marginBottom: 0 }}>
      <input type="hidden" name="listing_id" value={id} />
      <p style={{ margin: '0 0 12px' }}>
        Remove this listing? Customers won’t see it again.
        {regulars > 0 &&
          ` ${regulars === 1 ? 'Your regular customer on it' : `Your ${regulars} regular customers on it`} will be told it’s no longer available when their next order is due.`}{' '}
        To stop selling for a while instead, press Edit and untick For sale.
      </p>
      {state.error && <p className={f.error}>{state.error}</p>}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button type="submit" className={f.btnDanger} disabled={pending}>
          {pending ? 'Removing…' : 'Yes, remove it'}
        </button>
        <button type="button" className={f.btnGhost} onClick={onKeep} disabled={pending}>
          Keep it
        </button>
      </div>
    </form>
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
