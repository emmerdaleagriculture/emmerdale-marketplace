import { coverageMapLabel, coverageShapes } from '@/lib/coverage';
import { mapSvgResponse } from '@/lib/coverageSvg';
import { HAY_COVERAGE_BINS, HAY_COVERAGE_WORDS } from '@/lib/hay/coverage';
import { getHayCoverage } from '@/lib/hay/coverage.server';

/**
 * Where the hay shop reaches, beside /coverage-map.svg on the front page.
 * Shaded by county only: suppliers' yards stay private.
 */

// Not prerendered: getHayCoverage throws on a failed read, which would fail the
// build. The CDN header and getHayCoverage's own cache keep it to hourly work.
export const dynamic = 'force-dynamic';

export async function GET() {
  const coverage = await getHayCoverage();
  return mapSvgResponse(
    coverageShapes(coverage, { bins: HAY_COVERAGE_BINS, words: HAY_COVERAGE_WORDS }),
    coverageMapLabel(coverage, 'hay, straw and haylage suppliers'),
  );
}
