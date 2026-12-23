import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { Breadcrumb } from '@/components/Breadcrumb';
import { EnquiryForm } from '@/components/enquiry/EnquiryForm';
import { HaySearch } from '@/components/hay/HaySearch';
import { PageTracker, TrackStep } from '@/components/PageTracker';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { formatGBP } from '@/lib/sealedQuotes/money';
import { balesPhrase, forageLabel, sizeLabel } from '@/lib/hay/catalog';
import { upsellFor } from '@/lib/hay/upsell.server';
import { hayQueryString, readHayQuery, type HayQuery } from '@/lib/hay/search.server';
import f from '@/components/forms/forms.module.css';
import a from '../../auth.module.css';
import h from '@/components/hay/hay.module.css';

export const metadata: Metadata = {
  title: 'Hay, straw & haylage near you',
  robots: { index: false, follow: true },
};
export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * The shop's results: what can be delivered to, or collected near, the
 * customer's postcode, cheapest first. With nothing to buy, the customer
 * falls through to the enquiry, pre-filled, which is the old hay route.
 */
export default async function HayBuyPage({ searchParams }: Props) {
  const read = await readHayQuery(await searchParams);

  if (!read.ok) {
    return (
      <Shell>
        <h1 className={a.title}>Hay, straw &amp; haylage near you</h1>
        {read.error && <p className={f.error}>{read.error}</p>}
        {read.error && <TrackStep label="search:bad_postcode" />}
        <HaySearch {...read.partial} />
      </Shell>
    );
  }

  const q = read.q;
  const admin = createServiceRoleClient();
  const { data: offers, error } = await admin.rpc('hay_offers', {
    p_lat: q.lat,
    p_lng: q.lng,
    p_forage: q.forage,
    p_bale_size: q.size,
    p_bales: q.bales,
  });
  if (error) console.error('[hay] hay_offers failed:', error);
  const list = offers ?? [];
  // The price break just above their number, per offer, priced all in.
  const upsells = await Promise.all(
    list.map((o) =>
      upsellFor(admin, {
        listingId: o.listing_id,
        way: o.fulfilment as 'delivery' | 'collect',
        lat: q.lat,
        lng: q.lng,
        bales: q.bales,
        unitPricePence: o.unit_price_pence,
        totalPence: o.total_pence,
        discounts: o.discounts,
        stock: o.stock_bales,
      }),
    ),
  );
  const what = balesPhrase(q.bales, q.size, q.forage.toLowerCase());
  const qs = hayQueryString(q);
  // What was asked for and how it went, by postcode DISTRICT only — enough to
  // see where people want bales nobody lists, nothing that finds a house.
  const district = q.postcode.split(' ')[0];
  const asked = `${district} ${q.forage} ${q.size} ${q.bales}`;

  return (
    <Shell>
      <div className={a.eyebrow}>
        {forageLabel(q.forage)} · {sizeLabel(q.size)} · {q.postcode}
      </div>
      <h1 className={a.title}>
        {list.length > 0 ? (
          <>
            {list.length} way{list.length === 1 ? '' : 's'} to get {what}
          </>
        ) : (
          // Not "nobody near has": the notice below sends the order to the
          // suppliers who cover this postcode. What is missing is a listing.
          <>Ask suppliers near {q.postcode} for {what}</>
        )}
      </h1>

      <HaySearch postcode={q.postcode} forage={q.forage} size={q.size} bales={q.bales} cta="Search again" />
      <TrackStep label={list.length > 0 ? 'search:offers' : 'search:none'} />
      <TrackStep label={`asked ${asked} = ${list.length}`} />

      {list.length > 0 ? (
        <>
          <div className={h.offers}>
            {list.map((o, i) => {
              const up = upsells[i];
              return (
                <div key={`${o.listing_id}-${o.fulfilment}`} className={h.offer}>
                  <div>
                    <p className={h.offerHead}>
                      <span className={`${h.tag} ${o.fulfilment === 'collect' ? h.tagCollect : ''}`}>
                        {o.fulfilment === 'delivery' ? 'Delivered' : 'You collect'}
                      </span>
                      {sizeLabel(q.size)} {forageLabel(q.forage).toLowerCase()}
                      {o.yard_place ? ` from near ${o.yard_place}` : ''}
                    </p>
                    {o.description && <p style={{ margin: '6px 0 0' }}>{o.description}</p>}
                    <p className={h.meta}>
                      {o.miles != null && <>About {Math.round(Number(o.miles))} miles away · </>}
                      {formatGBP(o.unit_price_pence)} a bale from the supplier
                      {o.unit_price_pence < o.base_price_pence && <> (bulk price)</>}
                      {o.fulfilment === 'delivery' && o.delivery_pence > 0 && <> · delivery {formatGBP(o.delivery_pence)}</>}
                      {o.fulfilment === 'delivery' && o.delivery_pence === 0 && <> · free delivery</>}
                      {' · '}
                      {o.stock_bales} in stock
                    </p>
                    {up && (
                      <p className={h.upsell}>
                        <strong>
                          Buy {up.more} more and pay {formatGBP(up.eachPence)} a bale
                        </strong>{' '}
                        instead of {formatGBP(up.nowEachPence)}: {up.bales} bales for {formatGBP(up.totalPence)} all in.{' '}
                        <Link href={`/hay-bales/buy/${o.listing_id}?${hayQueryString({ ...q, bales: up.bales })}&way=${o.fulfilment}`}>
                          Buy {up.bales}
                        </Link>
                      </p>
                    )}
                    {o.fulfilment === 'collect' && o.collect_notes && <p className={h.meta}>Collection: {o.collect_notes}</p>}
                  </div>
                  <div className={h.priceCol}>
                    <div>
                      <div className={h.total}>{formatGBP(o.total_pence)}</div>
                      <div className={h.each}>
                        all in · {formatGBP(Math.round(o.total_pence / q.bales))} a bale
                      </div>
                    </div>
                    <Link
                      className={f.btnYellow}
                      href={`/hay-bales/buy/${o.listing_id}?${qs}&way=${o.fulfilment}`}
                    >
                      Buy now
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
          <p className={h.small}>
            Prices include our service charge and card costs. You pay now; the supplier is paid once
            you’ve had your bales. Not what you’re after?{' '}
            <a href="#enquiry">Send an enquiry instead</a> and we’ll ask suppliers for you.
          </p>
          <div id="enquiry" style={{ marginTop: 32 }}>
            <div className={a.groupTitle}>Or send an enquiry</div>
            <EnquiryFallback q={q} />
          </div>
        </>
      ) : (
        <NothingNear q={q} />
      )}
    </Shell>
  );
}

async function NothingNear({ q }: { q: HayQuery }) {
  const admin = createServiceRoleClient();
  const { data } = await admin.rpc('hay_near_misses', {
    p_lat: q.lat,
    p_lng: q.lng,
    p_forage: q.forage,
    p_bale_size: q.size,
    p_bales: q.bales,
  });
  const near = (data ?? {}) as { short_of_stock?: number; max_stock?: number | null; smallest_min?: number | null };
  const hint =
    near.max_stock != null && near.max_stock > 0 && near.max_stock < q.bales
      ? `A supplier in reach has ${near.max_stock}. Search for that many, or ask below for the full ${q.bales}.`
      : near.smallest_min != null && near.smallest_min > q.bales
        ? `A supplier in reach delivers from ${near.smallest_min} bales.`
        : null;
  return (
    <>
      <div className={h.notice}>
        Nothing listed for sale near {q.postcode} matches this order, but suppliers don’t list everything
        they have. Send us what you need and we’ll ask the hay and straw suppliers who cover {q.postcode};
        they’ll price it on your job page.
        {hint && (
          <>
            <br />
            {hint}
          </>
        )}
      </div>
      <div id="enquiry">
        <EnquiryFallback q={q} />
      </div>
    </>
  );
}

function EnquiryFallback({ q }: { q: { postcode: string; forage: string; size: string; bales: number } }) {
  return (
    <EnquiryForm
      category="hay"
      detailsLabel="Anything else the supplier should know?"
      detailsPlaceholder="e.g. good meadow hay for two horses, needed by the end of the month. Access is fine for a tractor and trailer"
      submitLabel="Send hay enquiry"
      initialPostcode={q.postcode}
      initialAnswers={{ forage: q.forage, bale_size: q.size, bale_count: String(q.bales) }}
    />
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className={a.wrap}>
      <PageTracker path="/hay-bales/buy" />
      <SiteHeader />
      <main className={a.main}>
        <div className={a.wide}>
          <Breadcrumb tone="light" items={[{ label: 'Hay, straw & haylage', href: '/hay-bales' }, { label: 'Buy' }]} />
          {children}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
