import type { VerticalKey } from '@/lib/verticals';

/**
 * County pages held back from Google (noindex, and left out of the sitemap).
 * The pages themselves, their links and their forms carry on as normal.
 *
 * Why: the county pages of one service share 84 to 90% of their wording,
 * which is close to what Google's spam policy calls doorway pages. Pages with
 * nothing of their own to say wait here until they have.
 *
 * How they were chosen (26 December 2026, Search Console for the 90 days to
 * 25 December), allowing for the time of year:
 *  - Hay: autumn and winter are its season, so a page nobody saw then is held
 *    back. All but two had never been found by Google at all.
 *  - Tractor hire: out of season (weddings and proms are booked from January
 *    for the summer), so low views count for nothing. Only pages Google had
 *    never found are held back.
 *  - Paddock: out of season, and the pages that bring the most leads. None.
 *
 * A hay page opens by itself once bales are in reach of most of the county, and stays
 * open for 60 days after the last of them goes (hay/countyStock.ts, run by the
 * hourly hay-orders job). Any page can be opened for good by deleting its slug:
 * do that once it has two or more jobs there. Look at the tractor and paddock
 * pages again at the end of September 2027, after a full season.
 */
export const HELD_BACK: Record<VerticalKey, ReadonlySet<string>> = {
  'hay-bales': new Set([
    'aberdeen-city', 'angus', 'antrim-and-newtownabbey', 'ards-and-north-down', 'argyll-and-bute',
    'armagh-city-banbridge-and-craigavon', 'bedfordshire', 'belfast', 'buckinghamshire',
    'cambridgeshire', 'causeway-coast-and-glens', 'clwyd', 'cornwall', 'county-durham', 'cumbria',
    'derbyshire', 'derry-city-and-strabane', 'devon', 'dorset', 'east-ayrshire',
    'east-riding-of-yorkshire', 'east-sussex', 'essex', 'falkirk', 'fermanagh-and-omagh',
    'glasgow-city', 'gloucestershire', 'greater-london', 'greater-manchester', 'gwent', 'gwynedd',
    'herefordshire', 'hertfordshire', 'isle-of-wight', 'kent', 'lancashire', 'leicestershire',
    'lincolnshire', 'lisburn-and-castlereagh', 'merseyside', 'mid-and-east-antrim', 'mid-glamorgan',
    'mid-ulster', 'na-h-eileanan-siar', 'newry-mourne-and-down', 'norfolk', 'north-ayrshire',
    'north-lanarkshire', 'north-yorkshire', 'northamptonshire', 'northumberland', 'nottinghamshire',
    'orkney-islands', 'powys', 'rutland', 'scottish-borders', 'shetland-islands', 'shropshire',
    'somerset', 'south-ayrshire', 'south-glamorgan', 'south-lanarkshire', 'south-yorkshire',
    'staffordshire', 'stirling', 'suffolk', 'tyne-and-wear', 'warwickshire', 'west-midlands',
    'west-sussex', 'west-yorkshire', 'wiltshire', 'worcestershire',
  ]),
  'tractor-hire': new Set([
    'ards-and-north-down', 'armagh-city-banbridge-and-craigavon', 'belfast', 'causeway-coast-and-glens',
    'derry-city-and-strabane', 'east-lothian', 'east-sussex', 'fife', 'gwynedd', 'lancashire',
    'lincolnshire', 'merseyside', 'mid-and-east-antrim', 'northumberland', 'oxfordshire',
    'south-glamorgan', 'tyne-and-wear', 'warwickshire', 'west-midlands',
  ]),
};

/** `inStock`: the county has, or lately had, hay in reach (hay_county_stock.open). */
export function isHeldBack(vertical: VerticalKey, slug: string, inStock = false): boolean {
  return HELD_BACK[vertical].has(slug) && !inStock;
}
