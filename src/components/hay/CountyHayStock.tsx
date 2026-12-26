import { forageLabel, sizeLabel } from '@/lib/hay/catalog';
import type { CountyStockLine } from '@/lib/hay/countyStock';
import { formatGBP } from '@/lib/sealedQuotes/money';
import a from '@/app/(frontend)/auth.module.css';
import h from './hay.module.css';

const how = (l: CountyStockLine) =>
  l.delivery && l.collect ? 'Delivered or collect' : l.delivery ? 'Delivered' : 'Collect';

/** "large square (Heston)": only the first letter, Heston is a name. */
const bale = (size: string) => sizeLabel(size).replace(/^./, (c) => c.toLowerCase());

/** The bales on sale in reach of one county. Totals only: no supplier or yard. */
export function CountyHayStock({ county, lines }: { county: string; lines: CountyStockLine[] }) {
  if (lines.length === 0) return null;
  return (
    <section>
      <h2 className={a.groupTitle} style={{ marginTop: 28 }}>
        On sale in reach of {county}
      </h2>
      <div style={{ overflowX: 'auto' }}>
        <table className={h.table}>
          <thead>
            <tr>
              <th scope="col">Bale</th>
              <th scope="col">In stock</th>
              <th scope="col">Each, from</th>
              <th scope="col">How</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={`${l.forage} ${l.size}`}>
                <td>
                  {forageLabel(l.forage)}, {bale(l.size)}
                </td>
                <td>{l.bales.toLocaleString('en-GB')}</td>
                <td>{formatGBP(l.fromPence)}</td>
                <td>{how(l)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={a.sub} style={{ marginTop: 8 }}>
        Our fee is included; card costs and any delivery are added. Not every supplier reaches the
        whole county, so search your postcode above for exact prices.
      </p>
    </section>
  );
}
