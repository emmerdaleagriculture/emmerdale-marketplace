import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment } from 'react';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { Breadcrumb } from '@/components/Breadcrumb';
import { EnquiryForm } from '@/components/enquiry/EnquiryForm';
import { HaySearch } from '@/components/hay/HaySearch';
import { PageTracker, TrackStep } from '@/components/PageTracker';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { formatGBP } from '@/lib/sealedQuotes/money';
import { BALE_SIZES, FORAGE_SUBSTITUTES, balesPhrase, forageLabel, sizeLabel } from '@/lib/hay/catalog';
import { upsellFor } from '@/lib/hay/upsell.server';
import { loadSplit, type SplitOffer } from '@/lib/hay/split.server';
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
 * customer's postcode. The size they asked for comes first, cheapest first;
 * then the same forage in every other size in reach, so a customer who
 * picked the wrong size (or wasn't sure) still sees what they could buy
 * (user, 2026-12-24). Last, for hay, haylage in every size: someone short
 * of hay may use it instead (FORAGE_SUBSTITUTES). With nothing to buy, the customer falls
 * through to the enquiry, pre-filled, which is the old hay route.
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
  // One search per forage and size, together: the asked-for size first, the
  // rest in the catalogue's order, then the same again for each substitute
  // forage. Each offer carries its forage and size, for its label and its
  // Buy link.
  const sizes = [q.size, ...BALE_SIZES.map((b) => b.value).filter((v) => v !== q.size)];
  const forages = [q.forage, ...(FORAGE_SUBSTITUTES[q.forage] ?? [])];
  let askedFailed = false;
  const groups = await Promise.all(
    forages.flatMap((forage) =>
      sizes.map(async (size) => {
        const { data, error } = await admin.rpc('hay_offers', {
          p_lat: q.lat,
          p_lng: q.lng,
          p_forage: forage,
          p_bale_size: size,
          p_bales: q.bales,
        });
        if (error) {
          console.error('[hay] hay_offers failed:', forage, size, error);
          if (forage === q.forage && size === q.size) askedFailed = true;
        }
        return (data ?? []).map((o) => ({ ...o, forage, size }));
      }),
    ),
  );
  const list = groups.flat();
  const exact = groups[0].length;
  const sameForage = list.filter((o) => o.forage === q.forage).length;
  // Their own size may be in reach but short of stock or under a delivery
  // minimum: say so above the alternatives rather than imply there is none.
  // Nobody in reach has the lot: can two to four of them make it up, in one
  // order (user, 2026-12-24)?
  const short = exact === 0 && !askedFailed;
  const [near, ...mixes] = await Promise.all([
    short ? nearMisses(q) : null,
    short ? loadSplit(admin, q, 'delivery') : null,
    short ? loadSplit(admin, q, 'collect') : null,
  ]);
  const splits = mixes.filter((m): m is SplitOffer => m != null);
  // Someone does have plenty, but only delivers bigger loads than this.
  const minimum = near?.stockedMin
    ? `One supplier in reach could do it all, but only delivers ${near.stockedMin} bales or more.`
    : null;
  const hint = near?.hint ?? minimum;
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
  // What was asked for and how it went, by postcode DISTRICT only — enough to
  // see where people want bales nobody lists, nothing that finds a house.
  const district = q.postcode.split(' ')[0];
  const asked = `${district} ${q.forage} ${q.size} ${q.bales}`;
  const forage = forageLabel(q.forage).toLowerCase();

  return (
    <Shell>
      <div className={a.eyebrow}>
        {forageLabel(q.forage)} · {sizeLabel(q.size)} · {q.postcode}
      </div>
      <h1 className={a.title}>
        {exact > 0 ? (
          <>
            {exact} way{exact === 1 ? '' : 's'} to get {what}
          </>
        ) : splits.length > 0 ? (
          <>We can get you {what} from more than one supplier</>
        ) : list.length > 0 && askedFailed ? (
          <>What’s for sale near {q.postcode}</>
        ) : list.length > 0 ? (
          // "No match", not "none listed": short stock also gives no offers.
          <>
            No match for {what} near {q.postcode}, but there is{' '}
            {sameForage > 0 ? `other ${forage}` : forageLabel(list[0].forage).toLowerCase()}
          </>
        ) : (
          // Not "nobody near has": the notice below sends the order to the
          // suppliers who cover this postcode. What is missing is a listing.
          <>Ask suppliers near {q.postcode} for {what}</>
        )}
      </h1>

      <HaySearch postcode={q.postcode} forage={q.forage} size={q.size} bales={q.bales} cta="Search again" />
      {/* search:offers = something to buy, in any size; `asked … = n` counts
          the size asked for only, so the misses on /admin/hay stay misses. */}
      <TrackStep label={list.length > 0 || splits.length > 0 ? 'search:offers' : 'search:none'} />
      {splits.length > 0 && <TrackStep label="search:split" />}
      {/* A failed lookup is not a miss: none of these when it was ours. */}
      {!askedFailed && exact === 0 && sameForage > 0 && <TrackStep label="search:other_sizes_only" />}
      {!askedFailed && sameForage === 0 && list.length > 0 && <TrackStep label="search:substitute_only" />}
      {!askedFailed && <TrackStep label={`asked ${asked} = ${exact}`} />}

      {splits.length > 0 && (
        <>
          <div className={h.notice}>
            {minimum ?? `No single supplier in reach has ${q.bales}.`} We can make up your order from several. You pay
            once, and we pass each supplier their part.
          </div>
          <div className={h.offers}>
            {splits.map((s) => (
              <SplitCard key={s.way} q={q} split={s} />
            ))}
          </div>
        </>
      )}
      {list.length > 0 || splits.length > 0 ? (
        <>
          {splits.length === 0 && hint && <div className={h.notice}>{hint}</div>}
          {list.length > exact && (
            <p className={h.small}>
              Every price below is for {q.bales} bale{q.bales === 1 ? '' : 's'}, whatever the size. A round or large
              square bale holds as much as many small ones, so change the number above if you switch size.
            </p>
          )}
          <div className={h.offers}>
            {list.map((o, i) => {
              const up = upsells[i];
              const oq = { ...q, forage: o.forage, size: o.size };
              const prev = list[i - 1];
              const newGroup = !prev || prev.forage !== o.forage || prev.size !== o.size;
              const asAsked = o.forage === q.forage && o.size === q.size;
              const oForage = forageLabel(o.forage).toLowerCase();
              return (
                <Fragment key={`${o.forage}-${o.listing_id}-${o.fulfilment}`}>
                {newGroup && !asAsked && (
                  <div className={a.groupTitle} style={{ marginTop: i === 0 ? 0 : 24 }}>
                    {o.forage !== q.forage
                      ? `If you can use ${oForage} instead: ${sizeLabel(o.size)} bales`
                      : `${i === 0 ? 'Available near you' : 'Also near you'}: ${sizeLabel(o.size)} bales`}
                  </div>
                )}
                <div className={h.offer}>
                  <div>
                    <p className={h.offerHead}>
                      <span className={`${h.tag} ${o.fulfilment === 'collect' ? h.tagCollect : ''}`}>
                        {o.fulfilment === 'delivery' ? 'Delivered' : 'You collect'}
                      </span>
                      {sizeLabel(o.size)} {oForage}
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
                        <Link href={`/hay-bales/buy/${o.listing_id}?${hayQueryString({ ...oq, bales: up.bales })}&way=${o.fulfilment}`}>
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
                      href={`/hay-bales/buy/${o.listing_id}?${hayQueryString(oq)}&way=${o.fulfilment}`}
                    >
                      Buy now
                    </Link>
                  </div>
                </div>
                </Fragment>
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
        <NothingNear q={q} hint={hint} />
      )}
    </Shell>
  );
}

/** The whole order, made up from several suppliers. */
function SplitCard({ q, split }: { q: HayQuery; split: SplitOffer }) {
  const n = split.shares.length;
  return (
    <div className={h.offer}>
      <div>
        <p className={h.offerHead}>
          <span className={`${h.tag} ${split.way === 'collect' ? h.tagCollect : ''}`}>
            {split.way === 'delivery' ? 'Delivered' : 'You collect'}
          </span>
          All {q.bales} in one order, from {n} suppliers
        </p>
        {split.shares.map((s) => (
          <p key={s.listingId} className={h.meta}>
            {s.bales} {s.yardPlace ? `from near ${s.yardPlace}` : 'from a supplier in reach'}
            {s.miles != null && <>, about {Math.round(Number(s.miles))} miles away</>} · {formatGBP(s.unitPricePence)} a bale
            {split.way === 'delivery' && <> · {s.deliveryPence ? `delivery ${formatGBP(s.deliveryPence)}` : 'free delivery'}</>}
          </p>
        ))}
        <p className={h.meta}>
          {split.way === 'delivery' ? `${n} separate deliveries.` : `You collect from ${n} yards.`}
        </p>
      </div>
      <div className={h.priceCol}>
        <div>
          <div className={h.total}>{formatGBP(split.totalPence)}</div>
          <div className={h.each}>all in · {formatGBP(Math.round(split.totalPence / q.bales))} a bale</div>
        </div>
        <Link className={f.btnYellow} href={`/hay-bales/buy/split?${hayQueryString(q)}&way=${split.way}`}>
          Buy all {q.bales}
        </Link>
      </div>
    </div>
  );
}

/** What would make the asked-for size work: fewer bales, or enough to deliver. */
async function nearMisses(q: HayQuery): Promise<{ hint: string | null; stockedMin: number | null }> {
  const admin = createServiceRoleClient();
  const { data } = await admin.rpc('hay_near_misses', {
    p_lat: q.lat,
    p_lng: q.lng,
    p_forage: q.forage,
    p_bale_size: q.size,
    p_bales: q.bales,
  });
  const near = (data ?? {}) as { short_of_stock?: number; max_stock?: number | null; smallest_min?: number | null; stocked_min?: number | null };
  const hint = near.max_stock != null && near.max_stock > 0 && near.max_stock < q.bales
      ? `A supplier in reach has ${near.max_stock}. Search for that many, or ask below for the full ${q.bales}.`
      : near.smallest_min != null && near.smallest_min > q.bales
        ? `A supplier in reach delivers from ${near.smallest_min} bales.`
        : null;
  return { hint, stockedMin: near.stocked_min ?? null };
}

function NothingNear({ q, hint }: { q: HayQuery; hint: string | null }) {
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
