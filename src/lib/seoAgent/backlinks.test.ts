import { describe, expect, it } from 'vitest';
import { anchorsFor, backlinkTargets, corePhrases, ctrAt, placeOf, titleAnchor } from './backlinks';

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
