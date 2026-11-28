import type { Metadata } from 'next';
import Link from 'next/link';
import { getAdminInbox } from '@/lib/adminMessages';
import { AdminTable } from '../ui';
import { FindForm } from './FindForm';
import s from '../admin.module.css';

export const metadata: Metadata = { title: 'Admin messages · Admin' };
export const dynamic = 'force-dynamic';

/**
 * Admin messages (lib/adminMessages.ts): our conversation with each
 * contractor or customer, newest first, unanswered replies on top. A row
 * opens the thread, where we write back. To start one, find them by email
 * here, or use Message on their contractor page.
 */
export default async function AdminMessagesPage() {
  const rows = await getAdminInbox();
  rows.sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0));
  const waiting = rows.filter((r) => r.unread > 0).length;

  return (
    <div>
      <h1 className={s.h1}>Admin messages</h1>
      <p className={s.sub}>
        What we&rsquo;ve said to contractors and customers on the site, and their replies.
        {waiting > 0 ? ` ${waiting} waiting for a reply.` : ''}
      </p>
      <FindForm />
      {rows.length === 0 ? (
        <div className={s.empty}>No conversations yet.</div>
      ) : (
        <AdminTable head={['Who', 'Last', 'When', '']}>
          {rows.map((r) => (
            <tr key={r.userId}>
              <td>
                <Link href={`/admin/messages/${r.userId}`}>
                  <strong>{r.name}</strong>
                </Link>
                <br />
                <small>{r.role === 'other' ? 'Account' : r.role === 'contractor' ? 'Contractor' : 'Customer'}</small>
              </td>
              <td style={{ maxWidth: 480 }}>
                {r.last.fromUser ? '' : 'Us: '}
                {r.last.body}
              </td>
              <td>{r.last.ago}</td>
              <td>{r.unread > 0 && <strong>{r.unread} new</strong>}</td>
            </tr>
          ))}
        </AdminTable>
      )}
    </div>
  );
}
