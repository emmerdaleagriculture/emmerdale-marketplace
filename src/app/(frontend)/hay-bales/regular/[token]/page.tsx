import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { formatGBP } from '@/lib/sealedQuotes/money';
import { balesPhrase, orderRef } from '@/lib/hay/catalog';
import { PHONE_DISPLAY } from '@/lib/site';
import { PayNext, StatusButtons } from './RegularForms';
import a from '../../../auth.module.css';
import h from '@/components/hay/hay.module.css';

export const metadata: Metadata = {
  title: 'Your regular hay order',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ token: string }> };

const ukDate = (d: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long' }).format(
    new Date(`${d}T12:00:00Z`),
  );
const EVERY: Record<number, string> = { 1: 'every week', 2: 'every 2 weeks', 4: 'every 4 weeks', 8: 'every 8 weeks' };
/** How far ahead of its date a delivery can be paid for. */
const PAY_AHEAD_DAYS = 7;

/**
 * A regular order, reached from each pay-link email or text. Pay for the
 * next delivery at today's price; pause, restart or stop.
 */
export default async function RegularOrderPage({ params }: Props) {
  const { token } = await params;
  if (!/^[0-9a-f]{36}$/.test(token)) notFound();
  const admin = createServiceRoleClient();
  const { data: s } = await admin.from('hay_schedules').select('*').eq('token', token).maybeSingle();
  if (!s) notFound();

  const [{ data: listing }, { data: ct }, { data: recent }] = await Promise.all([
    admin.from('hay_listings').select('forage, bale_size').eq('id', s.listing_id).maybeSingle(),
    admin.from('contractors').select('business_name, phone').eq('id', s.contractor_id).maybeSingle(),
    admin
      .from('hay_orders')
      .select('id, token, status, total_pence, paid_at, created_at')
      .eq('schedule_id', s.id)
      .in('status', ['paid', 'fulfilled', 'confirmed', 'problem', 'refunded'])
      .order('created_at', { ascending: false })
      .limit(10),
  ]);
  const what = balesPhrase(s.bales, listing?.bale_size ?? '', listing?.forage ?? 'hay');
  const today = new Date().toISOString().slice(0, 10);
  const payableFrom = new Date(Date.parse(`${s.next_due}T00:00:00Z`) - PAY_AHEAD_DAYS * 86_400_000).toISOString().slice(0, 10);
  const canPay = s.status === 'active' && today >= payableFrom;

  const { data: priceRow } =
    s.status === 'active'
      ? await admin.rpc('hay_price', {
          p_listing_id: s.listing_id,
          p_bales: s.bales,
          p_fulfilment: s.fulfilment,
          p_lat: Number(s.lat),
          p_lng: Number(s.lng),
        })
      : { data: null };
  const price = priceRow as { ok: boolean; total_pence?: number; reason?: string } | null;

  return (
    <div className={a.wrap}>
      <SiteHeader />
      <main className={a.main}>
        <div className={a.wide} style={{ maxWidth: 720 }}>
          <div className={a.eyebrow}>
            Regular order · {s.status === 'active' ? EVERY[s.every_weeks] : s.status === 'paused' ? 'paused' : 'stopped'}
          </div>
          <h1 className={a.title}>
            {what[0].toUpperCase() + what.slice(1)}, <em>{EVERY[s.every_weeks]}</em>
          </h1>
          <p className={a.sub}>
            From {ct?.business_name ?? 'your supplier'}
            {ct?.phone ? ` (${ct.phone})` : ''}, {s.fulfilment === 'delivery' ? `delivered to ${s.address}, ${s.postcode}` : 'collected from their yard'}.
          </p>

          {s.status === 'cancelled' && (
            <div className={h.notice}>
              This regular order has stopped. <Link href="/hay-bales">Buy bales again</Link> any time.
            </div>
          )}
          {s.status === 'paused' && <div className={h.notice}>Paused: we won’t send pay links until you restart it.</div>}

          {s.status === 'active' && (
            <div className={a.card} style={{ marginBottom: 18 }}>
              <div className={a.cardTitle}>Next delivery: around {ukDate(s.next_due)}</div>
              {price?.ok && price.total_pence ? (
                canPay ? (
                  <>
                    <p className={h.small}>
                      {formatGBP(price.total_pence)} at today’s price, delivery and our service charge included. Once you’ve
                      paid, the supplier gets the order straight away.
                    </p>
                    <PayNext token={token} totalPence={price.total_pence} label={formatGBP(price.total_pence)} />
                  </>
                ) : (
                  <p className={h.small}>
                    Today’s price is {formatGBP(price.total_pence)}. We’ll send you a link to pay a few days before it’s due;
                    you can pay from here from {ukDate(payableFrom)}.
                  </p>
                )
              ) : (
                <p className={h.small}>
                  The supplier can’t fill this one at the moment
                  {price?.reason === 'stock' ? ' (not enough in stock)' : price?.reason === 'gone' ? ' (not selling just now)' : ''}.{' '}
                  <Link href={`/hay-bales`}>See who else has bales near you</Link>, or ring us on {PHONE_DISPLAY}.
                </p>
              )}
            </div>
          )}

          {s.status !== 'cancelled' && (
            <div className={a.card} style={{ marginBottom: 18 }}>
              <div className={a.cardTitle}>Change it</div>
              <p className={h.small}>
                Nothing is ever taken automatically: each delivery happens only once you’ve paid for it.
                {s.sms_ok ? ' We text and email the pay link.' : ' We email the pay link.'}
              </p>
              <StatusButtons token={token} status={s.status} smsOk={s.sms_ok} />
            </div>
          )}

          {(recent ?? []).length > 0 && (
            <div className={a.card}>
              <div className={a.cardTitle}>Deliveries so far</div>
              <table className={h.table}>
                <tbody>
                  {(recent ?? []).map((o) => (
                    <tr key={o.id}>
                      <td>
                        <Link href={`/hay-bales/orders/${o.token}`}>{orderRef(o.id)}</Link>
                      </td>
                      <td>{o.paid_at ? ukDate(o.paid_at.slice(0, 10)) : ''}</td>
                      <td>{formatGBP(o.total_pence)}</td>
                      <td>{o.status === 'confirmed' ? 'Complete' : o.status === 'refunded' ? 'Refunded' : 'In progress'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
