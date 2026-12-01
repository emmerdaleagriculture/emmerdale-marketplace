import { loadBacklinkTargets, BACKLINK_DAYS } from '@/lib/seoAgent/backlinks.server';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { markBacklinkDoneAction, undoBacklinkDoneAction } from './actions';
import type { AnchorKind } from '@/lib/seoAgent/backlinks';
import s from '../../admin.module.css';
import styles from '../seo.module.css';

const KIND: Record<AnchorKind, string> = {
  brand: 'Brand',
  url: 'Bare URL',
  partial: 'Descriptive',
  exact: 'Exact match',
};

const fmtDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' });

/**
 * Cheatcode › Backlinks: the pages a link campaign should point at, ranked by
 * the clicks they would gain at position 3, each with its anchors. Built
 * from Search Console (src/lib/seoAgent/backlinks.ts); nothing is stored.
 */
export async function BacklinksSection() {
  let data: Awaited<ReturnType<typeof loadBacklinkTargets>>;
  try {
    data = await loadBacklinkTargets();
  } catch (err) {
    return (
      <section className={styles.error}>
        <h2>Couldn’t read Search Console</h2>
        <pre>{err instanceof Error ? err.message : String(err)}</pre>
      </section>
    );
  }
  const { from, to } = data;
  const { data: doneRows } = await createServiceRoleClient()
    .from('seo_backlinks_done')
    .select('path, note, done_at')
    .order('done_at', { ascending: false });
  const done = doneRows ?? [];
  const donePaths = new Set(done.map((d) => d.path));
  const targets = data.targets.filter((t) => !donePaths.has(t.path)).slice(0, 15);
  const now = new Map(data.targets.map((t) => [t.path, t]));

  return (
    <>
      <section className={s.card} style={{ marginBottom: 16 }}>
        <h2 style={{ marginTop: 0, fontSize: 17 }}>How to read this</h2>
        <p style={{ margin: '4px 0' }}>
          Pages that already rank for real searches but sit below the clicks (positions 3–40), from the last {BACKLINK_DAYS}{' '}
          days of Search Console ({fmtDate(from)} – {fmtDate(to)}), brand searches left out. They are ranked by the extra
          clicks each would have had at position 3: a link to a page stuck on page two of a search people make is worth more
          than one to a page nobody sees.
        </p>
        <p style={{ margin: '4px 0' }}>
          <strong>Anchor mix.</strong> Across the campaign, most links should say the brand or the bare address, about one in
          four the descriptive anchor, and no more than one in ten the exact search phrase. A profile full of exact-match
          anchors is what Google’s link-spam systems look for, and it can sink the page instead of lifting it. Vary the wording
          around the link too.
        </p>
        <p className={styles.dim} style={{ margin: '4px 0' }}>
          Only links a person chose to give help: no paid links, link swaps or directory blasts. Refreshed every six hours.
        </p>
      </section>

      {targets.length === 0 && <p className={styles.muted}>No page is in range yet.</p>}

      {targets.map((t, i) => (
        <section key={t.page} className={`${s.card} ${styles.opp}`}>
          <h2 style={{ margin: 0, fontSize: 17 }}>
            {i + 1}. <a href={t.page}>{t.path}</a>
          </h2>
          <p className={styles.dim} style={{ margin: '4px 0' }}>
            pos {t.position.toFixed(1)} · {t.impressions} impr · {t.clicks} {t.clicks === 1 ? 'click' : 'clicks'} · ≈{Math.round(t.gain)} more clicks at
            position 3 over the {BACKLINK_DAYS} days
          </p>
          <table style={{ borderCollapse: 'collapse', margin: '8px 0', width: '100%' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '4px 8px 4px 0' }}>Anchor text</th>
                <th style={{ textAlign: 'left', padding: '4px 8px' }}>Kind</th>
                <th style={{ textAlign: 'left', padding: '4px 0 4px 8px' }}>Share of links</th>
              </tr>
            </thead>
            <tbody>
              {t.anchors.map((a) => (
                <tr key={a.kind}>
                  <td style={{ padding: '4px 8px 4px 0' }}>
                    <code>{a.text}</code>
                  </td>
                  <td style={{ padding: '4px 8px' }}>{KIND[a.kind]}</td>
                  <td style={{ padding: '4px 0 4px 8px' }}>{a.share}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ margin: '4px 0' }}>
            <strong>Searches it shows for:</strong>{' '}
            {t.topQueries.map((q) => `“${q.query}” (${q.impressions}, pos ${q.position.toFixed(0)})`).join(' · ')}
          </p>
          <p className={styles.why} style={{ margin: '4px 0' }}>
            <strong>Who might link:</strong> {t.whoLinks}
          </p>
          <form action={markBacklinkDoneAction} className={styles.decide}>
            <input type="hidden" name="path" value={t.path} />
            <input name="note" placeholder="Note, e.g. which sites linked (optional)" aria-label="Note (optional)" className={styles.decideNote} />
            <button type="submit" className={s.btnApprove}>
              Mark done
            </button>
          </form>
        </section>
      ))}

      {done.length > 0 && (
        <section className={s.card} style={{ marginTop: 24 }}>
          <h2 style={{ marginTop: 0, fontSize: 17 }}>Done ({done.length})</h2>
          <p className={styles.dim} style={{ margin: '4px 0 8px' }}>
            Off the list above, so the next page moves up. Where Search Console still has the page, its position now is shown, to
            see whether the links moved it.
          </p>
          {done.map((d) => {
            const live = now.get(d.path);
            return (
              <form key={d.path} action={undoBacklinkDoneAction} className={styles.decide} style={{ alignItems: 'baseline' }}>
                <input type="hidden" name="path" value={d.path} />
                <span>
                  <a href={d.path}>{d.path}</a>{' '}
                  <span className={styles.dim}>
                    · done{' '}
                    {new Date(d.done_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' })}
                    {live ? ` · now pos ${live.position.toFixed(1)}, ${live.impressions} impr` : ''}
                  </span>
                  {d.note && <span> · {d.note}</span>}
                </span>
                <button type="submit" className={s.btnSuspend}>
                  Undo
                </button>
              </form>
            );
          })}
        </section>
      )}
    </>
  );
}
