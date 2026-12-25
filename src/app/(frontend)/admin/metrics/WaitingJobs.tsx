import Link from 'next/link';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { timeAgo } from '@/lib/time';
import s from '../admin.module.css';
import { AdminTable } from '../ui';
import { Section } from '../Section';

/** Jobs waiting on a person: no service recognised, or about to run out of time. */
export async function loadWaitingJobs() {
  const admin = createServiceRoleClient();
  const [unmatched, expiring] = await Promise.all([
    admin
      .from('job_submissions')
      .select('id, created_at, service_verbatim, contact_name, county:counties(name)')
      .eq('status', 'confirmed')
      .is('service_id', null)
      .order('created_at', { ascending: true })
      .limit(50),
    admin
      .from('job_submissions')
      .select('id, status, expires_at, contact_name, service:services(name)')
      .in('status', ['distributed', 'quotes_receiving'])
      .lt('expires_at', new Date(Date.now() + 24 * 3600 * 1000).toISOString())
      .order('expires_at', { ascending: true })
      .limit(50),
  ]);
  return {
    unmatched: unmatched.data ?? [],
    expiring: expiring.data ?? [],
    error: unmatched.error?.message ?? expiring.error?.message ?? null,
  };
}

export function WaitingJobs({ unmatched, expiring, error }: Awaited<ReturnType<typeof loadWaitingJobs>>) {
  return (
    <Section
      id="waiting"
      title="Jobs waiting on us"
      figure={error ? 'could not be read' : `${unmatched.length} need a service · ${expiring.length} expiring within 24 hours`}
      warn={Boolean(error) || unmatched.length + expiring.length > 0}
    >
      {error && <p className={s.blocked}>Could not read these: {error}</p>}
      <div className={s.sectionLabel}>Unmatched: needs a service classification</div>
      {unmatched.length === 0 ? (
        <div className={s.empty}>Nothing waiting.</div>
      ) : (
        <AdminTable stack="fields" head={['In their words', 'Customer', 'County', 'Age']}>
          {unmatched.map((r) => (
            <tr key={r.id}>
              <td><Link href={`/admin/submissions/${r.id}`}>{r.service_verbatim ?? '(none)'}</Link></td>
              <td>{r.contact_name ?? '—'}</td>
              <td>{(r.county as { name: string } | null)?.name ?? '—'}</td>
              <td>{timeAgo(r.created_at)}</td>
            </tr>
          ))}
        </AdminTable>
      )}

      <div className={s.sectionLabel}>Expiring within 24 hours</div>
      {expiring.length === 0 ? (
        <div className={s.empty}>Nothing near expiry.</div>
      ) : (
        <AdminTable stack="fields" head={['Job', 'Status', 'Customer', 'Expires']}>
          {expiring.map((r) => (
            <tr key={r.id}>
              <td><Link href={`/admin/submissions/${r.id}`}>{(r.service as { name: string } | null)?.name ?? '—'}</Link></td>
              <td>{r.status}</td>
              <td>{r.contact_name ?? '—'}</td>
              <td>{r.expires_at}</td>
            </tr>
          ))}
        </AdminTable>
      )}

    </Section>
  );
}
