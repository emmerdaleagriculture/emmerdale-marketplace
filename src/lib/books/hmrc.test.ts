import { describe, expect, it } from 'vitest';
import { authorizeUrl, boxesKey, fraudHeaders, parseClientInfo, parseLiabilities, parseObligations, parsePayments, parseViewedReturn, returnBody, totalOutstanding, utcOffset, vrnOf } from './hmrc';
import type { Boxes } from './vatReturn';

const boxes = (o: Partial<Boxes>): Boxes => ({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, ...o });

describe('returnBody', () => {
  it('sends boxes 1–5 in pounds and pence and 6–9 in whole pounds', () => {
    const b = returnBody('18A1', boxes({ 1: 123456, 3: 123456, 4: 45678, 5: 77778, 6: 617200, 7: 228300 }));
    expect(b).toEqual({
      periodKey: '18A1',
      vatDueSales: 1234.56,
      vatDueAcquisitions: 0,
      totalVatDue: 1234.56,
      vatReclaimedCurrPeriod: 456.78,
      netVatDue: 777.78,
      totalValueSalesExVAT: 6172,
      totalValuePurchasesExVAT: 2283,
      totalValueGoodsSuppliedExVAT: 0,
      totalAcquisitionsExVAT: 0,
      finalised: true,
    });
  });

  it('sends a repayment as a positive netVatDue (HMRC works out the direction)', () => {
    const b = returnBody('#001', boxes({ 1: 1000, 3: 1000, 4: 5001, 5: -4001 }));
    expect(b.netVatDue).toBe(40.01);
  });

  it('keeps pence exact (no float drift)', () => {
    expect(returnBody('A001', boxes({ 1: 10, 3: 10 })).vatDueSales).toBe(0.1);
    expect(returnBody('A001', boxes({ 1: 29, 3: 29 })).vatDueSales).toBe(0.29);
  });

  it('refuses a malformed period key', () => {
    expect(() => returnBody('18A', boxes({}))).toThrow();
    expect(() => returnBody('18A1&x', boxes({}))).toThrow();
  });
});

it('boxesKey changes when any box changes', () => {
  expect(boxesKey(boxes({ 1: 5 }))).not.toBe(boxesKey(boxes({ 1: 6 })));
});

it('vrnOf reads VAT numbers as typed in Settings', () => {
  expect(vrnOf('GB 123 4567 89')).toBe('123456789');
  expect(vrnOf('123456789')).toBe('123456789');
  expect(vrnOf('gb123456789')).toBe('123456789');
  expect(vrnOf('GB12345678')).toBeNull();
  expect(vrnOf(null)).toBeNull();
});

it('authorizeUrl asks for both VAT scopes', () => {
  const u = new URL(authorizeUrl('sandbox', 'cid', 'https://x.test/cb', 'st'));
  expect(u.origin).toBe('https://test-api.service.hmrc.gov.uk');
  expect(u.pathname).toBe('/oauth/authorize');
  expect(u.searchParams.get('scope')).toBe('read:vat write:vat');
  expect(u.searchParams.get('redirect_uri')).toBe('https://x.test/cb');
});

it('parseObligations keeps well-formed ones, newest first', () => {
  const list = parseObligations({
    obligations: [
      { start: '2017-01-01', end: '2017-03-31', due: '2017-05-07', status: 'F', periodKey: '18A1', received: '2017-05-06' },
      { start: '2017-04-01', end: '2017-06-30', due: '2017-08-07', status: 'O', periodKey: '18A2' },
      { start: 'bad', end: '2017-06-30', due: '2017-08-07', status: 'O', periodKey: 'X' },
    ],
  });
  expect(list.map((o) => o.periodKey)).toEqual(['18A2', '18A1']);
  expect(list[1].received).toBe('2017-05-06');
  expect(parseObligations(null)).toEqual([]);
});

describe('fraud headers', () => {
  const raw = {
    deviceId: 'BEEC798B-B366-47FA-B1F8-92CEDE14A1CE',
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
    screens: [{ width: 1920, height: 1080, scalingFactor: 1.25, colourDepth: 24 }],
    window: { width: 1256, height: 803 },
    tzOffset: 60,
  };

  it('parses the browser report and rejects junk', () => {
    expect(parseClientInfo(JSON.stringify(raw))?.deviceId).toBe('beec798b-b366-47fa-b1f8-92cede14a1ce');
    expect(parseClientInfo('{')).toBeNull();
    expect(parseClientInfo({ ...raw, deviceId: 'nope' })).toBeNull();
    expect(parseClientInfo({ ...raw, screens: [] })).toBeNull();
    expect(parseClientInfo({ ...raw, tzOffset: 99999 })).toBeNull();
  });

  it('formats time zones as UTC±hh:mm', () => {
    expect(utcOffset(0)).toBe('UTC+00:00');
    expect(utcOffset(60)).toBe('UTC+01:00');
    expect(utcOffset(-75)).toBe('UTC-01:15');
    expect(utcOffset(330)).toBe('UTC+05:30');
  });

  it('builds the WEB_APP_VIA_SERVER set, percent-encoding values', () => {
    const h = fraudHeaders(parseClientInfo(raw)!, {
      clientIp: '198.51.100.0',
      ipAt: new Date('2020-09-21T14:30:05.123Z'),
      vendorIp: '203.0.113.6',
      userIds: { 'emmerdale-agriculture': 'a+b@x.com' },
      productName: 'Emmerdale Books',
      version: 'abc1234',
    });
    expect(h['Gov-Client-Connection-Method']).toBe('WEB_APP_VIA_SERVER');
    expect(h['Gov-Client-Screens']).toBe('width=1920&height=1080&scaling-factor=1.25&colour-depth=24');
    expect(h['Gov-Client-Window-Size']).toBe('width=1256&height=803');
    expect(h['Gov-Client-Timezone']).toBe('UTC+01:00');
    expect(h['Gov-Client-User-IDs']).toBe('emmerdale-agriculture=a%2Bb%40x.com');
    expect(h['Gov-Client-Public-IP-Timestamp']).toBe('2020-09-21T14:30:05.123Z');
    expect(h['Gov-Vendor-Forwarded']).toBe('by=203.0.113.6&for=198.51.100.0');
    expect(h['Gov-Vendor-Product-Name']).toBe('Emmerdale%20Books');
    expect(h['Gov-Vendor-Version']).toBe('emmerdale-books=abc1234');
    expect(h['Gov-Client-Public-Port']).toBeUndefined();
  });

  it('percent-encodes IPv6 in Gov-Vendor-Forwarded and leaves out what it lacks', () => {
    const h = fraudHeaders(parseClientInfo(raw)!, {
      clientIp: '2001:db8::1',
      ipAt: new Date(),
      vendorIp: '203.0.113.6',
      userIds: { id: 'u' },
      productName: 'P',
      version: '1',
    });
    expect(h['Gov-Vendor-Forwarded']).toBe('by=203.0.113.6&for=2001%3Adb8%3A%3A1');
    const none = fraudHeaders(parseClientInfo(raw)!, { clientIp: null, ipAt: new Date(), vendorIp: null, userIds: { id: 'u' }, productName: 'P', version: '1' });
    expect(none['Gov-Client-Public-IP']).toBeUndefined();
    expect(none['Gov-Vendor-Forwarded']).toBeUndefined();
  });
});

describe('looking back', () => {
  it('reads a sent return into pence, round-tripping what we sent', () => {
    const sent = returnBody('18A2', boxes({ 1: 1635, 3: 1635, 4: 7086, 5: -5451, 6: 8100, 7: 35400 }));
    const back = parseViewedReturn({ ...sent, finalised: undefined });
    expect(back).toEqual(boxes({ 1: 1635, 3: 1635, 4: 7086, 5: 5451, 6: 8100, 7: 35400 }));
    expect(parseViewedReturn({ vatDueSales: 1 })).toBeNull();
    expect(parseViewedReturn(null)).toBeNull();
  });

  it('reads liabilities, newest first, and totals what is outstanding', () => {
    const list = parseLiabilities({
      liabilities: [
        { taxPeriod: { from: '2017-01-01', to: '2017-03-31' }, type: 'VAT Return Debit Charge', originalAmount: 463872, outstandingAmount: 463872, due: '2017-05-07' },
        { type: 'VAT CA Charge', originalAmount: 8493.38, outstandingAmount: 7600.04, due: '2017-08-01' },
        { type: 'VAT OA Debit Charge', originalAmount: 15.3 },
        { type: 'junk' },
      ],
    });
    expect(list.map((l) => l.due)).toEqual(['2017-08-01', '2017-05-07', null]);
    expect(list[1]).toEqual({ type: 'VAT Return Debit Charge', original: 46387200, outstanding: 46387200, due: '2017-05-07', from: '2017-01-01', to: '2017-03-31' });
    expect(list[2].outstanding).toBeNull();
    expect(totalOutstanding(list)).toBe(46387200 + 760004);
    expect(parseLiabilities({})).toEqual([]);
  });

  it('reads payments, newest first, keeping pence exact', () => {
    const list = parsePayments({ payments: [{ amount: 0.07, received: '2017-02-11' }, { amount: 1534.65, received: '2017-03-11' }, { amount: 'x' }] });
    expect(list).toEqual([
      { amount: 153465, received: '2017-03-11' },
      { amount: 7, received: '2017-02-11' },
    ]);
  });
});
