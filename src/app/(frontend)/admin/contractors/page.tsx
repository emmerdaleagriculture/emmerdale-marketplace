import type { Metadata } from 'next';
import Link from 'next/link';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { fetchAll } from '@/lib/supabase/fetchAll';
import { setContractorStatus } from './actions';
import { DeleteContractorButton } from './DeleteContractorButton';
import s from '../admin.module.css';
import p from '../submissions/submissions.module.css';
import { AdminTable, StatusPill } from '../ui';
import { cleanSignupSource } from '@/lib/signupSource';

export const metadata: Metadata = { title: 'Contractors · Admin' };

/** Both tables on this page are the same table, split by status. */
const COLUMNS = ['Business', 'Contact', 'Email', 'Base', 'Counties', 'Invited', 'Status', 'Actions'];

/**
 * Ticking most of the map is how four contractors came to receive 114
 * invitations between them and open ten. The 40-mile radius now stops the
 * invitations; this is the flag for the conversation about why they ticked
 * Northern Ireland from Leicester.
 */
const MANY_COUNTIES = 30;
/** Invited this often and never opened one: a quiet account, not a lead. */
const QUIET_AFTER = 5;
/** Longest search we take from the URL. */
const SEARCH_MAX = 120;

/**
 * Does this contractor match the search? Every word has to appear somewhere
 * in business, contact, email, postcode or id; phone numbers match on digits
 * alone, so "07700 900123" finds "+447700900123".
 */
function matches(c: ContractorRow, q: string): boolean {
  const hay = [c.business_name, c.contact_name, c.email, c.base_postcode, c.id]
    .map((v) => (v ?? '').toLowerCase())
    .join(' ');
  const squashed = hay.replace(/\s+/g, '');
  const phone = (c.phone ?? '').replace(/\D/g, '').replace(/^44/, '0');
  const digits = q.replace(/\D/g, '').replace(/^44/, '0');
  if (digits.length >= 5 && digits.length >= q.replace(/[\s+()-]/g, '').length && phone.includes(digits)) {
    return true;
  }
  // A postcode typed with or without its space ("SO51 6AB" / "so516ab").
  if (squashed.includes(q.replace(/\s+/g, ''))) return true;
  return q.split(' ').every((w) => hay.includes(w));
}

function ActionButtons({ c }: { c: ContractorRow }) {
  return (
    <div className={s.actions}>
      {c.status !== 'approved' && (
        <form action={setContractorStatus}>
          <input type="hidden" name="id" value={c.id} />
          <input type="hidden" name="status" value="approved" />
          <button type="submit" className={s.btnApprove}>
            Approve
          </button>
        </form>
      )}
      <DeleteContractorButton id={c.id} business={c.business_name} pending={c.status === 'pending'} />
    </div>
  );
}

function Row({ c }: { c: ContractorRow }) {
  return (
    <tr>
      <td>
        <Link href={`/admin/contractors/${c.id}`} prefetch={false}>
          {c.business_name}
        </Link>
        {c.premium && <b style={{ fontSize: 12, marginLeft: 6, color: '#8a6d00' }}>{c.open ? '◆ Premium' : '★ Pro'}</b>}
        {sourceLabel(c.signup_source) && (
          <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>{sourceLabel(c.signup_source)}</div>
        )}
      </td>
      <td>{c.contact_name}</td>
      <td>{c.email}</td>
      <td>{c.base_postcode}</td>
      <td>
        {c.counties}
        {c.servicesOnly ? (
          <>
            {' '}
            <span className={`${s.pill} ${s.pillApproved}`} title="Invited only to jobs for the services they ticked">
              services only
            </span>
          </>
        ) : (
          c.counties >= MANY_COUNTIES && (
            <>
              {' '}
              <span className={`${s.pill} ${s.pillSuspended}`} title="Covers most of the map, worth a word">
                blanket
              </span>
            </>
          )
        )}
      </td>
      <td>
        {c.invited === 0 ? (
          '—'
        ) : (
          <>
            {c.opened}/{c.invited} opened
            {c.opened === 0 && c.invited >= QUIET_AFTER && (
              <>
                {' '}
                <span className={`${s.pill} ${s.pillSuspended}`} title="Never opened an invitation">
                  quiet
                </span>
              </>
            )}
          </>
        )}
      </td>
      <td>
        <StatusPill status={c.status} />
      </td>
      <td>
        <ActionButtons c={c} />
      </td>
    </tr>
  );
}

/**
 * Where they came from, captured at sign-up (contractors.signup_source):
 * "via /paddock-care · fb / paddock-contractors". Empty before 27 Sep 2026.
 */
function sourceLabel(raw: unknown): string {
  // A contractor can edit their own row, so the shape is not guaranteed: one
  // odd value must not take this page down for everyone.
  const src = cleanSignupSource(raw);
  if (!src) return '';
  const ad = [src.utm_source, src.utm_campaign].filter(Boolean).join(' / ');
  let ref = '';
  try {
    ref = src.referrer ? new URL(src.referrer).hostname.replace(/^www\./, '') : '';
  } catch {
    /* unparseable referrer: leave it out */
  }
  return [src.landing && `via /${src.landing.replace(/^\//, '')}`, ad || ref].filter(Boolean).join(' · ');
}

type ContractorRow = {
  signup_source: unknown;
  id: string;
  business_name: string;
  contact_name: string;
  email: string;
  phone: string | null;
  base_postcode: string;
  status: string;
  created_at: string;
  counties: number;
  invited: number;
  opened: number;
  premium: boolean;
  open: boolean;
  servicesOnly: boolean;
};

export default async function AdminContractorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  // ?q=…: a search across name, contact, email, phone, postcode and id.
  const q = typeof sp.q === 'string' ? Array.from(sp.q.trim().replace(/\s+/g, ' ')).slice(0, SEARCH_MAX).join('') : '';
  const needle = q.toLowerCase();

  const admin = createServiceRoleClient();
  // The county coverage read went with the map it fed. Both reads page: the
  // network is past 500 and PostgREST stops at 1000 rows without saying so,
  // which would make a search miss people silently.
  const [data, outreach, { data: premiumSummary }] = await Promise.all([
    fetchAll((from, to) =>
      admin
        .from('contractors')
        .select('id, business_name, contact_name, email, phone, base_postcode, status, created_at, signup_source')
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to),
    ),
    // One row per contractor, counted in SQL: reading job_invitations here
    // would hit PostgREST's 1000-row cap and count wrong without saying so.
    fetchAll((from, to) =>
      admin
        .from('admin_contractor_outreach')
        .select('contractor_id, counties, invited, opened, services_only')
        .order('contractor_id')
        .range(from, to),
    ),
    admin.rpc('admin_premium_summary').then(
      (r) => r,
      () => ({ data: null }),
    ),
  ]);
  const members = (premiumSummary as { members?: { id: string; tier?: string }[] } | null)?.members ?? [];
  const premiumIds = new Set(members.map((m) => m.id));
  const openIds = new Set(members.filter((m) => m.tier === 'open').map((m) => m.id));

  const byId = new Map((outreach ?? []).map((o) => [o.contractor_id, o]));
  const contractors = (data ?? []).map((c) => {
    const o = byId.get(c.id);
    return {
      ...c,
      counties: o?.counties ?? 0,
      invited: o?.invited ?? 0,
      opened: o?.opened ?? 0,
      premium: premiumIds.has(c.id),
      open: openIds.has(c.id),
      servicesOnly: o?.services_only ?? false,
    };
  }) as ContractorRow[];
  const shown = needle ? contractors.filter((c) => matches(c, needle)) : contractors;
  const pending = shown.filter((c) => c.status === 'pending');
  const rest = shown.filter((c) => c.status !== 'pending');

  return (
    <div>
      <h1 className={s.h1}>Contractors</h1>
      <p className={s.sub}>
        {contractors.length} registered · {contractors.filter((c) => c.status === 'pending').length} awaiting approval
      </p>
      {/* Was a choropleth of ticked counties. All three maps live on one page
          now, where they can be compared instead of hunted for. */}
      <p className={s.sub}>
        <Link href="/admin/coverage?view=contractors">Contractors by county on the map →</Link>
      </p>

      {/* A GET form: the search lives in the URL, so a result can be shared
          or reloaded, and it works with JavaScript off. */}
      <form method="get" action="/admin/contractors" role="search" className={p.search}>
        <input
          type="search"
          name="q"
          defaultValue={q}
          maxLength={SEARCH_MAX}
          placeholder="Search by business, name, email, phone, postcode or id"
          aria-label="Search contractors"
          className={p.searchInput}
          autoComplete="off"
          enterKeyHint="search"
        />
        <button type="submit" className={p.searchButton}>
          Search
        </button>
      </form>

      {q && (
        <nav className={p.chips} aria-label="Search results">
          <span className={`${p.chip} ${p.chipOn}`} aria-current="page">
            Matching “{q}” <b>{shown.length}</b>
          </span>
          <Link href="/admin/contractors" className={p.chip}>
            Show all
          </Link>
        </nav>
      )}

      {q && shown.length === 0 ? (
        <div className={s.empty}>
          Nothing matches “{q}”. Phone numbers match on digits alone; anything else on part of the word.
        </div>
      ) : (
        <>
          <div className={s.sectionLabel}>Awaiting approval</div>
          {pending.length === 0 ? (
            <div className={s.empty}>No contractors waiting for approval.</div>
          ) : (
            <AdminTable head={COLUMNS}>
              {pending.map((c) => (
                <Row key={c.id} c={c} />
              ))}
            </AdminTable>
          )}

          <div className={s.sectionLabel}>All contractors</div>
          {rest.length === 0 ? (
            <div className={s.empty}>No approved contractors yet.</div>
          ) : (
            <AdminTable head={COLUMNS}>
              {rest.map((c) => (
                <Row key={c.id} c={c} />
              ))}
            </AdminTable>
          )}
        </>
      )}
    </div>
  );
}
