import { createServiceRoleClient } from '@/lib/supabase/server';
import { formatDateTime, timeAgo } from '@/lib/time';

/**
 * Admin messages (20261128110000): one conversation between each person and
 * us, pinned at the top of their Messages page (/messages/admin). We write
 * into it from Admin › Admin messages, the database writes notices into it
 * (a withdrawn price), and they reply. RLS on and no policies, so every read
 * and write is here, through the service role, after the caller has checked
 * who is asking.
 */

export const ADMIN_MESSAGE_MAX = 4000;

/** What the conversation is called on the user's side. */
export const ADMIN_THREAD_NAME = 'Emmerdale Agriculture';

export type AdminMessage = {
  id: string;
  sender: 'admin' | 'user';
  body: string;
  link: string | null;
  when: string;
  ago: string;
  read: boolean;
};

type Row = {
  id: string;
  sender: string;
  body: string;
  link: string | null;
  created_at: string;
  read_at: string | null;
};

function toMessage(r: Row): AdminMessage {
  return {
    id: r.id,
    sender: r.sender === 'user' ? 'user' : 'admin',
    body: r.body,
    link: r.link,
    when: formatDateTime(r.created_at),
    ago: timeAgo(r.created_at),
    read: r.read_at !== null,
  };
}

function clip(text: string, n: number) {
  const t = text.trim().replace(/\s+/g, ' ');
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

/** Oldest first, as a thread reads. */
export async function getAdminThread(userId: string): Promise<AdminMessage[]> {
  const { data, error } = await createServiceRoleClient()
    .from('admin_messages')
    .select('id, sender, body, link, created_at, read_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(500);
  if (error) {
    console.error('[adminMessages] thread failed:', error);
    return [];
  }
  return (data ?? []).map(toMessage);
}

/** The pinned row on /messages: the last line and how many of ours are unread. */
export async function getAdminThreadSummary(
  userId: string,
): Promise<{ last: { body: string; when: string; mine: boolean } | null; unread: number }> {
  const admin = createServiceRoleClient();
  const [last, unread] = await Promise.all([
    admin
      .from('admin_messages')
      .select('sender, body, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    unreadFromAdmin(userId),
  ]);
  const r = last.data;
  return {
    last: r ? { body: clip(r.body, 90), when: timeAgo(r.created_at), mine: r.sender === 'user' } : null,
    unread,
  };
}

/** Ours, not yet read by them: their Messages badge. */
export async function unreadFromAdmin(userId: string): Promise<number> {
  const { count } = await createServiceRoleClient()
    .from('admin_messages')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('sender', 'admin')
    .is('read_at', null);
  return count ?? 0;
}

/** Marks read the messages the other side sent: ours for a user, theirs for an admin. */
export async function markAdminThreadRead(userId: string, reader: 'user' | 'admin'): Promise<void> {
  const { error } = await createServiceRoleClient()
    .from('admin_messages')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('sender', reader === 'user' ? 'admin' : 'user')
    .is('read_at', null);
  if (error) console.error('[adminMessages] mark read failed:', error);
}

/** Where a user's email goes: their contractor or customer address, else the login one. */
async function emailFor(userId: string): Promise<string | null> {
  const admin = createServiceRoleClient();
  const [c, k] = await Promise.all([
    admin.from('contractors').select('email').eq('id', userId).maybeSingle(),
    admin.from('customers').select('email').eq('id', userId).maybeSingle(),
  ]);
  if (c.data?.email) return c.data.email;
  if (k.data?.email) return k.data.email;
  const { data } = await admin.auth.admin.getUserById(userId);
  return data.user?.email ?? null;
}

function site() {
  return process.env.NEXT_PUBLIC_SITE_URL || 'https://www.emmerdaleagriculture.com';
}

/**
 * An admin writes to someone. On the site always; by email too unless
 * `email` is false, so someone who never opens the site still hears.
 */
export async function sendAdminMessage({
  userId,
  body,
  authorId,
  email,
}: {
  userId: string;
  body: string;
  authorId: string;
  email: boolean;
}): Promise<{ ok: true; emailed: boolean } | { ok: false; error: string }> {
  const text = body.replace(/\r\n?/g, '\n').trim();
  if (!text) return { ok: false, error: 'Write something first.' };
  if (text.length > ADMIN_MESSAGE_MAX) return { ok: false, error: `Keep it under ${ADMIN_MESSAGE_MAX} characters.` };

  const admin = createServiceRoleClient();
  const { error } = await admin
    .from('admin_messages')
    .insert({ user_id: userId, sender: 'admin', body: text, author_id: authorId });
  if (error) {
    console.error('[adminMessages] send failed:', error);
    return { ok: false, error: 'Could not send it. Try again.' };
  }

  let emailed = false;
  if (email) {
    const to = await emailFor(userId);
    if (to) {
      const { error: qErr } = await admin.from('pending_emails').insert({
        kind: 'admin_direct',
        to_email: to,
        payload: {
          subject: `A message from ${ADMIN_THREAD_NAME}`,
          text: `${text}\n\nRead it and reply on the site:\n${site()}/messages/admin`,
          admin_message_user_id: userId,
        },
      });
      if (qErr) console.error('[adminMessages] email queue failed:', qErr);
      else emailed = true;
    }
  }
  return { ok: true, emailed };
}

/** Someone replies to us. The admins hear by email; the thread is on Admin › Admin messages. */
export async function replyToAdmin({
  userId,
  body,
  who,
}: {
  userId: string;
  body: string;
  /** Their name, for the admin email's subject. */
  who: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const text = body.replace(/\r\n?/g, '\n').trim();
  if (!text) return { ok: false, error: 'Write something first.' };
  if (text.length > ADMIN_MESSAGE_MAX) return { ok: false, error: `Keep it under ${ADMIN_MESSAGE_MAX} characters.` };

  const admin = createServiceRoleClient();
  const { error } = await admin.from('admin_messages').insert({ user_id: userId, sender: 'user', body: text });
  if (error) {
    console.error('[adminMessages] reply failed:', error);
    return { ok: false, error: 'Could not send it. Try again.' };
  }
  const { error: qErr } = await admin.from('pending_emails').insert({
    kind: 'admin_direct',
    to_email: '__admin__',
    payload: {
      subject: `Admin message from ${who}`,
      text: `${who} wrote:\n\n${text}\n\nReply: ${site()}/admin/messages/${userId}`,
    },
  });
  if (qErr) console.error('[adminMessages] admin email queue failed:', qErr);
  return { ok: true };
}

export type AdminInboxRow = {
  userId: string;
  name: string;
  role: 'contractor' | 'customer' | 'other';
  last: { body: string; ago: string; fromUser: boolean };
  /** Their replies not yet read by an admin. */
  unread: number;
};

/** Admin › Admin messages: every conversation, newest first. */
export async function getAdminInbox(): Promise<AdminInboxRow[]> {
  const admin = createServiceRoleClient();
  const { data, error } = await admin
    .from('admin_messages')
    .select('user_id, sender, body, created_at, read_at')
    .order('created_at', { ascending: false })
    .limit(1000);
  if (error) {
    console.error('[adminMessages] inbox failed:', error);
    return [];
  }
  const rows = new Map<string, AdminInboxRow>();
  for (const m of data ?? []) {
    let r = rows.get(m.user_id);
    if (!r) {
      r = {
        userId: m.user_id,
        name: m.user_id,
        role: 'other',
        last: { body: clip(m.body, 100), ago: timeAgo(m.created_at), fromUser: m.sender === 'user' },
        unread: 0,
      };
      rows.set(m.user_id, r);
    }
    if (m.sender === 'user' && m.read_at === null) r.unread += 1;
  }
  const ids = [...rows.keys()];
  if (ids.length > 0) {
    const names = await namesFor(ids);
    for (const r of rows.values()) {
      const n = names.get(r.userId);
      if (n) {
        r.name = n.name;
        r.role = n.role;
      }
    }
  }
  return [...rows.values()];
}

/** Business name for a contractor, the name for a customer. */
export async function namesFor(
  ids: string[],
): Promise<Map<string, { name: string; role: 'contractor' | 'customer' }>> {
  const admin = createServiceRoleClient();
  const [cs, ks] = await Promise.all([
    admin.from('contractors').select('id, business_name, email').in('id', ids),
    admin.from('customers').select('id, contact_name, email').in('id', ids),
  ]);
  const out = new Map<string, { name: string; role: 'contractor' | 'customer' }>();
  for (const k of ks.data ?? []) out.set(k.id, { name: k.contact_name || k.email || 'Customer', role: 'customer' });
  for (const c of cs.data ?? []) out.set(c.id, { name: c.business_name || c.email || 'Contractor', role: 'contractor' });
  return out;
}
