import { getStripe } from '@/lib/stripe';
import { createServiceRoleClient } from '@/lib/supabase/server';

/**
 * Refund a hay order in full through Stripe, then mark it refunded (which
 * emails the customer and the supplier). The refund carries an idempotency
 * key, so a retry after a failed write can never pay the customer back
 * twice. `restock` puts the bales back on the listing: right when we refund
 * for our own reasons, wrong when the supplier never had them.
 */
export async function refundHayOrder(
  orderId: string,
  reason: string,
  restock: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = createServiceRoleClient();
  const { data: o } = await admin
    .from('hay_orders')
    .select('id, status, total_pence, stripe_payment_intent_id, payout_sent_at')
    .eq('id', orderId)
    .maybeSingle();
  if (!o) return { ok: false, error: 'order not found' };
  if (!['paid', 'fulfilled', 'problem', 'confirmed'].includes(o.status)) return { ok: false, error: `order is ${o.status}` };
  if (o.payout_sent_at) return { ok: false, error: 'the supplier has already been paid' };
  if (!o.stripe_payment_intent_id?.startsWith('pi_')) return { ok: false, error: 'no card payment to refund' };

  try {
    await getStripe().refunds.create(
      // The amount matters: one payment can cover several suppliers' orders
      // (hay_order_groups), and only this one's money goes back.
      { payment_intent: o.stripe_payment_intent_id, amount: o.total_pence, metadata: { kind: 'hay_order', order_id: o.id } },
      { idempotencyKey: `hay-refund-${o.id}` },
    );
  } catch (err) {
    console.error('[hay] refund failed:', err);
    return { ok: false, error: err instanceof Error ? err.message : 'Stripe refused the refund' };
  }
  const { data, error } = await admin.rpc('hay_mark_refunded', { p_order_id: o.id, p_reason: reason, p_restock: restock });
  if (error || !(data as { ok?: boolean })?.ok) {
    console.error('[hay] refunded in Stripe but not marked:', error, data);
    return { ok: false, error: 'refunded in Stripe, but the order could not be marked refunded' };
  }
  return { ok: true };
}
