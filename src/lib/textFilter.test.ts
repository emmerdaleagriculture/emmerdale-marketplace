import { describe, expect, it } from 'vitest';
import { matchesQuery } from './textFilter';

describe('matchesQuery', () => {
  it('matches everything until something is typed', () => {
    expect(matchesQuery('', 'Paddock topping')).toBe(true);
    expect(matchesQuery('  ', 'Paddock topping')).toBe(true);
  });
  it('finds a word from its beginning, in any case', () => {
    expect(matchesQuery('TOP', 'Paddock topping')).toBe(true);
    expect(matchesQuery('hed cut', 'Hedge cutting')).toBe(true);
  });
  it('sees past common endings', () => {
    expect(matchesQuery('fence', 'Fencing')).toBe(true);
    expect(matchesQuery('nettles', 'Common nettle')).toBe(true);
    expect(matchesQuery('hedges', 'Hedge cutting')).toBe(true);
  });
  it('does not find "dock" inside "paddock"', () => {
    expect(matchesQuery('dock', 'Paddock topping')).toBe(false);
    expect(matchesQuery('docks', 'Broad-leaved dock')).toBe(true);
  });
  it('needs every word', () => {
    expect(matchesQuery('hedge laying', 'Hedge cutting')).toBe(false);
  });
});
