import type { Metadata } from 'next';
import { Suspense } from 'react';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { formatDateTime, timeAgo } from '@/lib/time';
import { setFeedbackHandledAction } from './actions';
import s from '../admin.module.css';
import { AdminTable } from '../ui';
import { Section } from '../Section';
import { FuelReports } from './FuelReports';

export const metadata: Metadata = { title: 'Feedback · Admin' };
export const dynamic = 'force-dynamic';

/**
 * What people said went wrong, or what they thought of the site.
 *
 * Open first, then everything dealt with, because the list exists to be
 * emptied. Role and page come from the server at submission time, not from
 * the form, so "a contractor said this on the quote page" is a fact rather
 * than a claim — and the path is redacted, so a message sent from a
 * tokenised page shows the screen without handing over the key. A report
 * from a job page carries the job, so the row links to it.
 */
const ROLE_LABEL: Record<string, string> = {
  contractor: 'Contractor',
  customer: 'Customer',
  both: 'Contractor & customer',
  account: 'Signed in',
  visitor: 'Not signed in',
  // "Not sure what needs doing? Ask us!" under the home page's Get started.
  question: 'Question (home page)',
};

type Row = {
  id: string;
  created_at: string;
  message: string;
  email: string | null;
  role: string;
  path: string | null;
  handled_at: string | null;
  submission_id: string | null;
  invitation_id: string | null;
  contact_name: string | null;
};

export default async function AdminFeedbackPage() {
  const admin = createServiceRoleClient();
  const { data, error } = await admin
    .from('feedback')
    .select('id, created_at, message, email, role, path, handled_at, submission_id, invitation_id, contact_name')
    .order('created_at', { ascending: false })
    .limit(200);

  const rows = (data ?? []) as Row[];
  const open = rows.filter((r) => !r.handled_at);
  const done = rows.filter((r) => r.handled_at);

  return (
    <div>
      <h1 className={s.h1}>Feedback</h1>
      <p className={s.sub}>
        From the tab on every page, the line under every thread and the home page&rsquo;s &ldquo;Ask us&rdquo; form. {open.length} to look at
        {done.length > 0 ? `, ${done.length} dealt with` : ''}.
      </p>

      {error && <div className={s.blocked}>Couldn’t load reports: {error.message}</div>}

      {!error && open.length === 0 && <div className={s.empty}>Nothing to look at.</div>}

      {open.length > 0 && (
        <>
          <div className={s.sectionLabel}>To look at</div>
          <Reports list={open} handled={false} />
        </>
      )}

      <div className={s.sectionLabel}>More</div>
      {done.length > 0 && (
        <Section id="done" title="Dealt with" figure={done.length}>
          <Reports list={done} handled />
        </Section>
      )}
      <Suspense fallback={<Section id="fuel-loading" title="Fuel figures from owners" figure="Loading…" />}><FuelReports /></Suspense>
    </div>
  );
}

function Reports({ list, handled }: { list: Row[]; handled: boolean }) {
  return (
    <AdminTable stack="fields" head={['When', 'Who', 'Page', 'What they said', '']}>
      {list.map((r) => (
        <tr key={r.id}>
          <td title={formatDateTime(r.created_at)}>{timeAgo(r.created_at)}</td>
          <td>
            {r.contact_name ? <strong>{r.contact_name}</strong> : (ROLE_LABEL[r.role] ?? r.role)}
            {r.contact_name && (
              <>
                <br />
                {ROLE_LABEL[r.role] ?? r.role}
              </>
            )}
            {r.email && (
              <>
                <br />
                <a href={`mailto:${r.email}`}>{r.email}</a>
              </>
            )}
          </td>
          <td>
            {r.path ?? '—'}
            {r.submission_id && (
              <>
                <br />
                <a href={`/admin/submissions/${r.submission_id}${r.invitation_id ? '#messages' : ''}`}>
                  Open the job
                </a>
              </>
            )}
          </td>
          <td style={{ whiteSpace: 'pre-wrap', maxWidth: 480 }}>{r.message}</td>
          <td>
            <form action={setFeedbackHandledAction}>
              <input type="hidden" name="id" value={r.id} />
              <input type="hidden" name="handled" value={handled ? 'no' : 'yes'} />
              <button type="submit" className={handled ? s.btnSuspend : s.btnApprove}>
                {handled ? 'Reopen' : 'Done'}
              </button>
            </form>
          </td>
        </tr>
      ))}
    </AdminTable>
  );
}
