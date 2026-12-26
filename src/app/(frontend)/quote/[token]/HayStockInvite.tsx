import Link from 'next/link';
import q from './quote.module.css';

/**
 * For a contractor who has priced a hay job but has no bales listed in the hay
 * shop. The email version (hay_stock_invite) goes once; this shows each time.
 */
export function HayStockInvite() {
  return (
    <div className={q.pricedPanel}>
      <strong>Got bales to sell? List them in our hay shop.</strong> Customers nearby can buy them
      outright, delivered or collected, without you pricing each job. You set the price per bale, and
      our fee is added on top of it.
      <p style={{ margin: '10px 0 0' }}>
        <Link href="/account/hay">List your stock</Link>
      </p>
    </div>
  );
}
