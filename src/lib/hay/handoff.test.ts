import { describe, expect, it } from 'vitest';
import { baleHints, hayShopHref } from './handoff';

describe('baleHints', () => {
  it('reads count, size and forage from the words', () => {
    expect(baleHints('I need 30 small bales of hay delivered')).toEqual({ bale_count: '30', forage: 'hay', bale_size: 'small' });
    expect(baleHints('6 round bales of straw please')).toEqual({ bale_count: '6', forage: 'straw', bale_size: 'round' });
    expect(baleHints('looking for 2 hesston bales of haylage')).toEqual({ bale_count: '2', forage: 'haylage', bale_size: 'large_square' });
    expect(baleHints('10 round bales of wrapped haylage please').forage).toBe('wrapped_haylage');
    expect(baleHints('haylage, or wrapped haylage if not').forage).toBe('haylage');
    expect(baleHints('10 bales')).toEqual({ bale_count: '10' });
  });
  it('finds nothing in words with no bales in them', () => {
    expect(baleHints('my 5 acre paddock needs topping')).toEqual({});
    expect(baleHints('')).toEqual({});
  });
});

describe('hayShopHref', () => {
  it('carries everything a parse found', () => {
    expect(hayShopHref({ postcode: 'so23 8aa', attrs: { forage: 'straw,hay', bale_size: 'round', bale_count: '6' } })).toBe(
      '/hay-bales/buy?pc=SO23+8AA&forage=straw&size=round&bales=6',
    );
  });
  it('drops what the search cannot use', () => {
    expect(hayShopHref({ postcode: '', attrs: { forage: 'oats', bale_size: 'not_sure', bale_count: '2.5' } })).toBe('/hay-bales/buy');
    expect(hayShopHref({ postcode: 'SO24' })).toBe('/hay-bales/buy?pc=SO24');
  });
});
