import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { Breadcrumb } from '@/components/Breadcrumb';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { nonContractorPath } from '@/lib/auth';
import { formatGBP } from '@/lib/sealedQuotes/money';
import { balesPhrase, forageLabel, orderRef, sizeLabel, type DiscountTier } from '@/lib/hay/catalog';
import { AddListing, FulfilButton, ListingRow, SupplierForm } from './HayForms';
import a from '../../auth.module.css';
import h from '@/components/hay/hay.module.css';

export const metadata: Metadata = { title: 'Sell hay and straw', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const ukDay = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short' }).format(new Date(iso));

const SUPPLIER_STATUS: Record<string, string> = {
  paid: 'To deliver or collect',
  fulfilled: 'Waiting for the customer (paid to you after 3 days)',
  confirmed: 'Complete: payment owed to you',
  problem: 'Customer reported a problem: we’ll be in touch',
  refunded: 'Refunded',
};

/**
 * The supplier's side of the hay shop: where the bales are and how they get
 * to customers, what's for sale at what price, and the orders to fulfil.
 */
export default async function SellHayPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  // ?welcome=1: just signed up having ticked hay (onboarding, the app's apply).
  const welcome = (await searchParams).welcome === '1';
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?next=/account/hay');
  const { data: me } = await supabase.from('contractors').select('id, status').eq('id', user.id).maybeSingle();
  if (!me) redirect(await nonContractorPath(user.id));

  const admin = createServiceRoleClient();
  const [{ data: supplier }, { data: listings }, { data: orders }, { data: regulars }] = await Promise.all([
    admin.from('hay_suppliers').select('*').eq('contractor_id', me.id).maybeSingle(),
    admin.from('hay_listings').select('*').eq('contractor_id', me.id).is('closed_at', null).order('created_at'),
    admin
      .from('hay_orders')
      .select('*')
      .eq('contractor_id', me.id)
      .in('status', ['paid', 'fulfilled', 'confirmed', 'problem', 'refunded'])
      .order('created_at', { ascending: false })
      .limit(50),
    admin
      .from('hay_schedules')
      .select('id, customer_name, postcode, bales, every_weeks, next_due, status, listing_id')
      .eq('contractor_id', me.id)
      .neq('status', 'cancelled')
      .order('next_due'),
  ]);
  const toDo = (orders ?? []).filter((o) => o.status === 'paid');
  const rest = (orders ?? []).filter((o) => o.status !== 'paid');

  return (
    <div className={a.wrap}>
      <SiteHeader />
      <main className={a.main}>
        <div className={a.wide} style={{ maxWidth: 760 }}>
          <Breadcrumb tone="light" jsonLd={false} skipHome items={[{ label: 'Dashboard', href: '/account' }, { label: 'Sell hay and straw' }]} />
          <h1 className={a.title}>Sell hay, straw and haylage</h1>
          <p className={a.sub}>
            List your bales and customers near you can buy them outright, delivered or collected. They pay us
            up front; you get your price per bale plus your delivery charge once they’ve had them. Our fee (50p a small bale, £2 a round or large square bale) is
            added to the customer’s price, not taken from yours.
          </p>
          {welcome && !supplier ? (
            <div className={h.notice}>
              {me.status === 'pending' && <strong>Thanks for applying. </strong>}
              You said you supply hay, straw or haylage, so set up your yard and bales here now: it takes about
              five minutes.{' '}
              {me.status === 'approved'
                ? 'They go on sale as soon as you save them.'
                : 'They go on sale the moment we approve your account, usually within a few hours on a working day.'}{' '}
              <Link href="/account">Skip for now</Link>; it’s always under Sell hay on your dashboard.
            </div>
          ) : (
            me.status !== 'approved' && (
              <div className={h.notice}>
                Your listings go on sale once your account is approved. You can set them up now.
              </div>
            )
          )}
          {supplier?.paused && <div className={h.notice}>Your listings are paused: customers can’t see them.</div>}

          {toDo.length > 0 && (
            <section className={a.card} style={{ marginBottom: 20 }}>
              <div className={a.cardTitle}>
                {toDo.length} order{toDo.length === 1 ? '' : 's'} to fulfil
              </div>
              {toDo.map((o) => (
                <div key={o.id} style={{ borderTop: '1px solid var(--rule)', padding: '12px 0' }}>
                  <strong>{balesPhrase(o.bales, o.bale_size, o.forage)}</strong>, {o.fulfilment === 'delivery' ? 'to deliver' : 'for collection'}
                  <p className={h.meta}>
                    {orderRef(o.id)} · paid {ukDay(o.paid_at ?? o.created_at)} · you’re paid {formatGBP(o.supplier_pence ?? 0)}
                  </p>
                  <p style={{ margin: '6px 0' }}>
                    {o.customer_name} · <a href={`tel:${o.customer_phone.replace(/\s/g, '')}`}>{o.customer_phone}</a>
                    <br />
                    {o.fulfilment === 'delivery' ? `${o.address}, ${o.postcode}` : `Customer’s postcode ${o.postcode}`}
                    {o.notes && (
                      <>
                        <br />
                        Note: {o.notes}
                      </>
                    )}
                  </p>
                  <p className={h.small}>Not done within 7 days of payment and the customer is refunded automatically.</p>
                  <FulfilButton orderId={o.id} way={o.fulfilment} />
                </div>
              ))}
            </section>
          )}

          <section className={a.card} style={{ marginBottom: 20 }}>
            <div className={a.cardTitle}>Your yard and delivery</div>
            <SupplierForm
              initial={
                supplier
                  ? {
                      yard_postcode: supplier.yard_postcode,
                      collect: supplier.collect,
                      collect_notes: supplier.collect_notes,
                      delivers: supplier.delivers,
                      delivery_min_bales: supplier.delivery_min_bales,
                      delivery_radius_miles: supplier.delivery_radius_miles,
                      delivery_fee_pence: supplier.delivery_fee_pence,
                      delivery_per_mile_pence: supplier.delivery_per_mile_pence,
                      repeat_offered: supplier.repeat_offered,
                      paused: supplier.paused,
                    }
                  : null
              }
            />
          </section>

          {supplier && (
            <section className={a.card} style={{ marginBottom: 20 }}>
              <div className={a.cardTitle}>What you have for sale</div>
              {(listings ?? []).map((l) => {
                const tiers = (Array.isArray(l.discounts) ? l.discounts : []) as DiscountTier[];
                return (
                  <ListingRow
                    key={l.id}
                    regulars={(regulars ?? []).filter((r) => r.listing_id === l.id).length}
                    listing={{ ...l, discounts: tiers }}
                    summary={
                      <>
                        <strong>
                          {forageLabel(l.forage)}, {sizeLabel(l.bale_size).toLowerCase()}
                        </strong>
                        {!l.active && ' (not for sale)'}
                        <p className={h.meta}>
                          {l.stock_bales} bales · {formatGBP(l.price_pence)} each
                          {tiers.map((t) => ` · ${formatGBP(t.price_pence)} from ${t.min_bales}`).join('')}
                        </p>
                      </>
                    }
                  />
                );
              })}
              <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 14 }}>
                <div className={a.cardTitle} style={{ fontSize: 17 }}>
                  {(listings ?? []).length ? 'Add another' : 'Add your first listing'}
                </div>
                <AddListing />
              </div>
            </section>
          )}

          {(regulars ?? []).length > 0 && (
            <section className={a.card} style={{ marginBottom: 20 }}>
              <div className={a.cardTitle}>Regular customers</div>
              <p className={h.small}>
                Each delivery reaches you as a new paid order once the customer has paid for it, a few days before it’s due.
              </p>
              <table className={h.table}>
                <tbody>
                  {(regulars ?? []).map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.customer_name}
                        <br />
                        {r.postcode}
                      </td>
                      <td>
                        {r.bales} bales every {r.every_weeks === 1 ? 'week' : `${r.every_weeks} weeks`}
                      </td>
                      <td>{r.status === 'paused' ? 'Paused by the customer' : `Next around ${ukDay(`${r.next_due}T12:00:00Z`)}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {rest.length > 0 && (
            <section className={a.card}>
              <div className={a.cardTitle}>Past orders</div>
              <table className={h.table}>
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Bales</th>
                    <th>Yours</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rest.map((o) => (
                    <tr key={o.id}>
                      <td>
                        {orderRef(o.id)}
                        <br />
                        {ukDay(o.created_at)}
                      </td>
                      <td>{balesPhrase(o.bales, o.bale_size, o.forage)}</td>
                      <td>{formatGBP(o.supplier_pence ?? 0)}</td>
                      <td>{o.payout_sent_at ? `Paid to you ${ukDay(o.payout_sent_at)}` : (SUPPLIER_STATUS[o.status] ?? o.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <p className={h.small} style={{ marginTop: 16 }}>
            Payment goes to the account on <Link href="/account/bank">Bank details</Link>, once the customer’s money has
            cleared to us.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
