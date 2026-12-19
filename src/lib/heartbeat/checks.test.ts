import { describe, expect, it } from 'vitest';
import { cronEveryMinutes, missedPinnedDate, pinnedDate, quietHoursCutoff } from './checks';

describe('missedPinnedDate', () => {
  it('flags a date passed in the last week, not one to come', () => {
    expect(missedPinnedDate('0 9 23 12 *', new Date('2026-11-23T18:00:00Z'))).toBe(false);
    expect(missedPinnedDate('0 9 23 12 *', new Date('2026-12-23T09:05:00Z'))).toBe(false);
    expect(missedPinnedDate('0 9 23 12 *', new Date('2026-12-23T10:00:00Z'))).toBe(true);
    expect(missedPinnedDate('0 9 23 12 *', new Date('2027-01-02T10:00:00Z'))).toBe(false);
    expect(missedPinnedDate('0 9 28 12 *', new Date('2027-01-02T10:00:00Z'))).toBe(true);
    expect(missedPinnedDate('*/5 * * * *', new Date('2027-01-02T10:00:00Z'))).toBe(false);
  });
});

describe('pinnedDate', () => {
  it('recognises a one-off date and nothing that repeats', () => {
    expect(pinnedDate('0 9 23 12 *')).toBe('23 Dec 09:00 UTC');
    expect(pinnedDate('35 3 1 * *')).toBeNull();
    expect(pinnedDate('30 6 * * 1')).toBeNull();
    expect(pinnedDate('*/5 * * * *')).toBeNull();
  });
});

describe('cronEveryMinutes', () => {
  it('reads the common shapes', () => {
    expect(cronEveryMinutes('* * * * *')).toBe(1);
    expect(cronEveryMinutes('*/5 * * * *')).toBe(5);
    expect(cronEveryMinutes('12,42 * * * *')).toBe(30);
    expect(cronEveryMinutes('7,22,37,52 * * * *')).toBe(15);
    expect(cronEveryMinutes('23 * * * *')).toBe(60);
    expect(cronEveryMinutes('25 6-20 * * *')).toBe(1440);
    expect(cronEveryMinutes('50 8 * * *')).toBe(1440);
    expect(cronEveryMinutes('30 6 * * 1')).toBe(10080);
    expect(cronEveryMinutes('35 3 1 * *')).toBe(44640);
  });
});

describe('quietHoursCutoff', () => {
  // December: London = UTC.
  const at = (iso: string) => new Date(iso);
  const minsBefore = (now: string, cutoff: Date) => Math.round((Date.parse(now) - cutoff.getTime()) / 60_000);

  it('is plain stuckAfter in the day', () => {
    expect(minsBefore('2026-12-14T12:00:00Z', quietHoursCutoff(at('2026-12-14T12:00:00Z'), 15))).toBe(15);
    expect(minsBefore('2026-12-14T20:59:00Z', quietHoursCutoff(at('2026-12-14T20:59:00Z'), 15))).toBe(15);
  });

  it('holds back to 20:45 overnight', () => {
    // 22:00 → cutoff 20:45, 75 min before.
    expect(minsBefore('2026-12-14T22:00:00Z', quietHoursCutoff(at('2026-12-14T22:00:00Z'), 15))).toBe(75);
    // 03:00 → cutoff 20:45 the evening before.
    expect(quietHoursCutoff(at('2026-12-15T03:00:00Z'), 15).toISOString()).toBe('2026-12-14T20:45:00.000Z');
    // 08:10 → still the morning grace: cutoff 20:45 the evening before.
    expect(quietHoursCutoff(at('2026-12-15T08:10:00Z'), 15).toISOString()).toBe('2026-12-14T20:45:00.000Z');
  });

  it('goes back to normal stuckAfter after the morning grace', () => {
    expect(minsBefore('2026-12-15T08:15:00Z', quietHoursCutoff(at('2026-12-15T08:15:00Z'), 15))).toBe(15);
  });

  it('follows British Summer Time', () => {
    // 21:30 BST = 20:30 UTC: quiet, cutoff 20:45 BST = 19:45 UTC.
    expect(quietHoursCutoff(at('2026-07-01T20:30:00Z'), 15).toISOString()).toBe('2026-07-01T19:45:00.000Z');
  });
});
