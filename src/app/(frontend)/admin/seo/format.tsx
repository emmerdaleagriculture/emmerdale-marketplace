import styles from './seo.module.css';

export type Totals = { clicks: number; impressions: number; ctr: number; position: number };

export const fmtNumber = (n: number) => n.toLocaleString('en-GB');
export const fmtPct = (n: number) => `${(n * 100).toFixed(2)}%`;
export const fmtPosition = (n: number) => n.toFixed(1);

export function fmtSeconds(s: number) {
  if (s < 60) return `${s.toFixed(0)}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${Math.round(s - m * 60)}s`;
}

export function pathOf(url: string): string {
  try {
    return new URL(url).pathname || url;
  } catch {
    return url;
  }
}

/** Change against the period before. `invert` for position, where lower is better.
 * The arrow means better or worse, as it always has here; the sign is the change. */
export function Delta({ now, before, invert = false }: { now: number; before: number; invert?: boolean }) {
  if (before === 0) return <span className={styles.deltaFlat}>—</span>;
  const change = ((now - before) / before) * 100;
  const flat = Math.abs(change) < 0.5;
  const good = invert ? change < 0 : change > 0;
  return (
    <span className={flat ? styles.deltaFlat : good ? styles.deltaUp : styles.deltaDown}>
      {flat ? '·' : good ? '↑' : '↓'} {change > 0 ? '+' : ''}
      {change.toFixed(1)}%
    </span>
  );
}

/** Places gained or lost. Negative is better, so it is green. */
export function Moved({ by }: { by: number | null }) {
  if (by === null) return <span className={styles.deltaFlat}>—</span>;
  return (
    <span className={by < -0.5 ? styles.deltaUp : by > 0.5 ? styles.deltaDown : styles.deltaFlat}>
      {by > 0 ? '+' : ''}
      {by.toFixed(1)}
    </span>
  );
}
