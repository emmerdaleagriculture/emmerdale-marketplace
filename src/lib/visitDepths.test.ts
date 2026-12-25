import { expect, it } from 'vitest';
import { deepestPerVisit } from './visitDepths';

it('counts a tab that reported three times as one visit, at its deepest', () => {
  const row = (session_key: string, depth_pct: number | null) => ({ session_key, depth_pct, viewport_w: 390 });
  expect(deepestPerVisit([row('a', 20), row('a', 80), row('a', 50), row('b', 10), row('c', null)]))
    .toEqual([row('a', 80), row('b', 10)]);
});
