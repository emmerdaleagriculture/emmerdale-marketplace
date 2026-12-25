import { createServiceRoleClient } from '@/lib/supabase/server';
import { formatDateTime, timeAgo } from '@/lib/time';
import { operationById } from '@/lib/info/costData';
import { tractorById, tractorLabel } from '@/lib/info/tractors';
import { setFuelReportHiddenAction } from './fuel-actions';
import s from '../admin.module.css';
import { AdminTable } from '../ui';
import { Section } from '../Section';

/**
 * What owners say their tractor burns on a job (Info › Cost of production).
 * The form refuses typos and anything above the tractor's own test flat out;
 * Hide takes a figure out of the page's counts without deleting it. Tractors
 * we don't list come first: each is a model to find a test for and add to
 * src/lib/info/tractors.ts.
 */
type Row = {
  id: string;
  user_id: string;
  tractor_id: string | null;
  tractor_name: string | null;
  operation_id: string;
  litres_per_hour: number;
  hidden_at: string | null;
  updated_at: string;
};

export async function FuelReports() {
  const admin = createServiceRoleClient();
  const { data, error } = await admin
    .from('tractor_fuel_reports')
    .select('id, user_id, tractor_id, tractor_name, operation_id, litres_per_hour, hidden_at, updated_at')
    .order('updated_at', { ascending: false })
    .limit(500);
  const rows = (data ?? []) as Row[];

  const ids = [...new Set(rows.map((r) => r.user_id))];
  const { data: people } = ids.length
    ? await admin.from('contractors').select('id, business_name, contact_name').in('id', ids)
    : { data: [] as { id: string; business_name: string | null; contact_name: string | null }[] };
  const who = new Map((people ?? []).map((p) => [p.id, p.business_name || p.contact_name || '']));

  // Distinct owners per typed name, hidden figures left out.
  const owners = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!r.tractor_name || r.hidden_at) continue;
    const k = r.tractor_name.toLowerCase();
    owners.set(k, (owners.get(k) ?? new Set()).add(r.user_id));
  }
  const unlisted = new Map([...owners].map(([k, v]) => [k, v.size] as const));

  return (
    <Section
      id="fuel"
      title="Fuel figures from owners"
      figure={error ? 'could not be read' : `${rows.length}${unlisted.size ? ` · ${unlisted.size} tractor${unlisted.size === 1 ? '' : 's'} to add` : ''}`}
      warn={Boolean(error)}
    >
      <p className={s.sub}>
        Litres an hour owners give on Info › Cost of production. {rows.length} {rows.length === 1 ? 'figure' : 'figures'}
        {unlisted.size > 0 ? `, ${unlisted.size} tractor${unlisted.size === 1 ? '' : 's'} we don’t list` : ''}.
      </p>
      {error && <div className={s.blocked}>Couldn’t load reports: {error.message}</div>}
      {!error && rows.length === 0 && <div className={s.empty}>Nothing yet.</div>}

      {unlisted.size > 0 && (
        <>
          <div className={s.sectionLabel}>Not on the list (find a test and add it)</div>
          <AdminTable head={['Tractor as typed', 'Owners']}>
            {[...unlisted].map(([name, n]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{n}</td>
              </tr>
            ))}
          </AdminTable>
        </>
      )}

      {rows.length > 0 && (
        <>
          <div className={s.sectionLabel}>Every figure</div>
          <AdminTable stack="fields" head={['When', 'Who', 'Tractor', 'Job', 'L/h', '']}>
            {rows.map((r) => {
              const t = tractorById(r.tractor_id);
              return (
                <tr key={r.id} style={r.hidden_at ? { opacity: 0.5 } : undefined}>
                  <td title={formatDateTime(r.updated_at)}>{timeAgo(r.updated_at)}</td>
                  <td>{who.get(r.user_id) || 'Customer or other account'}</td>
                  <td>{t ? tractorLabel(t) : `${r.tractor_name} (not listed)`}</td>
                  <td>{operationById(r.operation_id)?.label ?? r.operation_id}</td>
                  <td>{Number(r.litres_per_hour).toFixed(1)}</td>
                  <td>
                    <form action={setFuelReportHiddenAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="hidden" value={r.hidden_at ? 'no' : 'yes'} />
                      <button type="submit" className={r.hidden_at ? s.btnApprove : s.btnSuspend}>
                        {r.hidden_at ? 'Show' : 'Hide'}
                      </button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </AdminTable>
        </>
      )}
    </Section>
  );
}
