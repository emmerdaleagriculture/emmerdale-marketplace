import { BALE_SIZES, FORAGES } from '@/lib/hay/catalog';
import f from '@/components/forms/forms.module.css';
import a from '@/app/(frontend)/auth.module.css';
import h from './hay.module.css';

/**
 * Postcode, what, what size, how many → /hay-bales/buy. A plain GET form:
 * it works without JavaScript and the results page is a shareable URL.
 */
export function HaySearch({
  postcode = '',
  forage = 'hay',
  size = 'small',
  bales = '',
  cta = 'Find bales',
}: {
  postcode?: string;
  forage?: string;
  size?: string;
  bales?: string | number;
  cta?: string;
}) {
  return (
    <form action="/hay-bales/buy" method="get" className={a.card}>
      <div className={h.search}>
        <label className={f.field}>
          <span className={f.label}>Your postcode</span>
          <input
            className={f.input}
            name="pc"
            required
            defaultValue={postcode}
            autoComplete="postal-code"
            placeholder="e.g. SO51 6GA"
          />
        </label>
        <label className={f.field}>
          <span className={f.label}>What</span>
          <select className={h.select} name="forage" defaultValue={forage}>
            {FORAGES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className={f.field}>
          <span className={f.label}>Bale</span>
          <select className={h.select} name="size" defaultValue={size}>
            {BALE_SIZES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className={f.field}>
          <span className={f.label}>How many</span>
          <input
            className={f.input}
            name="bales"
            type="number"
            inputMode="numeric"
            min={1}
            max={2000}
            required
            defaultValue={bales}
            placeholder="e.g. 20"
          />
        </label>
        <button className={f.btnYellow} type="submit">
          {cta}
        </button>
      </div>
    </form>
  );
}
