import { PageTracker, TrackStep } from '@/components/PageTracker';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { Breadcrumb } from '@/components/Breadcrumb';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { formatGBP } from '@/lib/sealedQuotes/money';
import { balesPhrase } from '@/lib/hay/catalog';
import { hayQueryString, readHayQuery } from '@/lib/hay/search.server';
import { upsellFor } from '@/lib/hay/upsell.server';
import { OrderForm } from './OrderForm';
import f from '@/components/forms/forms.module.css';
import a from '../../../auth.module.css';
import h from '@/components/hay/hay.module.css';

export const metadata: Metadata = {
  title: 'Buy hay, straw or haylage',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ listingId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** One offer, priced again for this postcode, and the order form. */
export default async function HayCheckoutPage({ params, searchParams }: Props) {
  const { listingId } = await params;
  const sp = await searchParams;
  const read = await readHayQuery(sp);
  const way = sp.way === 'collect' ? 'collect' : 'delivery';

  if (!read.ok || !UUID.test(listingId)) {
    return (
      <Shell back="/hay-bales">
        <h1 className={a.title}>Those bales can’t be found</h1>
        <TrackStep label="checkout:not_found" />
        <p className={a.sub}>
          <Link href="/hay-bales">Start a new search</Link>.
        </p>
      </Shell>
    );
  }
  const q = read.q;
  const back = `/hay-bales/buy?${hayQueryString(q)}`;

  const admin = createServiceRoleClient();
  // The price and the listing (with its supplier, one query through the FK)
  // don't depend on each other: asked together, the page waits for one round
  // trip instead of three before the upsell's.
  const [{ data }, { data: listing }] = await Promise.all([
    admin.rpc('hay_price', {
      p_listing_id: listingId,
      p_bales: q.bales,
      p_fulfilment: way,
      p_lat: q.lat,
      p_lng: q.lng,
    }),
    admin
      .from('hay_listings')
      .select('description, discounts, stock_bales, hay_suppliers(yard_place, collect_notes, repeat_offered)')
      .eq('id', listingId)
      .maybeSingle(),
  ]);
  const price = data as
    | { ok: true; goods_pence: number; delivery_pence: number; fee_pence: number; total_pence: number; unit_price_pence: number; miles: number | null; forage: string; bale_size: string }
    | { ok: false; reason: string }
    | null;

  if (!price?.ok) {
    return (
      <Shell back={back}>
        <h1 className={a.title}>Those bales aren’t available any more</h1>
        <TrackStep label="checkout:unavailable" />
        <p className={a.sub}>
          They may have just sold, or the supplier has changed their listing.{' '}
          <Link href={back}>See what else is available</Link>.
        </p>
      </Shell>
    );
  }

  const supplier = (listing?.hay_suppliers ?? null) as
    | { yard_place: string | null; collect_notes: string | null; repeat_offered: boolean }
    | null;
  const what = balesPhrase(q.bales, price.bale_size, price.forage);
  const up = listing
    ? await upsellFor(admin, {
        listingId,
        way,
        lat: q.lat,
        lng: q.lng,
        bales: q.bales,
        unitPricePence: price.unit_price_pence,
        totalPence: price.total_pence,
        discounts: listing.discounts,
        stock: listing.stock_bales,
      })
    : null;

  return (
    <Shell back={back}>
      <TrackStep label={`checkout:${way}`} />
      <div className={a.eyebrow}>{way === 'delivery' ? 'Delivered' : 'You collect'}</div>
      <h1 className={a.title}>
        {what[0].toUpperCase() + what.slice(1)}
        {supplier?.yard_place ? <em> from near {supplier.yard_place}</em> : null}
      </h1>

      <div className={h.split}>
        <div className={a.card}>
          <div className={a.cardTitle}>Your details</div>
          <OrderForm
            listingId={listingId}
            way={way}
            bales={q.bales}
            postcode={q.postcode}
            forage={q.forage}
            size={q.size}
            totalPence={price.total_pence}
            totalLabel={formatGBP(price.total_pence)}
            repeatOffered={Boolean(supplier?.repeat_offered)}
          />
        </div>

        <div>
          <div className={a.card}>
            <div className={a.cardTitle}>Your order</div>
            {listing?.description && <p className={h.small}>{listing.description}</p>}
            <table className={h.lines}>
              <tbody>
                <tr>
                  <td>
                    {q.bales} × {formatGBP(price.unit_price_pence)}
                  </td>
                  <td>{formatGBP(price.goods_pence)}</td>
                </tr>
                {way === 'delivery' && (
                  <tr>
                    <td>Delivery{price.miles != null ? ` (about ${Math.round(price.miles)} miles)` : ''}</td>
                    <td>{price.delivery_pence ? formatGBP(price.delivery_pence) : 'Free'}</td>
                  </tr>
                )}
                <tr>
                  <td>Service and card charge</td>
                  <td>{formatGBP(price.fee_pence)}</td>
                </tr>
                <tr>
                  <td>Total</td>
                  <td>{formatGBP(price.total_pence)}</td>
                </tr>
              </tbody>
            </table>
            {up && (
              <p className={h.upsell}>
                <strong>
                  Buy {up.more} more and pay {formatGBP(up.eachPence)} a bale
                </strong>{' '}
                instead of {formatGBP(up.nowEachPence)}: {up.bales} bales for {formatGBP(up.totalPence)} all in.{' '}
                <Link href={`/hay-bales/buy/${listingId}?${hayQueryString({ ...q, bales: up.bales })}&way=${way}`}>
                  Make it {up.bales}
                </Link>
              </p>
            )}
            {way === 'collect' && (
              <p className={h.small}>
                {price.miles != null && <>About {Math.round(price.miles)} miles from {q.postcode}. </>}
                You get the yard address and the supplier’s number as soon as you’ve paid.
                {supplier?.collect_notes && (
                  <>
                    <br />
                    Collection: {supplier.collect_notes}
                  </>
                )}
              </p>
            )}
          </div>
          <div className={h.good}>
            <strong>How it works.</strong> You pay now and the supplier gets your order straight away,
            with your number to arrange {way === 'delivery' ? 'delivery' : 'collection'}. We hold the money
            until you’ve had your bales. If they haven’t been {way === 'delivery' ? 'delivered' : 'ready to collect'}{' '}
            within 7 days, you get a full refund. Something wrong when they arrive? Tell us from your order
            page and we hold the supplier’s payment while we sort it out.
          </div>
        </div>
      </div>
      <p className={f.hint}>
        By paying you agree to our <Link href="/customer-terms">customer terms</Link>. We share your name,
        number and {way === 'delivery' ? 'address' : 'postcode'} with this supplier only, to fulfil the order.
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
            items={[
              { label: 'Hay, straw & haylage', href: '/hay-bales' },
              { label: 'Buy', href: back },
              { label: 'Order' },
            ]}
          />
          {children}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
