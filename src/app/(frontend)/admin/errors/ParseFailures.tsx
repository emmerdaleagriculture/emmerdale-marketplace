import Link from 'next/link';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { timeAgo } from '@/lib/time';
import s from '../admin.module.css';
import { AdminTable } from '../ui';
import { Section } from '../Section';

/** Job descriptions we failed to read, newest first. */
export async function ParseFailures() {
  const failedParses = await createServiceRoleClient()
      .from('job_submission_parses')
      .select('submission_id, error, created_at')
      .not('error', 'is', null)
      .order('created_at', { ascending: false })
      .limit(50);
  const rows = failedParses.data ?? [];
  return (
    <Section
      id="parsing"
      title="Job descriptions we could not read"
      figure={failedParses.error ? 'could not be read' : rows.length ? `${rows.length === 50 ? '50+' : rows.length}, last ${timeAgo(rows[0].created_at)}` : 'none'}
      warn={Boolean(failedParses.error)}
    >
      {failedParses.error && <p className={s.blocked}>Could not read these: {failedParses.error.message}</p>}
      {rows.length === 0 ? (
        <div className={s.empty}>No failed parses recently.</div>
      ) : (
        <AdminTable stack="fields" head={['Submission', 'Error', 'When']}>
          {rows.map((r, i) => (
            <tr key={i}>
              <td><Link href={`/admin/submissions/${r.submission_id}`}>view</Link></td>
              <td>{r.error}</td>
              <td>{timeAgo(r.created_at)}</td>
            </tr>
          ))}
        </AdminTable>
      )}
    </Section>
  );
}
