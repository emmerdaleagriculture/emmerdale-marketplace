'use client';

import { useId, useState } from 'react';
import { TrackedLink } from '@/components/home/Track';
import type { CountyJobs } from '@/lib/openJobs';
import f from '@/components/forms/forms.module.css';
import css from './find.module.css';

/** Enough to show there is work; the board further down has the rest. */
const JOBS_SHOWN = 5;

/**
 * "What's on in your county": the contractor pages' opening move. Pick a
 * county, see the jobs out for pricing there now, join. The same thin rows
 * as the public board (service and rough size, nothing about the customer).
 */
export function CountyJobsFinder({
  counties,
  openJobs,
  signupHref,
  location,
}: {
  /** Every UK county, passed in: the list lives with 120KB of map outlines. */
  counties: string[];
  openJobs: CountyJobs[];
  signupHref: string;
  /** Where the join tap came from, for the operator_apply event. */
  location: string;
}) {
  const id = useId();
  const [county, setCounty] = useState('');
  const total = openJobs.reduce((n, c) => n + c.jobs.length, 0);
  const jobs = openJobs.find((c) => c.county === county)?.jobs ?? [];

  return (
    <div className={css.card}>
      <label className={css.label} htmlFor={id}>
        See the jobs open in your county
      </label>
      <select id={id} className={css.input} value={county} onChange={(e) => setCounty(e.target.value)}>
        <option value="">Pick your county</option>
        {counties.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <div className={css.answer} aria-live="polite">
        {!county ? (
          total > 0 && (
            <p>
              <strong>{total}</strong> {total === 1 ? 'job' : 'jobs'} out for pricing across {openJobs.length}{' '}
              {openJobs.length === 1 ? 'county' : 'counties'}.
            </p>
          )
        ) : jobs.length > 0 ? (
          <>
            <p>
              <strong>{jobs.length}</strong> {jobs.length === 1 ? 'job' : 'jobs'} out for pricing in {county}.
            </p>
            <ul className={css.jobs}>
              {jobs.slice(0, JOBS_SHOWN).map((j, i) => (
                <li key={i}>
                  <span>{j.service}</span>
                  {j.size && <span className={css.size}>{j.size}</span>}
                </li>
              ))}
            </ul>
            {jobs.length > JOBS_SHOWN && <p>And {jobs.length - JOBS_SHOWN} more.</p>}
          </>
        ) : (
          // No jobs anywhere means the list failed to load as likely as not
          // (getOpenJobsByCounty returns [] on an error), so claim nothing.
          <p>
            {total > 0 && <>Nothing out for pricing in {county} right now. </>}
            Join and new jobs near you are sent to you.
          </p>
        )}
      </div>
      <TrackedLink href={signupHref} event="operator_apply" params={{ location }} className={f.btnPrimary}>
        Join free →
      </TrackedLink>
    </div>
  );
}
