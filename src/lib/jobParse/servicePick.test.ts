import { describe, expect, it } from 'vitest';
import { HOME_SERVICES } from '@/lib/home/services';
import { CANONICAL_SERVICES } from './services';
import { choicesFromPick, serviceFromPick, servicesMentioned } from './servicePick';

describe('serviceFromPick', () => {
  it('classifies a fencing pick', () => {
    expect(serviceFromPick('fencing')).toBe('Fencing');
  });

  it('reads the merged weed card as Weed control', () => {
    expect(serviceFromPick('weed-control')).toBe('Weed control');
  });

  it('classifies a topping pick, so its questions are asked', () => {
    expect(serviceFromPick('topping')).toBe('Paddock topping');
  });

  it('classifies every card that is a single job, flow or not', () => {
    expect(serviceFromPick('harrowing')).toBe('Harrowing');
    expect(serviceFromPick('hedge-cutting')).toBe('Hedge cutting');
    expect(serviceFromPick('muck-sweeping')).toBe('Manure sweeping');
    expect(serviceFromPick('hay-straw')).toBe('Hay, straw & haylage');
  });

  it('every card either classifies or offers its jobs as a choice', () => {
    for (const card of HOME_SERVICES) {
      const resolved = serviceFromPick(card.slug) ?? choicesFromPick(card.slug)[0] ?? null;
      expect(resolved, card.slug).not.toBeNull();
      expect(CANONICAL_SERVICES as readonly string[], card.slug).toContain(resolved);
    }
  });

  it('offers a merged card back as its two jobs rather than choosing one', () => {
    expect(serviceFromPick('land-clearance')).toBeNull();
    expect(choicesFromPick('land-clearance')).toEqual(['Land clearance', 'Ditch clearance']);
    expect(choicesFromPick('harrowing')).toEqual([]);
  });

  it('ignores nothing and nonsense', () => {
    expect(serviceFromPick(null)).toBeNull();
    expect(serviceFromPick('')).toBeNull();
    expect(serviceFromPick('Fencing')).toBeNull(); // slugs, not names
  });
});

describe('servicesMentioned', () => {
  it('offers fencing when the description says so', () => {
    expect(servicesMentioned('Need 40m of post and rail fencing')).toEqual(['Fencing']);
    expect(servicesMentioned('new fence along the lane')).toEqual(['Fencing']);
  });

  it('offers weed control and spraying from the words that mean them', () => {
    expect(servicesMentioned('ragwort in the paddock')).toEqual(['Weed control']);
    expect(servicesMentioned('need the field sprayed for docks')).toEqual([
      'Spraying',
      'Weed control',
    ]);
    expect(servicesMentioned('topping, some thistles')).toEqual(['Paddock topping', 'Weed control']);
  });

  it('offers hay, straw & haylage from the words customers type', () => {
    expect(servicesMentioned('Hay small or round bales delivered if possible')).toEqual([
      'Hay, straw & haylage',
    ]);
    expect(servicesMentioned('Straw needed for protecting plants over winter')).toEqual([
      'Hay, straw & haylage',
    ]);
    expect(servicesMentioned('haylage for 2 mares')).toEqual(['Hay, straw & haylage']);
    expect(servicesMentioned('need a hayfield harrowed')).toEqual([]);
    expect(servicesMentioned('strawberry field topped')).toEqual(['Paddock topping']);
  });

  it('offers paddock sweeping for what falls from the trees', () => {
    expect(
      servicesMentioned('clear a paddock of accumulated sycamore leaves and sycamore helicopters'),
    ).toEqual(['Paddock sweeping', 'Manure sweeping']);
    expect(servicesMentioned('acorns everywhere under the oaks')).toEqual(['Paddock sweeping', 'Manure sweeping']);
    expect(servicesMentioned('need the fallen leaves cleared')).toEqual(['Paddock sweeping', 'Manure sweeping']);
    expect(servicesMentioned('leaf clearance, 2 acres')).toEqual(['Paddock sweeping', 'Manure sweeping']);
    expect(servicesMentioned('he leaves the gate open, needs topping')).toEqual(['Paddock topping']);
  });

  it('offers both sweeping services together, whichever was named', () => {
    expect(servicesMentioned('poo picking for 3 acres')).toEqual(['Manure sweeping', 'Paddock sweeping']);
    expect(servicesMentioned('droppings and sycamore seeds')).toEqual(['Manure sweeping', 'Paddock sweeping']);
    expect(servicesMentioned('topping, then sweep the acorns')).toEqual([
      'Paddock topping',
      'Paddock sweeping',
      'Manure sweeping',
    ]);
    expect(servicesMentioned('spread the muck heap')).toEqual([]);
    expect(servicesMentioned('manure spreading')).toEqual([]);
  });

  it('offers topping first when a topping job mentions weeds', () => {
    expect(
      servicesMentioned('Orchard topping Spring, summer to control Bracken, creeping thistle, nettle'),
    ).toEqual(['Paddock topping', 'Weed control']);
    expect(servicesMentioned('Weed control & spraying, topping and harrowing')).toEqual([
      'Weed control',
      'Spraying',
      'Paddock topping',
    ]);
  });

  it('does not read fencing into other words', () => {
    expect(servicesMentioned('paddock topping, 5 acres')).not.toContain('Fencing');
    expect(servicesMentioned('defence of the realm')).toEqual([]);
  });

  it('offers the drone services from the words customers would use', () => {
    expect(servicesMentioned('Shade paint on 3 polytunnels please')).toEqual(['Polytunnel cleaning & shading']);
    expect(servicesMentioned('clean the glasshouse roof')).toEqual(['Glasshouse cleaning & shading']);
    expect(servicesMentioned('2 acre solar farm needs washing')).toEqual(['Solar panel cleaning']);
    expect(servicesMentioned('lift fencing materials up the hill, heavy-lift drone')).toEqual([
      'Fencing',
      'Drone heavy lift',
    ]);
    expect(servicesMentioned('spray 4 acres of vines')).toEqual(['Spraying', 'Vineyard spraying']);
    expect(servicesMentioned('sphagnum planting on a blanket bog')).toEqual(['Peatland restoration']);
  });

  it('does not offer them for nearby words', () => {
    expect(servicesMentioned('solar powered fence energiser')).not.toContain('Solar panel cleaning');
    expect(servicesMentioned('peat free compost spreading')).toEqual([]);
  });

  it('offers shed building for a building to be put up', () => {
    expect(servicesMentioned('Need a new timber field shelter built')).toEqual(['Shed & shelter building']);
    expect(servicesMentioned('build a 30x20 steel shed for machinery')).toEqual(['Shed & shelter building']);
    expect(servicesMentioned('quote to erect a pole barn')).toEqual(['Shed & shelter building']);
    expect(servicesMentioned('putting up a stable block')).toEqual(['Shed & shelter building']);
  });

  it('does not offer it for an existing building', () => {
    expect(servicesMentioned('raise and level the ground in our field shelter')).toEqual([]);
    expect(servicesMentioned('move a field shelter about 20 metres')).toEqual([]);
    expect(servicesMentioned('wedding at a barn near Romsey')).not.toContain('Shed & shelter building');
  });

  it('offers weed wiping for a weed wiper, leading with it', () => {
    expect(servicesMentioned('Weed wiping on 10 acres of rushes')[0]).toBe('Weed wiping');
    expect(servicesMentioned('need someone with a weed wiper for thistles')).toContain('Weed wiping');
    expect(servicesMentioned('rush wiping on the lower field')).toEqual(['Weed wiping']);
    expect(servicesMentioned('wipe the rushes and docks in two paddocks')).toContain('Weed wiping');
  });

  it('does not offer it for any other wiping', () => {
    expect(servicesMentioned('spray the docks and thistles')).not.toContain('Weed wiping');
    expect(servicesMentioned('wipe down the trailer after')).toEqual([]);
  });
});
