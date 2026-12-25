import { coverageMapLabel, coverageShapes } from '@/lib/coverage';
import { mapSvgResponse } from '@/lib/coverageSvg';
import { HAY_COVERAGE_BINS, HAY_COVERAGE_WORDS } from '@/lib/hay/coverage';
import { getHayCoverage } from '@/lib/hay/coverage.server';

/**
 * Where the hay shop reaches, beside /coverage-map.svg on the front page.
 * Shaded by county only: suppliers' yards stay private.
 */

// Hourly, matching the landing page that embeds it.
export const revalidate = 3600;

export async function GET() {
  const coverage = await getHayCoverage();
  return mapSvgResponse(
    coverageShapes(coverage, { bins: HAY_COVERAGE_BINS, words: HAY_COVERAGE_WORDS }),
    coverageMapLabel(coverage, 'hay, straw and haylage suppliers'),
  );
}
