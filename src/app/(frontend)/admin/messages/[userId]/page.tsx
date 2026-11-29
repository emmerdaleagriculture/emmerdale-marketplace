import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAdminThread, namesFor } from '@/lib/adminMessages';
import { AdminThread } from '@/components/adminMessages/AdminThread';
import { markRepliesReadAction, sendAdminMessageAction } from '../actions';
import s from '../../admin.module.css';

export const metadata: Metadata = { title: 'Admin messages · Admin' };
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One person's admin messages, with the box to write to them. */
export default async function AdminMessageThreadPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  if (!UUID.test(userId)) notFound();

  const [messages, names] = await Promise.all([getAdminThread(userId), namesFor([userId])]);
  const who = names.get(userId);
  if (!who && messages.length === 0) notFound();
  const name = who?.name ?? 'This account';

  return (
    <div>
      <p style={{ marginBottom: 8 }}>
        <Link href="/admin/messages">← Admin messages</Link>
        {who?.role === 'contractor' && (
          <>
            {' · '}
            <Link href={`/admin/contractors/${userId}`}>Contractor page</Link>
          </>
        )}
      </p>
      <h1 className={s.h1}>{name}</h1>
      <p className={s.sub}>
        They see this under Messages, pinned at the top as Emmerdale Agriculture. Ticking email sends it to their
        inbox as well, with a link back here.
      </p>
      <AdminThread
        side="admin"
        otherName={name}
        messages={messages}
        action={sendAdminMessageAction}
        markRead={markRepliesReadAction.bind(null, userId)}
        hidden={{ user_id: userId }}
        emailOption
      />
    </div>
  );
}
