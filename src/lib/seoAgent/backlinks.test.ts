import { describe, expect, it } from 'vitest';
import {
  anchorsFor,
  backlinkTargets,
  corePhrases,
  ctrAt,
  fits,
  leadRater,
  NO_LINKS,
  nextAnchor,
  normalisePath,
  pagePositions,
  pageType,
  placeOf,
  reachAt,
  titleAnchor,
} from './backlinks';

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
  it('puts a page close to the top ahead of a bigger one buried deep', () => {
    const rows = [
      // ≈96 clicks at position 3, but from 30: likely ≈8.
      row('/services/subsoiling', 'subsoiling contractors', 1000, 30),
      // ≈18 clicks at position 3, from 6: likely ≈16.
      row('/tractor-hire/kent', 'tractor hire kent', 300, 6),
    ];
    const t = backlinkTargets(rows, { siteHost: 'www.emmerdaleagriculture.com' });
    expect(t[1].gain).toBeGreaterThan(t[0].gain);
    expect(t.map((x) => x.path)).toEqual(['/tractor-hire/kent', '/services/subsoiling']);
    expect(t[0].likely).toBeGreaterThan(t[1].likely);
  });
  it('falls with distance from the top three', () => {
    expect(reachAt(3)).toBe(1);
    expect(reachAt(6)).toBeGreaterThan(0.85);
    expect(reachAt(11)).toBeCloseTo(0.5);
    expect(reachAt(20)).toBeLessThan(0.2);
    expect(reachAt(40)).toBeLessThan(0.05);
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

describe('lead rates', () => {
  const stats = [
    { path: '/paddock-maintenance/kent', sessions: 40, leads: 6 },
    { path: '/paddock-maintenance/suffolk/', sessions: 10, leads: 2 },
    { path: '/paddock-maintenance/essex', sessions: 100, leads: 4 },
    { path: '/notes/hedge-cutting-cost', sessions: 120, leads: 0 },
    { path: '/', sessions: 500, leads: 10 },
  ];
  const rate = leadRater(stats);
  it('types pages and tidies GA paths', () => {
    expect(pageType('/paddock-maintenance/kent')).toBe('paddock-county');
    expect(pageType('/paddock-maintenance')).toBe('other');
    expect(pageType('/notes/x')).toBe('notes');
    expect(pageType('/services/subsoiling')).toBe('services');
    expect(normalisePath('/paddock-maintenance/suffolk/?utm=1')).toBe('/paddock-maintenance/suffolk');
    expect(normalisePath('/')).toBe('/');
  });
  it('gives a page with few visits its type’s rate, and one with many its own', () => {
    const unseen = rate('/paddock-maintenance/cornwall');
    expect(unseen.basis).toBe('type');
    expect(unseen.rate).toBeGreaterThan(0.05);
    const essex = rate('/paddock-maintenance/essex');
    expect(essex.basis).toBe('page');
    expect(essex.rate).toBeLessThan(unseen.rate);
    expect(rate('/paddock-maintenance/suffolk').sessions).toBe(10);
  });
  it('keeps a type with no leads above zero but well below one that converts', () => {
    const note = rate('/notes/another-article');
    expect(note.rate).toBeGreaterThan(0);
    expect(note.rate).toBeLessThan(rate('/paddock-maintenance/cornwall').rate / 5);
  });
  it('ranks on likely leads when rates are given', () => {
    const rows = [
      // Far more clicks to win, but an article.
      row('/notes/hedge-cutting-cost', 'hedge cutting cost', 800, 9),
      row('/paddock-maintenance/kent', 'paddock maintenance kent', 200, 8),
    ];
    const byClicks = backlinkTargets(rows, { siteHost: 'h' });
    expect(byClicks[0].path).toBe('/notes/hedge-cutting-cost');
    expect(byClicks[0].leads).toBeNull();
    const byLeads = backlinkTargets(rows, { siteHost: 'h', leadRateOf: rate });
    expect(byLeads.map((t) => t.path)).toEqual(['/paddock-maintenance/kent', '/notes/hedge-cutting-cost']);
    expect(byLeads[0].leads).toBeCloseTo(byLeads[0].likely * rate('/paddock-maintenance/kent').rate);
  });
});

describe('pagePositions', () => {
  it('totals non-brand searches per path, merging hosts', () => {
    const rows = [
      row('/services/subsoiling', 'subsoiling', 30, 10, 1),
      { ...row('/services/subsoiling', 'subsoiling contractors', 10, 20), page: 'https://emmerdaleagriculture.com/services/subsoiling' },
      row('/services/subsoiling', 'emmerdale agriculture', 100, 1, 50),
      row('/services/rolling', 'rolling', 5, 4),
    ];
    const p = pagePositions(rows);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ path: '/services/subsoiling', impressions: 40, clicks: 1, position: 12.5 });
    expect(p[0].queries.map((q) => q.query)).toEqual(['subsoiling', 'subsoiling contractors']);
  });
});
