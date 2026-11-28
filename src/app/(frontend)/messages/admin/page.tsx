import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { getUser } from '@/lib/auth';
import { ADMIN_THREAD_NAME, getAdminThread } from '@/lib/adminMessages';
import { isAppRequest } from '@/lib/appMode.server';
import { AppHero } from '@/components/app/AppKit';
import { AdminThread } from '@/components/adminMessages/AdminThread';
import { markAdminMessagesReadAction, replyToAdminAction } from './actions';
import a from '../../auth.module.css';

export const metadata: Metadata = { title: 'Admin messages', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/**
 * Admin messages: the signed-in person's conversation with us, pinned at the
 * top of /messages. Notices about their account and jobs (a withdrawn price)
 * and anything we write to them land here, and they can reply.
 */
export default async function AdminMessagesPage() {
  const user = await getUser();
  if (!user) redirect('/login?next=/messages/admin');

  const [messages, app] = await Promise.all([getAdminThread(user.id), isAppRequest()]);

  return (
    <div className={a.wrap}>
      <SiteHeader />
      <main className={a.main}>
        <div className={a.wide}>
          {app ? (
            <AppHero photo="messages" name="Admin messages" title={ADMIN_THREAD_NAME} />
          ) : (
            <>
              <p style={{ marginBottom: 8 }}>
                <Link href="/messages">← All messages</Link>
              </p>
              <h1 className={a.title}>Admin messages</h1>
            </>
          )}
          <AdminThread
            side="user"
            otherName={ADMIN_THREAD_NAME}
            messages={messages}
            action={replyToAdminAction}
            markRead={markAdminMessagesReadAction}
            intro="Messages from the Emmerdale Agriculture team about your account and your jobs. Reply here and a person reads it."
          />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
