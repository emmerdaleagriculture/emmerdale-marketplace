import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { formatGBP } from '@/lib/sealedQuotes/money';
import { balesPhrase, CUSTOMER_STATUS, orderRef, type HayOrderStatus } from '@/lib/hay/catalog';
import { PHONE_DISPLAY } from '@/lib/site';
import { getStripe } from '@/lib/stripe';
import { PendingSplit } from './PendingSplit';
import f from '@/components/forms/forms.module.css';
import a from '../../../../auth.module.css';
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

/**
 * An order made up from several suppliers: one line each, and a link to that
 * supplier's part, where it is confirmed or a problem reported.
 */
export default async function HaySplitOrderPage({ params, searchParams }: Props) {
  const { token } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f]{36}$/.test(token)) notFound();
  const admin = createServiceRoleClient();
  const { data: g } = await admin.from('hay_order_groups').select('*').eq('token', token).maybeSingle();
  if (!g) notFound();
  const { data } = await admin
    .from('hay_orders')
    .select('id, token, bales, forage, bale_size, fulfilment, status, total_pence, customer_email, stripe_payment_intent_id, contractors(business_name, phone)')
    .eq('group_id', g.id)
    .order('bales', { ascending: false });
  const shares = data ?? [];
  if (!shares.length) notFound();

  const first = shares[0];
  const what = balesPhrase(g.bales, first.bale_size, first.forage);
  const pending = shares.every((s) => s.status === 'pending');
  const lapsed = shares.every((s) => s.status === 'void');
  const live = !pending && !lapsed;
  // Unpaid as far as we know: Stripe can be a few seconds ahead of its
  // webhook, so ask it before telling someone who has paid that they haven't.
  const session = pending && g.stripe_session_id ? await checkoutSession(g.stripe_session_id) : null;
  const justPaid = pending && (sp.paid === '1' || session?.status === 'complete');
  const payUrl = !justPaid && session?.status === 'open' ? session.url : null;
  const waiting = shares.filter((s) => s.status === 'paid').length;
  const refunded = shares.filter((s) => s.status === 'refunded').reduce((n, s) => n + s.total_pence, 0);

  return (
    <div className={a.wrap}>
      <SiteHeader />
      <main className={a.main}>
        <div className={a.wide}>
          <div className={a.eyebrow}>Order {orderRef(g.id)}</div>
          <h1 className={a.title}>
            {what[0].toUpperCase() + what.slice(1)}, <em>from {shares.length} suppliers</em>
          </h1>
          {justPaid && (
            <div className={h.good}>
              Thanks, your payment has gone through. We’re passing your order to the suppliers now; refresh in a moment
              to see their details. Your receipt is on its way to {first.customer_email}.
            </div>
          )}
          {pending && !justPaid && (
            <div className={h.notice}>
              This order hasn’t been paid{sp.cancelled === '1' ? ': you left the payment page' : ''}. Nothing has been
              charged. The bales are held for you for half an hour.
              <PendingSplit token={token} payUrl={payUrl} payLabel={`Pay ${formatGBP(g.total_pence)}`} />
            </div>
          )}
          {lapsed && (
            <div className={h.notice}>
              {first.stripe_payment_intent_id ? (
                <>
                  Your payment came through after this order had lapsed, and some of the bales had sold in the meantime.
                  We’re refunding you in full; it usually shows within 5 to 10 working days. Sorry about that.
                </>
              ) : (
                <>
                  This order wasn’t paid, so it lapsed and nothing was charged. <Link href="/hay-bales">Search again</Link>.
                </>
              )}
            </div>
          )}
          {live && (
            <p className={h.small}>
              {waiting > 0 &&
                (first.fulfilment === 'delivery'
                  ? 'Suppliers still to deliver have your number and address and will be in touch. '
                  : 'Ring each supplier you haven’t collected from yet to arrange a time. ')}
              Open a part to say it has arrived, or to tell us something’s wrong.
            </p>
          )}
          <div className={h.offers}>
            {shares.map((s, i) => (
              <div key={s.id} className={h.offer}>
                <div>
                  <p className={h.offerHead}>
                    {s.bales} bales from {live ? (s.contractors?.business_name ?? 'your supplier') : `supplier ${i + 1}`}
                  </p>
                  <p className={h.meta}>
                    {orderRef(s.id)} · {CUSTOMER_STATUS[s.status as HayOrderStatus]} · {formatGBP(s.total_pence)}
                  </p>
                  {live && s.status !== 'refunded' && s.contractors?.phone && (
                    <p className={h.meta}>
                      <a href={`tel:${s.contractors.phone.replace(/\s/g, '')}`}>{s.contractors.phone}</a>
                    </p>
                  )}
                </div>
                {live && (
                  <div className={h.priceCol}>
                    <Link className={f.btnYellow} href={`/hay-bales/orders/${s.token}`}>
                      Open
                    </Link>
                  </div>
                )}
              </div>
            ))}
          </div>
          <p>
            <strong>
              {live ? 'Paid' : 'Total'}: {formatGBP(g.total_pence)}
              {refunded > 0 && <> · refunded: {formatGBP(refunded)}</>}
            </strong>
          </p>
          <p className={h.small}>
            Questions? Ring {PHONE_DISPLAY} or reply to your receipt email, quoting {orderRef(g.id)}.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

async function checkoutSession(id: string) {
  try {
    return await getStripe().checkout.sessions.retrieve(id);
  } catch (err) {
    console.error('[hay] could not read the payment link:', err);
    return null;
  }
}
