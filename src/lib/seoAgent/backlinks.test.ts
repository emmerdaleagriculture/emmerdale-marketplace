import { describe, expect, it } from 'vitest';
import { anchorsFor, backlinkTargets, corePhrases, ctrAt, fits, NO_LINKS, nextAnchor, placeOf, titleAnchor } from './backlinks';

const row = (page: string, query: string, impressions: number, position: number, clicks = 0) => ({
  page: `https://www.emmerdaleagriculture.com${page}`,
  query,
  impressions,
  clicks,
  position,
});

describe('corePhrases', () => {
  it('finds the theme running through long-tail searches', () => {
    const qs = [
      { query: 'agricultural hedge cutting ballater aberdeenshire', impressions: 28 },
      { query: 'agricultural hedge cutting banchory aberdeenshire', impressions: 19 },
      { query: 'agricultural hedge cutting dundee aberdeenshire', impressions: 28 },
      { query: 'farming contractors ballater aberdeenshire', impressions: 16 },
    ];
    expect(corePhrases(qs)[0]).toBe('agricultural hedge cutting');
  });
  it('trims edge words', () => {
    const qs = [
      { query: 'paddock topping near me', impressions: 20 },
      { query: 'cost of paddock topping', impressions: 10 },
    ];
    expect(corePhrases(qs)[0]).toBe('paddock topping');
  });
});

describe('placeOf', () => {
  it('names the county of a local page only', () => {
    expect(placeOf('/paddock-maintenance/perth-and-kinross')).toBe('Perth and Kinross');
    expect(placeOf('/tractor-hire/cambridgeshire')).toBe('Cambridgeshire');
    expect(placeOf('/services/paddock-topping')).toBeNull();
    expect(placeOf('/notes/hedge-cutting-cost')).toBeNull();
  });
});

describe('anchorsFor', () => {
  it('leads with brand and keeps exact match rare', () => {
    const a = anchorsFor('/paddock-maintenance/kent', ['paddock maintenance'], 'www.emmerdaleagriculture.com');
    expect(a.map((x) => x.kind)).toEqual(['brand', 'url', 'partial', 'exact']);
    expect(a.find((x) => x.kind === 'partial')?.text).toBe('paddock maintenance in Kent');
  });
});

describe('titles as anchors', () => {
  it('cuts a title at its colon or question mark', () => {
    expect(titleAnchor('How much does agricultural hedge cutting cost? Real prices from 7 UK jobs')).toBe(
      'How much does agricultural hedge cutting cost',
    );
    expect(titleAnchor('Harrowing grass: which harrow')).toBe('Harrowing grass');
  });
  it('uses an article title and a service heading for the descriptive anchor', () => {
    const note = anchorsFor('/notes/hedge-cutting-cost', ['hedge cutting prices'], 'h', 'How much does hedge cutting cost? Real prices');
    expect(note.find((a) => a.kind === 'partial')?.text).toBe('How much does hedge cutting cost');
    const svc = anchorsFor('/services/paddock-harrowing', ['paddock harrowing'], 'h', 'Paddock harrowing');
    expect(svc.find((a) => a.kind === 'partial')?.text).toBe('paddock harrowing contractors');
  });
});

describe('backlinkTargets', () => {
  it('ranks by clicks to gain and skips brand, top-ranked and thin pages', () => {
    const rows = [
      row('/paddock-maintenance/aberdeen-city', 'agricultural hedge cutting ballater aberdeenshire', 300, 8),
      row('/paddock-maintenance/aberdeen-city', 'agricultural hedge cutting dundee aberdeenshire', 300, 9),
      row('/services/subsoiling', 'subsoiling contractors', 170, 15),
      row('/tractor-hire', 'tractor hire', 500, 2),
      row('/notes/x', 'emmerdale agriculture', 500, 10),
      row('/services/rolling', 'paddock rolling', 5, 12),
    ];
    const t = backlinkTargets(rows, { siteHost: 'www.emmerdaleagriculture.com' });
    expect(t.map((x) => x.path)).toEqual(['/paddock-maintenance/aberdeen-city', '/services/subsoiling']);
    expect(t[0].gain).toBeGreaterThan(t[1].gain);
  });
  it('values page two less than page one', () => {
    expect(ctrAt(8)).toBeGreaterThan(ctrAt(15));
    expect(ctrAt(15)).toBeGreaterThan(ctrAt(35));
  });
});

describe('nextAnchor', () => {
  const all = ['brand', 'url', 'partial', 'exact'] as const;
  it('walks brand first, the 4th descriptive, the 10th exact', () => {
    const counts = { ...NO_LINKS };
    const seq: string[] = [];
    for (let i = 0; i < 10; i++) {
      const k = nextAnchor(counts, [...all]);
      seq.push(k);
      counts[k]++;
    }
    expect(seq[3]).toBe('partial');
    expect(seq.indexOf('exact')).toBe(9);
    expect(seq.slice(0, 3).every((k) => k === 'brand' || k === 'url')).toBe(true);
    expect(counts.partial / 10).toBeLessThanOrEqual(0.25);
  });
  it('never offers exact while it would break 1 in 10', () => {
    expect(fits('exact', { brand: 5, url: 2, partial: 1, exact: 0 })).toBe(false);
    expect(fits('exact', { brand: 6, url: 2, partial: 1, exact: 0 })).toBe(true);
    expect(fits('exact', { brand: 10, url: 5, partial: 3, exact: 1 })).toBe(true);
    expect(fits('exact', { brand: 10, url: 5, partial: 3, exact: 2 })).toBe(false);
  });
  it('without an exact anchor: descriptive when it fits, else brand or URL', () => {
    const kinds = ['brand', 'url', 'partial'] as const;
    expect(nextAnchor({ brand: 6, url: 2, partial: 1, exact: 0 }, [...kinds])).toBe('partial');
    expect(nextAnchor({ brand: 6, url: 2, partial: 2, exact: 0 }, [...kinds])).toBe('url');
    expect(nextAnchor({ brand: 6, url: 4, partial: 3, exact: 0 }, [...kinds])).toBe('brand');
  });
});
