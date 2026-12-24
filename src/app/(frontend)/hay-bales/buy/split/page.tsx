import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { Breadcrumb } from '@/components/Breadcrumb';
import { PageTracker, TrackStep } from '@/components/PageTracker';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { formatGBP } from '@/lib/sealedQuotes/money';
import { balesPhrase } from '@/lib/hay/catalog';
import { hayQueryString, readHayQuery } from '@/lib/hay/search.server';
import { loadSplit } from '@/lib/hay/split.server';
import { OrderForm } from '../[listingId]/OrderForm';
import f from '@/components/forms/forms.module.css';
import a from '../../../auth.module.css';
import h from '@/components/hay/hay.module.css';

export const metadata: Metadata = {
  title: 'Buy hay, straw or haylage',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** One order made up from several suppliers, priced again, and the order form. */
export default async function HaySplitCheckoutPage({ searchParams }: Props) {
  const sp = await searchParams;
  const read = await readHayQuery(sp);
  const way = sp.way === 'collect' ? 'collect' : 'delivery';
  const back = read.ok ? `/hay-bales/buy?${hayQueryString(read.q)}` : '/hay-bales';
  const split = read.ok ? await loadSplit(createServiceRoleClient(), read.q, way) : null;

  if (!read.ok || !split) {
    return (
      <Shell back={back}>
        <h1 className={a.title}>Those bales aren’t available any more</h1>
        <TrackStep label="checkout:unavailable" />
        <p className={a.sub}>
          Some may have just sold. <Link href={back}>See what else is available</Link>.
        </p>
      </Shell>
    );
  }
  const q = read.q;
  const n = split.shares.length;
  const what = balesPhrase(q.bales, q.size, q.forage);
  const sum = (k: 'deliveryPence' | 'feePence') => split.shares.reduce((t, s) => t + s[k], 0);

  return (
    <Shell back={back}>
      <TrackStep label={`checkout:${way}`} />
      <div className={a.eyebrow}>{way === 'delivery' ? 'Delivered' : 'You collect'}</div>
      <h1 className={a.title}>
        {what[0].toUpperCase() + what.slice(1)} <em>from {n} suppliers</em>
      </h1>
      <div className={h.split}>
        <div className={a.card}>
          <div className={a.cardTitle}>Your details</div>
          <OrderForm
            splitKey={split.key}
            way={way}
            bales={q.bales}
            postcode={q.postcode}
            forage={q.forage}
            size={q.size}
            totalPence={split.totalPence}
            totalLabel={formatGBP(split.totalPence)}
          />
        </div>
        <div>
          <div className={a.card}>
            <div className={a.cardTitle}>Your order</div>
            <table className={h.lines}>
              <tbody>
                {split.shares.map((s) => (
                  <tr key={s.listingId}>
                    <td>
                      {s.bales} × {formatGBP(s.unitPricePence)}
                      {s.yardPlace && <> from near {s.yardPlace}</>}
                      {s.miles != null && <> (about {Math.round(Number(s.miles))} miles)</>}
                    </td>
                    <td>{formatGBP(s.goodsPence)}</td>
                  </tr>
                ))}
                {way === 'delivery' && (
                  <tr>
                    <td>{n} deliveries</td>
                    <td>{sum('deliveryPence') ? formatGBP(sum('deliveryPence')) : 'Free'}</td>
                  </tr>
                )}
                <tr>
                  <td>Service and card charge</td>
                  <td>{formatGBP(sum('feePence'))}</td>
                </tr>
                <tr>
                  <td>Total</td>
                  <td>{formatGBP(split.totalPence)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className={h.good}>
            <strong>How it works.</strong> You pay once. Each supplier gets their part straight away, with your number to
            arrange {way === 'delivery' ? 'their own delivery, so the bales come on different days' : 'collection from their yard'}.
            The bales come from different farms, so they may not all look the same. We hold the money until you’ve had
            them. If a supplier’s part isn’t {way === 'delivery' ? 'delivered' : 'ready to collect'} within 7 days, we
            refund you for that part in full; the rest of your order still goes ahead.
          </div>
        </div>
      </div>
      <p className={f.hint}>
        By paying you agree to our <Link href="/customer-terms">customer terms</Link>. We share your name, number and{' '}
        {way === 'delivery' ? 'address' : 'postcode'} with these {n} suppliers only, to fulfil the order.
      </p>
    </Shell>
  );
}

function Shell({ children, back }: { children: React.ReactNode; back: string }) {
  return (
    <div className={a.wrap}>
      <PageTracker path="/hay-bales/buy/checkout" />
      <SiteHeader />
      <main className={a.main}>
        <div className={a.wide}>
          <Breadcrumb
            tone="light"
            items={[{ label: 'Hay, straw & haylage', href: '/hay-bales' }, { label: 'Buy', href: back }, { label: 'Order' }]}
          />
          {children}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
