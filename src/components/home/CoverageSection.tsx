import Image from 'next/image';
import Link from 'next/link';
import { UK_COUNTY_NAMES, coverageBinsInUse } from '@/lib/coverage';
import { HAY_COVERAGE_BINS } from '@/lib/hay/coverage';
import type { CountyRef } from '@/lib/verticals';
import s from './home.module.css';

/** Native size of the choropleth's viewBox — fixes the aspect ratio, no CLS. */
const MAP_W = 730;
const MAP_H = 1357;

/**
 * "Where we work" — contractor coverage and the hay shop's reach side by side,
 * with public labels (no per-county contractor numbers) and every covered
 * county linked to its paddock page.
 *
 * The maps are the /coverage-map.svg and /hay-coverage-map.svg routes rather
 * than inline SVG: the path data is far too heavy for the landing page's HTML. Unoptimized
 * because it is already an SVG, and lazy because it sits below the fold.
 */
export function CoverageSection({
  coverage,
  hayCoverage,
  counties,
}: {
  coverage: Record<string, number>;
  /** Hay suppliers in reach per county; empty leaves the second map out. */
  hayCoverage: Record<string, number>;
  /** All counties with a landing page — used to link the covered ones. */
  counties: CountyRef[];
}) {
  // Counted off the map's own county list, so the heading and the map agree.
  const coveredCount = UK_COUNTY_NAMES.filter((n) => (coverage[n] ?? 0) > 0).length;
  const hayCount = UK_COUNTY_NAMES.filter((n) => (hayCoverage[n] ?? 0) > 0).length;
  const everywhere = coveredCount === UK_COUNTY_NAMES.length;
  const linked = counties
    .filter((c) => (coverage[c.name] ?? 0) > 0)
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <section id="coverage" className={s.coverage}>
      <div className={`${s.container} ${s.coverageGrid}`}>
        <div>
          <p className={s.eyebrow}>Where we work</p>
          <h2 className={s.sectionH}>
            {everywhere
              ? 'Approved operators in every county.'
              : `Approved operators in ${coveredCount} of ${UK_COUNTY_NAMES.length} counties.`}
          </h2>
          {/* Two states, because the map has two: still filling in, or full. */}
          <p className={s.coverageCopy}>
            {everywhere ? (
              <>
                Every county in the UK has an approved operator on it, and the darker the county the more of them there
                are. Tell us what needs doing and the job goes to the operators
                covering your patch.
              </>
            ) : (
              <>
                We cover England, Wales, Scotland and Northern Ireland, and the
                map fills in as more operators join. If your county is still pale, send the job
                anyway: demand is exactly how we get an operator into a new
                area.
              </>
            )}
          </p>
          {hayCount > 0 && (
            <p className={s.coverageCopy}>
              The yellow map is our <Link href="/hay-bales/buy">hay shop</Link>: where suppliers
              with hay, straw or haylage in stock can deliver, or are close enough to collect from.
            </p>
          )}
          {linked.length > 0 && (
            <details className={s.coverageList}>
              <summary>Counties we cover</summary>
              <ul>
                {linked.map((c) => (
                  <li key={c.slug}>
                    <Link href={`/paddock-maintenance/${c.slug}`}>{c.name}</Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <div className={s.coverageMaps}>
          <CoverageMap
            title="Contractors"
            src="/coverage-map.svg"
            alt={`Map of the UK shaded by contractor coverage: ${coveredCount} of ${UK_COUNTY_NAMES.length} counties covered`}
            legend={coverageBinsInUse(coverage).map((b) => ({ fill: b.fill, label: b.publicLabel }))}
          />
          {hayCount > 0 && (
            <CoverageMap
              title="Hay & straw"
              src="/hay-coverage-map.svg"
              alt={`Map of the UK shaded by hay, straw and haylage suppliers in reach: ${hayCount} of ${UK_COUNTY_NAMES.length} counties have one`}
              legend={coverageBinsInUse(hayCoverage, HAY_COVERAGE_BINS)}
            />
          )}
        </div>
      </div>
    </section>
  );
}

/** One map with its own name above and key below. */
function CoverageMap({
  title,
  src,
  alt,
  legend,
}: {
  title: string;
  src: string;
  alt: string;
  legend: { fill: string; label: string }[];
}) {
  return (
    <figure className={s.coverageFigure}>
      <figcaption>{title}</figcaption>
      <Image src={src} alt={alt} width={MAP_W} height={MAP_H} unoptimized className={s.coverageMap} />
      <ul className={s.coverageLegend}>
        {legend.map((b) => (
          <li key={b.label}>
            <span className={s.coverageSwatch} style={{ background: b.fill }} />
            {b.label}
          </li>
        ))}
      </ul>
    </figure>
  );
}
