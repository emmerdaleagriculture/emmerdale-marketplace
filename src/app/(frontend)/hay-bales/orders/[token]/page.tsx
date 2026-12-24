import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { formatGBP } from '@/lib/sealedQuotes/money';
import { balesPhrase, CUSTOMER_STATUS, orderRef, type HayOrderStatus } from '@/lib/hay/catalog';
import { PHONE_DISPLAY } from '@/lib/site';
import { OrderActions } from './OrderActions';
import a from '../../../auth.module.css';
import h from '@/components/hay/hay.module.css';

export const metadata: Metadata = {
  title: 'Your hay order',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const ukDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long' }).format(new Date(iso));

/**
 * The customer's order, reached from the receipt email and from Checkout's
 * return. Before payment shows as paid (the webhook can be a few seconds
 * behind Stripe's redirect) a ?paid=1 return says so rather than "unpaid".
 */
export default async function HayOrderPage({ params, searchParams }: Props) {
  const { token } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f]{36}$/.test(token)) notFound();

  const admin = createServiceRoleClient();
  const { data: o } = await admin.from('hay_orders').select('*').eq('token', token).maybeSingle();
  if (!o) notFound();

  const status = o.status as HayOrderStatus;
  const paidState = ['paid', 'fulfilled', 'confirmed', 'problem'].includes(status);
  const [{ data: ct }, { data: yard }] = paidState
    ? await Promise.all([
        admin.from('contractors').select('business_name, contact_name, phone, email').eq('id', o.contractor_id).maybeSingle(),
        admin.from('hay_suppliers').select('yard_postcode, yard_place, collect_notes').eq('contractor_id', o.contractor_id).maybeSingle(),
      ])
    : [{ data: null }, { data: null }];
  const { data: schedule } = o.schedule_id
    ? await admin.from('hay_schedules').select('token, bales, every_weeks').eq('id', o.schedule_id).maybeSingle()
    : { data: null };
  const { data: group } = o.group_id
    ? await admin.from('hay_order_groups').select('token, bales').eq('id', o.group_id).maybeSingle()
    : { data: null };
  const what = balesPhrase(o.bales, o.bale_size, o.forage);
  const justPaid = sp.paid === '1' && status === 'pending';

  return (
    <div className={a.wrap}>
      <SiteHeader />
      <main className={a.main}>
        <div className={a.wide}>
          <div className={a.eyebrow}>
            Order {orderRef(o.id)} · {justPaid ? 'Payment received' : CUSTOMER_STATUS[status]}
          </div>
          <h1 className={a.title}>
            {what[0].toUpperCase() + what.slice(1)}, <em>{o.fulfilment === 'delivery' ? 'delivered' : 'to collect'}</em>
          </h1>

          {justPaid && (
            <div className={h.good}>
              Thanks, your payment has gone through. We’re passing your order to the supplier now; refresh
              in a moment to see their details. Your receipt is on its way to {o.customer_email}.
            </div>
          )}
          {status === 'pending' && !justPaid && (
            <div className={h.notice}>
              This order hasn’t been paid{sp.cancelled === '1' ? ': you left the payment page' : ''}. Nothing has
              been charged. The bales are held for you for half an hour;{' '}
              <Link href="/hay-bales">start again</Link> if the time runs out.
            </div>
          )}
          {status === 'void' && o.stripe_payment_intent_id && (
            <div className={h.notice}>
              Your payment came through after this order had lapsed, and the bales had sold in the meantime. We’re
              refunding you in full; it usually shows within 5 to 10 working days. Sorry about that. Ring {PHONE_DISPLAY}{' '}
              with any questions.
            </div>
          )}
          {status === 'void' && !o.stripe_payment_intent_id && (
            <div className={h.notice}>
              This order wasn’t paid, so it lapsed and nothing was charged.{' '}
              <Link href="/hay-bales">Search again</Link>.
            </div>
          )}
          {status === 'refunded' && (
            <div className={h.notice}>
              We refunded {formatGBP(o.total_pence)} to your card{o.refunded_at ? ` on ${ukDate(o.refunded_at)}` : ''}.
              It usually shows within 5 to 10 working days.
            </div>
          )}
          {status === 'problem' && (
            <div className={h.notice}>
              You told us something went wrong. We’ve held the supplier’s payment and we’ll be in touch. You can
              also ring us on {PHONE_DISPLAY}.
            </div>
          )}
          {status === 'confirmed' && <div className={h.good}>All done. Thanks for buying through us.</div>}
          {group && (
            <p className={h.small}>
              One supplier’s part of your order for {group.bales} bales.{' '}
              <Link href={`/hay-bales/orders/split/${group.token}`}>See the whole order</Link>
            </p>
          )}
          {schedule && (
            <div className={h.good}>
              This is part of your regular order ({balesPhrase(schedule.bales, o.bale_size, o.forage)} every{' '}
              {schedule.every_weeks === 1 ? 'week' : `${schedule.every_weeks} weeks`}).{' '}
              <Link href={`/hay-bales/regular/${schedule.token}`}>Manage it or pay for the next one</Link>.
            </div>
          )}

          <div className={h.split} style={{ marginTop: 18 }}>
            <div className={a.card}>
              {paidState && ct ? (
                <>
                  <div className={a.cardTitle}>Your supplier</div>
                  <p style={{ margin: '0 0 6px', fontWeight: 700 }}>{ct.business_name}</p>
                  {ct.contact_name && <p style={{ margin: '0 0 6px' }}>{ct.contact_name}</p>}
                  {ct.phone && (
                    <p style={{ margin: '0 0 6px' }}>
                      <a href={`tel:${ct.phone.replace(/\s/g, '')}`}>{ct.phone}</a>
                    </p>
                  )}
                  {o.fulfilment === 'collect' && yard && (
                    <p className={h.small}>
                      Collect from {yard.yard_postcode}
                      {yard.yard_place ? ` (${yard.yard_place})` : ''}.
                      {yard.collect_notes && <> {yard.collect_notes}</>}
                    </p>
                  )}
                  <p className={h.small}>
                    {status === 'paid' &&
                      (o.fulfilment === 'delivery'
                        ? `They have your number and address and will be in touch to arrange delivery. If it hasn’t come within 7 days, we refund you in full.`
                        : 'Ring them to arrange a time to collect. If the bales aren’t ready within 7 days, we refund you in full.')}
                    {status === 'fulfilled' &&
                      `The supplier says your bales have been ${o.fulfilment === 'delivery' ? 'delivered' : 'collected'}. If anything’s wrong, tell us within 3 days, before we pay them.`}
                  </p>
                  {(status === 'paid' || status === 'fulfilled') && (
                    <OrderActions token={token} fulfilled={status === 'fulfilled'} way={o.fulfilment} />
                  )}
                </>
              ) : (
                <>
                  <div className={a.cardTitle}>What happens next</div>
                  <p className={h.small}>
                    Once you’ve paid, the supplier gets your order with your number, and you get theirs here and by
                    email.
                  </p>
                </>
              )}
            </div>

            <div className={a.card}>
              <div className={a.cardTitle}>Order</div>
              <table className={h.lines}>
                <tbody>
                  <tr>
                    <td>
                      {o.bales} × {formatGBP(o.unit_price_pence)}
                    </td>
                    <td>{formatGBP(o.goods_pence)}</td>
                  </tr>
                  {o.fulfilment === 'delivery' && (
                    <tr>
                      <td>Delivery</td>
                      <td>{o.delivery_pence ? formatGBP(o.delivery_pence) : 'Free'}</td>
                    </tr>
                  )}
                  <tr>
                    <td>Service and card charge</td>
                    <td>{formatGBP(o.fee_pence)}</td>
                  </tr>
                  <tr>
                    <td>{paidState || status === 'refunded' ? 'Paid' : 'Total'}</td>
                    <td>{formatGBP(o.total_pence)}</td>
                  </tr>
                </tbody>
              </table>
              <p className={h.small}>
                {o.fulfilment === 'delivery' ? <>To: {o.address}, {o.postcode}</> : <>Your postcode: {o.postcode}</>}
                {o.notes && (
                  <>
                    <br />
                    Your note: {o.notes}
                  </>
                )}
              </p>
            </div>
          </div>
          <p className={h.small}>
            Questions? Ring {PHONE_DISPLAY} or reply to your receipt email, quoting {orderRef(o.id)}.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
