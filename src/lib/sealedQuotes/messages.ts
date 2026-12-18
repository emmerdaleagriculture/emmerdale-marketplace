import { createServiceRoleClient } from '@/lib/supabase/server';
import { fetchAll } from '@/lib/supabase/fetchAll';
import { formatDateTime } from '@/lib/time';
import type { MessageSender, ThreadState } from './messageText';
import { signMessagePhotos } from './messagePhotos';

/**
 * Reads for the customer↔contractor threads (20260925140000_job_messages).
 * Service role, like the rest of the token-addressed pages: job_messages has
 * RLS on and no policies, so nothing reaches it except through here, the
 * admin page and sq_post_message.
 */

export type ThreadMessage = {
  id: string;
  sender: MessageSender;
  body: string;
  when: string;
  /** ISO, for ordering alongside the thread's visits. */
  createdAt: string;
  read: boolean;
  /** Signed, short-lived URLs for the photos sent with it. */
  photos: string[];
  /**
   * Only ever set on the reader's own messages: waiting for a moderator, or
   * refused by one. The other side never receives either.
   */
  moderation: 'held' | 'rejected' | null;
};

type MessageRow = {
  id: string;
  sender: string;
  body: string;
  created_at: string;
  read_at: string | null;
  photo_paths: string[];
  moderation: string | null;
};

/**
 * Whether the reader may see this message. Everything delivered, plus their
 * own held or refused ones — never the other side's before a moderator has
 * let it through.
 */
function visibleTo(m: MessageRow, reader: MessageSender) {
  return m.moderation == null || m.moderation === 'approved' || m.sender === reader;
}

function toMessage(m: MessageRow, urls: Map<string, string>): ThreadMessage {
  return {
    id: m.id,
    sender: m.sender as MessageSender,
    body: m.body,
    when: formatDateTime(m.created_at),
    createdAt: m.created_at,
    read: m.read_at !== null,
    photos: m.photo_paths.map((p) => urls.get(p)).filter((u): u is string => !!u),
    moderation: m.moderation === 'held' || m.moderation === 'rejected' ? m.moderation : null,
  };
}

/** Sign every photo on these rows in one call. */
function signAll(rows: MessageRow[]) {
  return signMessagePhotos(rows.flatMap((m) => m.photo_paths));
}

export async function getThreadState(invitationId: string): Promise<ThreadState> {
  const { data } = await createServiceRoleClient().rpc('sq_thread_state', {
    p_invitation_id: invitationId,
  });
  return (data as ThreadState | null) ?? 'closed';
}

/**
 * The sender's own last few messages in a thread, oldest first, for checking
 * a new one against (messageRefusal's `recent`): a number or address sent in
 * pieces only shows up joined. Recent ones only, so a postcode district last
 * week and a digit today don't add up to anything.
 */
export async function getRecentOwnBodies(
  invitationId: string,
  sender: MessageSender,
  { max = 3, minutes = 60 } = {},
): Promise<string[]> {
  const since = new Date(Date.now() - minutes * 60_000).toISOString();
  const { data } = await createServiceRoleClient()
    .from('job_messages')
    .select('body')
    .eq('invitation_id', invitationId)
    .eq('sender', sender)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(max);
  return (data ?? []).map((m) => m.body).reverse();
}

export async function getThreadMessages(
  invitationId: string,
  reader: MessageSender,
): Promise<ThreadMessage[]> {
  const { data } = await createServiceRoleClient()
    .from('job_messages')
    .select('id, sender, body, created_at, read_at, photo_paths, moderation')
    .eq('invitation_id', invitationId)
    .order('created_at', { ascending: true })
    .limit(500);
  const rows = (data ?? []).filter((m) => visibleTo(m, reader));
  const urls = await signAll(rows);
  return rows.map((m) => toMessage(m, urls));
}

/**
 * Where a contractor's conversation stands on each of these invitations, for
 * the "jobs to price" lists: a job they have already written to the customer
 * about is not a new job, and should say so. Only the threads with at least
 * one message the contractor can see are in the map. The customer's messages
 * count once a moderator has let them through (visibleTo); the contractor's
 * own count as sent, held or not.
 */
export type ContractorThreadSummary = {
  /** Who wrote last, and when (ISO). */
  lastFrom: MessageSender;
  lastAt: string;
  /** Customer messages the contractor has not opened yet. */
  unread: number;
  /** The contractor has written at least once (not counting refused messages). */
  hasOwn: boolean;
};

type SummaryRow = Pick<MessageRow, 'sender' | 'created_at' | 'read_at' | 'moderation'> & {
  id: string;
  invitation_id: string;
};

/** Ids per query: 100 UUIDs keep the `in.(…)` URL near 4 KB. */
const SUMMARY_BATCH = 100;

export async function getContractorThreadSummaries(
  invitationIds: string[],
): Promise<Map<string, ContractorThreadSummary>> {
  const out = new Map<string, ContractorThreadSummary>();
  if (invitationIds.length === 0) return out;
  const admin = createServiceRoleClient();
  let rows: SummaryRow[];
  try {
    const batches: string[][] = [];
    for (let i = 0; i < invitationIds.length; i += SUMMARY_BATCH) batches.push(invitationIds.slice(i, i + SUMMARY_BATCH));
    const pages = await Promise.all(
      batches.map((ids) =>
        fetchAll<SummaryRow>(
          (from, to) =>
            admin
              .from('job_messages')
              .select('id, invitation_id, sender, created_at, read_at, moderation')
              .in('invitation_id', ids)
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
          { max: 5000 },
        ),
      ),
    );
    rows = pages.flat().sort((x, y) => x.created_at.localeCompare(y.created_at));
  } catch (err) {
    // A label on a list: never worth failing the page over.
    console.error('[sq] thread summaries failed:', err instanceof Error ? err.message : err);
    return out;
  }
  for (const m of rows) {
    // A refused message never reached the customer, so it says nothing about
    // the conversation; the customer's count once a moderator lets them through.
    if (m.moderation === 'rejected') continue;
    if (m.sender === 'client' && m.moderation === 'held') continue;
    const prev = out.get(m.invitation_id);
    const unread = (prev?.unread ?? 0) + (m.sender === 'client' && m.read_at === null ? 1 : 0);
    out.set(m.invitation_id, {
      lastFrom: m.sender as MessageSender,
      lastAt: m.created_at,
      unread,
      hasOwn: (prev?.hasOwn ?? false) || m.sender === 'contractor',
    });
  }
  return out;
}

/**
 * The reader has seen the thread. Called from the page in the browser, not
 * while rendering it: link scanners fetch emailed links without a person
 * behind them, and a GET that marked things read would clear the badge — and
 * lift the email hold — before anyone had looked.
 */
export async function markThreadRead(invitationId: string, reader: MessageSender) {
  const { error } = await createServiceRoleClient().rpc('sq_mark_thread_read', {
    p_invitation_id: invitationId,
    p_reader: reader,
  });
  if (error) console.error('[sq] mark thread read failed:', error.message);
}

export type ClientThread = {
  invitationId: string;
  /** "Contractor B" before award, the business name on the winner's thread after. */
  name: string;
  state: ThreadState;
  messages: ThreadMessage[];
  unread: number;
  /** The contractor's conversations are under moderation. */
  moderated: boolean;
  /** The contractor has been removed; the thread is closed both ways (20261005200000). */
  suspended: boolean;
};

/**
 * The threads a customer sees on their job page. Before award: every
 * contractor with a label (they have priced or written) whose thread is still
 * open, and any other thread that has messages in it. After award: the
 * winner's thread, plus the others only if something was said in them.
 * Two queries whatever the number of contractors.
 */
export async function getClientThreads(
  submissionId: string,
  /**
   * Keep closed, silent threads too (the page drops the ones without a
   * visit on them, once it knows which those are). Default: drop them here.
   */
  keepClosed = false,
): Promise<ClientThread[]> {
  const admin = createServiceRoleClient();
  const [threadsRes, messagesRes, { data: moderatedRows }] = await Promise.all([
    admin.rpc('sq_submission_threads', { p_submission_id: submissionId }),
    admin
      .from('job_messages')
      .select('id, invitation_id, sender, body, created_at, read_at, photo_paths, moderation')
      .eq('submission_id', submissionId)
      .order('created_at', { ascending: true })
      .limit(2000),
    admin
      .from('job_invitations')
      .select('id, contractor:contractors (messages_moderated_until, status)')
      .eq('submission_id', submissionId),
  ]);
  const rows = (threadsRes.data ?? []) as {
    invitation_id: string;
    display_label: string;
    business_name: string | null;
    state: ThreadState;
  }[];

  const messageRows = (messagesRes.data ?? []).filter((m) => visibleTo(m, 'client'));
  const now = new Date();
  const moderated = new Set(
    (moderatedRows ?? [])
      .filter((r) => {
        const until = (r.contractor as { messages_moderated_until: string | null } | null)?.messages_moderated_until;
        return until != null && new Date(until) > now;
      })
      .map((r) => r.id),
  );
  const suspended = new Set(
    (moderatedRows ?? [])
      .filter((r) => (r.contractor as { status: string } | null)?.status === 'suspended')
      .map((r) => r.id),
  );
  const urls = await signAll(messageRows);
  const byThread = new Map<string, ThreadMessage[]>();
  for (const m of messageRows) {
    const list = byThread.get(m.invitation_id) ?? [];
    list.push(toMessage(m, urls));
    byThread.set(m.invitation_id, list);
  }

  return rows
    .map((t) => {
      // A suspended contractor's words never leave the server.
      const messages = suspended.has(t.invitation_id) ? [] : (byThread.get(t.invitation_id) ?? []);
      return {
        invitationId: t.invitation_id,
        name: t.state === 'post_award' && t.business_name ? t.business_name : t.display_label,
        state: suspended.has(t.invitation_id) ? ('closed' as const) : t.state,
        messages,
        unread: messages.filter((m) => m.sender === 'contractor' && !m.read).length,
        moderated: moderated.has(t.invitation_id),
        suspended: suspended.has(t.invitation_id),
      };
    })
    .filter((t) => keepClosed || t.state !== 'closed' || t.messages.length > 0 || t.suspended)
    // The live conversation first: the winner after award, open ones before.
    .sort((a, b) => Number(b.state !== 'closed') - Number(a.state !== 'closed'));
}

/**
 * The date a contractor's conversations stop being moderated, or null when
 * they are not. Before award, messages both ways wait for an admin until then.
 */
export async function getModeratedUntil(contractorId: string): Promise<Date | null> {
  const { data } = await createServiceRoleClient()
    .from('contractors')
    .select('messages_moderated_until')
    .eq('id', contractorId)
    .maybeSingle();
  const until = data?.messages_moderated_until ? new Date(data.messages_moderated_until) : null;
  return until && until > new Date() ? until : null;
}
