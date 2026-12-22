import { describe, expect, it } from 'vitest';
import vercel from '../../../vercel.json';
import { firstDue, HTTP_CRONS, neverSeen } from './registry';

describe('HTTP_CRONS', () => {
  it('matches vercel.json', () => {
    const key = (c: { path: string; schedule: string }) => `${c.path} ${c.schedule}`;
    expect(HTTP_CRONS.map(key).sort()).toEqual(vercel.crons.map(key).sort());
  });
  it('can work out a first run for every job', () => {
    for (const job of HTTP_CRONS) expect(firstDue(job), job.name).not.toBeNull();
  });
});

describe('firstDue', () => {
  const due = (schedule: string, since = '2026-12-22') => firstDue({ schedule, since })?.toISOString();
  it('is the first match after the day the job went live', () => {
    expect(due('0 5 * * 1')).toBe('2026-12-28T05:00:00.000Z');
    expect(due('0 7 1 * *')).toBe('2027-01-01T07:00:00.000Z');
    expect(due('20 4 * * *')).toBe('2026-12-23T04:20:00.000Z');
    expect(due('*/15 * * * *')).toBe('2026-12-23T00:00:00.000Z');
    expect(due('7,22 6-20 * * *')).toBe('2026-12-23T06:07:00.000Z');
  });
  it('is null for a schedule that never comes round', () => {
    expect(due('0 0 31 2 *')).toBeUndefined();
  });
});

describe('neverSeen', () => {
  const job = { schedule: '0 5 * * 1', since: '2026-12-22' };
  it('waits for the first run, then says it is missing', () => {
    expect(neverSeen(job, Date.parse('2026-12-22T14:30:00Z'))).toEqual({ ok: true, detail: expect.stringContaining('first run due') });
    expect(neverSeen(job, Date.parse('2026-12-28T05:30:00Z')).ok).toBe(true);
    expect(neverSeen(job, Date.parse('2026-12-28T06:00:00Z')).ok).toBe(false);
  });
});
