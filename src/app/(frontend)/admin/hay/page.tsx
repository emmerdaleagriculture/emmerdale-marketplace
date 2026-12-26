import type { Metadata } from 'next';
import Link from 'next/link';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { formatGBP } from '@/lib/sealedQuotes/money';
import { BALE_SIZES, FORAGES, balesPhrase, forageLabel, orderRef, penceToPounds, sizeLabel } from '@/lib/hay/catalog';
import { PayoutForm, RefundForm, ResolveForm } from './HayAdminForms';
import { SupplierMap, type MapSupplier } from './SupplierMap';
import { ShopVisits } from './ShopVisits';
import h from '@/components/hay/hay.module.css';

export const metadata: Metadata = { title: 'Hay shop · Admin' };
export const dynamic = 'force-dynamic';

const ukWhen = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
    : '—';

const ORDER_STATUS: Record<string, string> = {
  pending: 'Awaiting payment',
  paid: 'Paid, to fulfil',
  fulfilled: 'Supplier says done',
  confirmed: 'Confirmed',
  problem: 'PROBLEM',
  refunded: 'Refunded',
  void: 'Lapsed unpaid',
};

/**
 * The hay shop from our side: problems to resolve, payouts owed (sent by
 * hand, once Stripe's funds are in the bank), everything else for reference,
 * and what's listed.
 */
export default async function AdminHayPage() {
  const admin = createServiceRoleClient();
  const [{ data: orders, error }, { data: listings }, { data: suppliers }, { count: regulars }, { data: config }] = await Promise.all([
    admin.from('hay_orders').select('*').neq('status', 'void').order('created_at', { ascending: false }).limit(300),
    admin.from('hay_listings').select('*').order('updated_at', { ascending: false }).limit(500),
    admin.from('hay_suppliers').select('*'),
    admin.from('hay_schedules').select('id', { head: true, count: 'exact' }).eq('status', 'active'),
    // The map draws reach the way the search measures it (hay_road_miles, hay_offers).
    admin.from('app_config').select('key, value').in('key', ['hay_road_factor', 'hay_collect_max_miles']),
  ]);
  if (error) throw error;

  const ids = [...new Set([...(orders ?? []).map((o) => o.contractor_id), ...(suppliers ?? []).map((s) => s.contractor_id)])];
  const { data: cts } = ids.length
    ? await admin.from('contractors').select('id, business_name, status').in('id', ids)
    : { data: [] };
  const name = new Map((cts ?? []).map((c) => [c.id, c.business_name]));
  const ctStatus = new Map((cts ?? []).map((c) => [c.id, c.status]));
  const supplierOf = new Map((suppliers ?? []).map((s) => [s.contractor_id, s]));

  const all = orders ?? [];
  const problems = all.filter((o) => o.status === 'problem');
  const owed = all.filter((o) => o.status === 'confirmed' && !o.payout_sent_at);
  const sold = all.filter((o) => ['paid', 'fulfilled', 'confirmed', 'problem'].includes(o.status));
  const takings = sold.reduce((n, o) => n + o.total_pence, 0);
  const fees = sold.reduce((n, o) => n + o.fee_pence, 0);

  const configNum = (key: string, fallback: number) => {
    const n = Number(config?.find((c) => c.key === key)?.value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  // Bales a customer could buy now: the same test the search makes (hay_offers).
  const paused = new Set((suppliers ?? []).filter((s) => s.paused).map((s) => s.contractor_id));
  const onSale = (listings ?? []).filter(
    (l) => l.active && !paused.has(l.contractor_id) && ctStatus.get(l.contractor_id) === 'approved',
  );
  const bales = (forage?: string, size?: string) =>
    onSale
      .filter((l) => (!forage || l.forage === forage) && (!size || l.bale_size === size))
      .reduce((n, l) => n + l.stock_bales, 0)
      .toLocaleString('en-GB');

  const mapSuppliers: MapSupplier[] = (suppliers ?? []).map((s) => {
    const open = (listings ?? []).filter((l) => l.contractor_id === s.contractor_id && !l.closed_at);
    return {
      id: s.contractor_id,
      name: name.get(s.contractor_id) ?? s.contractor_id.slice(0, 8),
      postcode: s.yard_postcode,
      place: s.yard_place,
      lat: Number(s.yard_lat),
      lng: Number(s.yard_lng),
      collect: s.collect,
      deliveryMiles: s.delivers ? s.delivery_radius_miles : null,
      live: !s.paused && ctStatus.get(s.contractor_id) === 'approved' && open.some((l) => l.active),
      listings: open.map(
        (l) =>
          `${forageLabel(l.forage)}, ${sizeLabel(l.bale_size).toLowerCase()} · ${l.stock_bales} at ${formatGBP(l.price_pence)}` +
          (l.active ? '' : ' (not for sale)'),
      ),
    };
  });

  const supplierCell = (id: string) => (
    <Link href={`/admin/contractors/${id}`}>{name.get(id) ?? id.slice(0, 8)}</Link>
  );

  return (
    <div>
      <h1>Hay shop</h1>
      <p>
        <strong>{bales()} bales in stock</strong>
      </p>
      <table className={h.table} style={{ maxWidth: 520, marginBottom: 16 }}>
        <thead>
          <tr>
            <th>Bales</th>
            {BALE_SIZES.map((b) => (
              <th key={b.value}>{b.short}</th>
            ))}
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {FORAGES.map((f) => (
            <tr key={f.value}>
              <td>{f.label}</td>
              {BALE_SIZES.map((b) => (
                <td key={b.value}>{bales(f.value, b.value)}</td>
              ))}
              <td>
                <strong>{bales(f.value)}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={h.small}>
        {sold.length} order{sold.length === 1 ? '' : 's'} paid · {formatGBP(takings)} taken · {formatGBP(fees)} service and card ·{' '}
        {(listings ?? []).filter((l) => l.active).length} live listings from {(suppliers ?? []).length} supplier{(suppliers ?? []).length === 1 ? '' : 's'} ·{' '}
        {regulars ?? 0} active regular order{regulars === 1 ? '' : 's'}. Payouts are
        owed once confirmed, and sent once the customer’s funds have reached the bank.
      </p>

      {problems.length > 0 && (
        <section>
          <h2>Problems ({problems.length})</h2>
          <table className={h.table}>
            <tbody>
              {problems.map((o) => (
                <tr key={o.id}>
                  <td>
                    <strong>{orderRef(o.id)}</strong>
                    <br />
                    {balesPhrase(o.bales, o.bale_size, o.forage)}, {o.fulfilment}
                    <br />
                    {o.customer_name} · {o.customer_phone} · {o.customer_email}
                  </td>
                  <td>{supplierCell(o.contractor_id)}</td>
                  <td style={{ maxWidth: 320 }}>
                    “{o.problem_text}”<br />
                    <span className={h.small}>{ukWhen(o.problem_at)}</span>
                  </td>
                  <td>
                    <ResolveForm orderId={o.id} />
                    <RefundForm orderId={o.id} total={formatGBP(o.total_pence)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section>
        <h2>Payouts owed ({owed.length})</h2>
        {owed.length === 0 ? (
          <p className={h.small}>None.</p>
        ) : (
          <table className={h.table}>
            <thead>
              <tr>
                <th>Order</th>
                <th>Supplier</th>
                <th>Owed</th>
                <th>Confirmed</th>
                <th>Record payment</th>
              </tr>
            </thead>
            <tbody>
              {owed.map((o) => (
                <tr key={o.id}>
                  <td>
                    {orderRef(o.id)}
                    <br />
                    {balesPhrase(o.bales, o.bale_size, o.forage)}
                  </td>
                  <td>{supplierCell(o.contractor_id)}</td>
                  <td>
                    {formatGBP(o.supplier_pence ?? 0)}
                    <br />
                    <span className={h.small}>
                      bales {formatGBP(o.goods_pence)}
                      {o.delivery_pence ? ` + delivery ${formatGBP(o.delivery_pence)}` : ''}
                    </span>
                  </td>
                  <td>
                    {ukWhen(o.confirmed_at)}
                    <br />
                    <span className={h.small}>by {o.confirmed_by}; paid {ukWhen(o.paid_at)}</span>
                  </td>
                  <td>
                    <PayoutForm orderId={o.id} owed={penceToPounds(o.supplier_pence ?? 0)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <ShopVisits paidOrders={sold.length} />

      <section>
        <h2>All orders</h2>
        <table className={h.table}>
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              <th>Supplier</th>
              <th>Total / ours</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {all.map((o) => (
              <tr key={o.id}>
                <td>
                  <Link href={`/hay-bales/orders/${o.token}`}>{orderRef(o.id)}</Link>
                  {o.group_id && <> (part of {orderRef(o.group_id)})</>}
                  <br />
                  {balesPhrase(o.bales, o.bale_size, o.forage)}, {o.fulfilment}
                  {o.miles != null ? ` (${o.miles} mi)` : ''}
                </td>
                <td>
                  {o.customer_name}
                  <br />
                  {o.postcode}
                </td>
                <td>{supplierCell(o.contractor_id)}</td>
                <td>
                  {formatGBP(o.total_pence)}
                  <br />
                  <span className={h.small}>{formatGBP(o.fee_pence)}</span>
                </td>
                <td>
                  {o.payout_sent_at ? `Paid out ${ukWhen(o.payout_sent_at)}` : ORDER_STATUS[o.status] ?? o.status}
                  <br />
                  <span className={h.small}>{ukWhen(o.created_at)}</span>
                  {o.refund_reason && (
                    <>
                      <br />
                      <span className={h.small}>{o.refund_reason}</span>
                    </>
                  )}
                </td>
                <td>
                  {['paid', 'fulfilled', 'confirmed'].includes(o.status) && !o.payout_sent_at && (
                    <RefundForm orderId={o.id} total={formatGBP(o.total_pence)} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Where suppliers are</h2>
        <SupplierMap
          suppliers={mapSuppliers}
          roadFactor={configNum('hay_road_factor', 1.2)}
          collectMaxMiles={configNum('hay_collect_max_miles', 60)}
        />
      </section>

      <section>
        <h2>Listings</h2>
        <table className={h.table}>
          <thead>
            <tr>
              <th>Supplier</th>
              <th>What</th>
              <th>Stock</th>
              <th>£/bale</th>
              <th>Routes</th>
            </tr>
          </thead>
          <tbody>
            {(listings ?? []).map((l) => {
              const s = supplierOf.get(l.contractor_id);
              const live = l.active && !s?.paused && ctStatus.get(l.contractor_id) === 'approved';
              return (
                <tr key={l.id}>
                  <td>
                    {supplierCell(l.contractor_id)}
                    <br />
                    <span className={h.small}>
                      {s?.yard_postcode} {s?.yard_place ? `(${s.yard_place})` : ''}
                    </span>
                  </td>
                  <td>
                    {forageLabel(l.forage)}, {sizeLabel(l.bale_size).toLowerCase()}
                    {l.closed_at ? (
                      <span className={h.small}> · removed by supplier</span>
                    ) : (
                      !live && <span className={h.small}> · not on sale</span>
                    )}
                  </td>
                  <td>{l.stock_bales}</td>
                  <td>{formatGBP(l.price_pence)}</td>
                  <td className={h.small}>
                    {s?.collect ? 'collect' : ''}
                    {s?.collect && s?.delivers ? ' · ' : ''}
                    {s?.delivers
                      ? `delivers ${s.delivery_radius_miles} mi, min ${s.delivery_min_bales}, ${formatGBP(s.delivery_fee_pence)} + ${formatGBP(s.delivery_per_mile_pence)}/mi`
                      : ''}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
