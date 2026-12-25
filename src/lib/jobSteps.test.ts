import { describe, expect, it } from 'vitest';
import { finishByRoute, passedStep1, routeOf, startedByHand, visitsFromSteps } from './jobSteps';

const visit = (...labels: string[]) => visitsFromSteps(labels.map((label) => ({ session_key: 'a', label }))).get('a')!;

describe('job steps', () => {
  it('keeps one entry per visit, at the first time a step was reached', () => {
    const v = visitsFromSteps([
      { session_key: 'a', label: 'typed', seconds: 40 },
      { session_key: 'a', label: 'typed', seconds: 9 },
      { session_key: 'a', label: 'typed', seconds: null },
      { session_key: 'b', label: 'picked', seconds: 3 },
      { session_key: 'b', label: null },
    ]);
    expect(v.size).toBe(2);
    expect(v.get('a')!.get('typed')).toBe(9);
  });

  it('tells a form that submitted itself from one filled in by hand', () => {
    expect(routeOf(visit('auto_send', 'send', 'parsed'))).toBe('auto');
    expect(routeOf(visit('picked', 'send'))).toBe('hand');
    expect(routeOf(visit('send'))).toBe('hand');
    expect(routeOf(visit('parsed', 'sent'))).toBe('unknown');
    expect(startedByHand(visit('picked'))).toBe(true);
    expect(startedByHand(visit('auto_send', 'picked'))).toBe(false);
  });

  it('counts step 1 as done when only a later step was recorded', () => {
    expect(passedStep1(visit('typed', 'parsed'))).toBe(true);
    expect(passedStep1(visit('typed', 'picked'))).toBe(false);
  });

  it('works out who finished, by route', () => {
    const visits = [visit('auto_send', 'send', 'contact', 'sent'), visit('auto_send', 'send'), visit('picked', 'send', 'sent'), visit('typed')];
    expect(finishByRoute(visits)).toEqual([
      { route: 'auto', submitted: 2, contact: 1, sent: 1 },
      { route: 'hand', submitted: 1, contact: 0, sent: 1 },
    ]);
  });
});
