'use client';

import Link from 'next/link';
import { useActionState, useEffect, useRef } from 'react';
import { emptyFormState, type FormState } from '@/lib/form';
import type { AdminMessage } from '@/lib/adminMessages';
import f from '@/components/forms/forms.module.css';
import s from '@/components/messages/messages.module.css';

type SendAction = (prev: FormState, data: FormData) => Promise<FormState>;

/**
 * One admin-messages conversation (lib/adminMessages.ts). The same block for
 * the person (/messages/admin, side "user") and for us (/admin/messages/[id],
 * side "admin"): whoever is looking has their messages on the right.
 */
export function AdminThread({
  side,
  otherName,
  messages,
  action,
  markRead,
  hidden = {},
  intro,
  emailOption = false,
}: {
  side: 'user' | 'admin';
  otherName: string;
  messages: AdminMessage[];
  action: SendAction;
  /** Run from the browser once on screen, never in the render (mail scanners fetch links). */
  markRead?: () => Promise<void>;
  hidden?: Record<string, string>;
  intro?: string;
  /** Admin side: offer "email it too". */
  emailOption?: boolean;
}) {
  const unread = messages.filter((m) => m.sender !== side && !m.read).length;
  useEffect(() => {
    if (unread > 0 && markRead) markRead().catch(() => undefined);
  }, [unread, markRead]);

  const [state, act, pending] = useActionState(action, emptyFormState);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state]);

  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  return (
    <section className={s.thread} aria-label={`Messages with ${otherName}`}>
      <div className={s.head}>
        <span className={s.name}>{otherName}</span>
        {unread > 0 && <span className={s.badge}>{unread} new</span>}
      </div>
      {intro && <p className={s.intro}>{intro}</p>}

      {messages.length > 0 ? (
        <div className={s.list}>
          {messages.map((m) => (
            <div key={m.id} className={`${s.msg} ${m.sender === side ? s.mine : s.theirs}`}>
              {m.body}
              {m.link && (
                <>
                  {'\n'}
                  <Link href={m.link} prefetch={false} style={{ fontWeight: 600 }}>
                    {side === 'admin' ? m.link : 'Open the job'}
                  </Link>
                </>
              )}
              <span className={s.meta} title={m.when}>
                {m.sender === side ? 'You' : otherName} · {m.ago}
                {side === 'admin' && m.sender === 'admin' && (m.read ? ' · read' : ' · not read yet')}
              </span>
            </div>
          ))}
          <div ref={end} />
        </div>
      ) : (
        <p className={s.empty}>No messages yet.</p>
      )}

      <form ref={form} action={act}>
        {Object.entries(hidden).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        {state.error && <p className={f.error}>{state.error}</p>}
        {state.ok && state.message && <p className={s.intro}>{state.message}</p>}
        <label className={f.field}>
          <span className={f.label}>Message {otherName}</span>
          <textarea className={f.textarea} name="body" rows={3} maxLength={4000} required />
        </label>
        <div className={s.actions}>
          <button className={f.btnPrimary} type="submit" disabled={pending}>
            {pending ? 'Sending…' : 'Send'}
          </button>
          {emailOption && (
            <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" name="email" value="1" defaultChecked />
              Email it to them too
            </label>
          )}
        </div>
      </form>
    </section>
  );
}
