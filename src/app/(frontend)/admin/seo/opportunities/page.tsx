import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createServiceRoleClient } from '@/lib/supabase/server';
import type { MetaRewriteDraft, NewArticleDraft, OnPageTweakDraft, PageShare } from '@/lib/seoAgent/types';
import type { Database } from '@/lib/database.types';
import { StatusPill, ago } from '../../ui';
import { Section } from '../../Section';
import s from '../../admin.module.css';
import styles from '../seo.module.css';
import { canWriteArticle } from '@/lib/seoAgent/writeArticle';
import { decideOpportunityAction, publishArticleAction, writeArticleAction } from './actions';
import { PendingButton } from './PendingButton';
import { BacklinksSection } from './BacklinksSection';

export const metadata: Metadata = {
  title: 'Cheatcode · Admin',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';
// "Write the article" is a server action on this page: one Opus draft can take two minutes.
export const maxDuration = 300;

type Row = Database['public']['Tables']['seo_opportunities']['Row'];

/** The most of each list we read. The count beside it is the full one. */
const LIMIT = 100;

/** Decided already. Folded: you come here for what is left to do. */
const DECIDED = [
  { id: 'completed', title: 'Done', status: 'completed' },
  { id: 'rejected', title: 'Rejected', status: 'rejected' },
  { id: 'superseded', title: 'Held back or merged', status: 'superseded' },
] as const;

const TYPE_LABEL: Record<string, string> = {
  meta_rewrite: 'Title / description',
  on_page_tweak: 'On-page addition',
  new_article: 'New article',
};

function pathOf(url: string | null): string {
  if (!url) return '—';
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

type NoteState = { id: string; slug: string; published: boolean; published_at: string | null };

function Draft({ type, draft, note, writable }: { type: string; draft: unknown; note: NoteState | null; writable: boolean }) {
  if (!draft && writable) return <p className={styles.dim}>Not written yet.</p>;
  if (!draft) return <p className={styles.dim}>No draft (budget or time limit, deferred, or the model returned nothing usable).</p>;
  if (type === 'meta_rewrite') {
    const d = draft as MetaRewriteDraft;
    return (
      <ol>
        {d.alternatives.map((a, i) => (
          <li key={i} style={{ marginBottom: 8 }}>
            <strong>{a.title}</strong> <span className={styles.dim}>({a.title.length})</span>
            <br />
            {a.meta} <span className={styles.dim}>({a.meta.length})</span>
            <br />
            <em className={styles.dim}>{a.rationale}</em>
          </li>
        ))}
      </ol>
    );
  }
  if (type === 'on_page_tweak') {
    const d = draft as OnPageTweakDraft;
    return (
      <div>
        <h4 style={{ margin: '8px 0 4px' }}>{d.newH2}</h4>
        <p style={{ whiteSpace: 'pre-wrap', marginTop: 0 }}>{d.newH2Body}</p>
        {d.faqAdditions.length > 0 && (
          <>
            <strong>FAQs</strong>
            <ul>
              {d.faqAdditions.map((f, i) => (
                <li key={i}>
                  <strong>{f.question}</strong> {f.answer}
                </li>
              ))}
            </ul>
          </>
        )}
        {d.internalLinksToAdd.length > 0 && (
          <>
            <strong>Links to add</strong>
            <ul>
              {d.internalLinksToAdd.map((l, i) => (
                <li key={i}>
                  “{l.anchor}” → <a href={l.path}>{l.path}</a> <span className={styles.dim}>({l.reason})</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className={styles.dim}>{d.rationale}</p>
      </div>
    );
  }
  const d = draft as NewArticleDraft;
  return (
    <p>
      <strong>{d.title}</strong> · /notes/{d.slug}
      <br />
      <span className={styles.dim}>{d.metaDescription}</span>
      <br />
      {!note ? (
        <span className={styles.dim}>The draft note wasn’t created; the text is in the row’s draft_content.</span>
      ) : note.published ? (
        <>
          <strong>Published{note.published_at ? ` ${new Date(note.published_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' })}` : ''}.</strong>{' '}
          <a href={`/notes/${note.slug}`}>View it</a> · <Link href={`/admin/notes/${note.id}`}>Edit</Link>
        </>
      ) : (
        <>
          <strong>Written, not published.</strong> <Link href={`/admin/notes/${note.id}`}>Read and edit the draft</Link>
        </>
      )}
    </p>
  );
}

export default async function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // These were tabs until 2026-12-25; an old link opens the section instead.
  const { tab } = await searchParams;
  if (typeof tab === 'string') {
    const known = tab === 'links' || DECIDED.some((d) => d.id === tab);
    redirect(`/admin/seo/opportunities${known ? `#${tab}` : ''}`);
  }

  const db = createServiceRoleClient();
  const read = (statuses: string[]) =>
    db
      .from('seo_opportunities')
      .select('*', { count: 'exact' })
      .in('status', statuses)
      .order('created_at', { ascending: false })
      .limit(LIMIT);
  const [open, ...decided] = await Promise.all([
    read(['pending', 'approved']),
    ...DECIDED.map((d) => read([d.status])),
  ]);
  const noteIds = [open, ...decided].flatMap((q) => (q.data ?? []).flatMap((r) => (r.related_note_id ? [r.related_note_id] : [])));
  const { data: noteRows } = noteIds.length
    ? await db.from('notes').select('id, slug, published, published_at').in('id', noteIds)
    : { data: [] as NoteState[] };
  const notes = new Map((noteRows ?? []).map((n) => [n.id, n]));
  const noteOf = (r: Row) => (r.related_note_id ? (notes.get(r.related_note_id) ?? null) : null);

  return (
    <div>
      <h1 className={s.h1}>Cheatcode</h1>
      <p className={s.sub}>
        Search ideas from the monthly run (1st of the month, 07:00 UTC). Deciding on one rests that search for 120 days; done
        ones are measured again in the email after 6 weeks.
      </p>

      <div className={s.sectionLabel}>To review{open.count ? ` (${open.count})` : ''}</div>
      {open.error && <p className={s.blocked}>Could not read these: {open.error.message}</p>}
      {!open.error && open.data.length === 0 && <div className={s.empty}>Nothing to review.</div>}
      {(open.data ?? []).map((r) => (
        <section key={r.id} className={`${s.card} ${styles.opp}`}>
          <h2 style={{ margin: 0, fontSize: 17 }}>
            “{r.query}” <StatusPill status={r.status} />
          </h2>
          <Opportunity r={r} note={noteOf(r)} />
        </section>
      ))}

      <div className={s.sectionLabel}>More</div>
      <Suspense fallback={<Section id="links-loading" title="Backlinks" figure="Loading…" />}>
        <BacklinksSection />
      </Suspense>
      {DECIDED.map((d, i) => {
        const { data, error, count } = decided[i];
        const rows = data ?? [];
        // A shelved article idea can still be written, and only from here.
        const toWrite = d.id === 'superseded' ? rows.filter(canWriteArticle).length : 0;
        return (
          <Section
            key={d.id}
            id={d.id}
            title={d.title}
            figure={error ? 'could not be read' : `${count ?? rows.length}${toWrite ? ` · ${toWrite} could still be written` : ''}`}
            warn={Boolean(error)}
          >
            {error && <p className={s.blocked}>Could not read these: {error.message}</p>}
            {!error && rows.length === 0 && <div className={s.empty}>None.</div>}
            {(count ?? 0) > LIMIT && <p className={s.metricHint}>The latest {LIMIT}.</p>}
            {rows.map((r) => (
              <Section
                key={r.id}
                id={`idea-${r.id}`}
                title={r.query}
                figure={`${TYPE_LABEL[r.type] ?? r.type} · ${ago(r.created_at)}${toWrite && canWriteArticle(r) ? ' · could be written' : ''}`}
              >
                <div className={styles.opp}>
                  <Opportunity r={r} note={noteOf(r)} />
                </div>
              </Section>
            ))}
          </Section>
        );
      })}
    </div>
  );
}

/** One idea: what it is based on, the draft, and the buttons its status allows. */
function Opportunity({ r, note }: { r: Row; note: NoteState | null }) {
  const competing = (r.competing_pages as PageShare[] | null) ?? [];
  const related = (r.related_queries as Array<{ query: string }> | null) ?? [];
  const open = r.status === 'pending' || r.status === 'approved';
  const writable = canWriteArticle(r);
  const publishable = r.type === 'new_article' && open && note !== null && !note.published;
  return (
    <>
      <p className={styles.dim} style={{ margin: '4px 0' }}>
        #{r.id} · {TYPE_LABEL[r.type] ?? r.type} · {r.intent ?? '—'} · {r.week_identified} · raised {ago(r.created_at)}
      </p>
      <p style={{ margin: '4px 0' }}>
        {r.target_url ? <a href={r.target_url}>{pathOf(r.target_url)}</a> : 'New page'} · pos{' '}
        {Number(r.position ?? 0).toFixed(1)} · {r.impressions} impr · {r.clicks} clicks · CTR{' '}
        {(Number(r.ctr ?? 0) * 100).toFixed(1)}%
      </p>
      {related.length > 0 && <p style={{ margin: '4px 0' }}>Also covers: {related.map((q) => q.query).join(', ')}</p>}
      {competing.length > 0 && (
        <p style={{ margin: '4px 0', color: '#a35b00' }}>
          ⚠ Split: Google also shows {competing.map((p) => `${pathOf(p.page)} (${p.impressions} impr)`).join(', ')}
        </p>
      )}
      <p className={styles.why}>{r.rationale}</p>
      <Draft type={r.type} draft={r.draft_content} note={note} writable={writable} />
      {(writable || publishable) && (
        <form className={styles.decide}>
          <input type="hidden" name="id" value={r.id} />
          {writable && (
            <>
              <PendingButton formAction={writeArticleAction} className={s.btnApprove} pendingLabel="Writing… a minute or two">
                Write the article
              </PendingButton>
              <span className={styles.dim}>Saved as an unpublished note for you to read before it goes live.</span>
            </>
          )}
          {publishable && (
            <PendingButton formAction={publishArticleAction} className={s.btnApprove} pendingLabel="Publishing…">
              Publish as written
            </PendingButton>
          )}
        </form>
      )}
      {r.review_notes && <p style={{ whiteSpace: 'pre-wrap' }}><strong>Notes:</strong> {r.review_notes}</p>}

      {r.status !== 'superseded' && (
        <form className={styles.decide}>
          <input type="hidden" name="id" value={r.id} />
          <input name="note" placeholder="Note (optional)" aria-label="Note (optional)" className={styles.decideNote} />
          {r.status === 'pending' && r.type !== 'new_article' && (
            <button type="submit" formAction={decideOpportunityAction.bind(null, 'approve')} className={s.btnApprove}>
              Approve
            </button>
          )}
          {(r.status === 'pending' || r.status === 'approved') && (
            <>
              <button type="submit" formAction={decideOpportunityAction.bind(null, 'complete')} className={s.btnApprove}>
                Mark done
              </button>
              <button type="submit" formAction={decideOpportunityAction.bind(null, 'reject')} className={s.btnSuspend}>
                Reject
              </button>
            </>
          )}
          {(r.status === 'completed' || r.status === 'rejected') && (
            <button type="submit" formAction={decideOpportunityAction.bind(null, 'reopen')} className={s.btnSuspend}>
              Reopen
            </button>
          )}
        </form>
      )}
    </>
  );
}
