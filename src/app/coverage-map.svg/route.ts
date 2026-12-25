import { coverageMapLabel, coverageShapes } from '@/lib/coverage';
import { mapSvgResponse } from '@/lib/coverageSvg';
import { getCountyCoverage } from '@/lib/reference';

/**
 * The public coverage choropleth as a standalone SVG asset.
 *
 * The path data is ~110KB. Inlined on the front page it lands in the payload
 * twice — once as markup, once in the RSC flight data — which roughly doubled
 * the landing page's transfer. As its own file it is fetched lazily, below the
 * fold, and cached at the CDN in its own right.
 *
 * Built as a string rather than rendered: `react-dom/server` is not importable
 * from a route handler, so the shapes come from the shared helper instead.
 */

// Hourly, matching the landing page that embeds it.
export const revalidate = 3600;

export async function GET() {
  const coverage = await getCountyCoverage();
  return mapSvgResponse(coverageShapes(coverage), coverageMapLabel(coverage));
}
