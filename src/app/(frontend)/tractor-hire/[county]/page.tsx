import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CountyVerticalPage } from '@/components/verticals/CountyVerticalPage';
import { allCountyRefs, resolveCountyBySlug, VERTICALS } from '@/lib/verticals';
import { getCountyServiceCoverage } from '@/lib/reference';
import { isHeldBack } from '@/lib/countyIndexing';
import { TRACTOR_HIRE_COUNTY_EXTRAS } from '@/lib/countyExtras';

export const dynamicParams = false;
// A week, not a day. Hundreds of county pages each see under a visit a day,
// so a daily expiry meant most visitors waited for a fresh render (~750ms,
// measured 2026-10-30). Coverage changes made through the app — a contractor
// approved, suspended, deleted, or editing their counties or services —
// rebuild every county page through revalidateDirectory(); the week is the
// ceiling for changes made in SQL, which nothing in the app hears about.
export const revalidate = 604800;

export async function generateStaticParams() {
  const refs = await allCountyRefs();
  return refs.map((c) => ({ county: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ county: string }>;
}): Promise<Metadata> {
  const { county } = await params;
  const resolved = await resolveCountyBySlug(county);
  if (!resolved) return {};
  const v = VERTICALS['tractor-hire'];
  const coverage = (await getCountyServiceCoverage(v.serviceId))[resolved.county.name] ?? 0;
  const extra = TRACTOR_HIRE_COUNTY_EXTRAS[county];
  return {
    title: extra?.metaTitle?.(coverage) ?? v.metaTitle(resolved.county.name),
    description: extra?.metaDescription ?? v.metaDescription(resolved.county.name),
    alternates: { canonical: `/tractor-hire/${county}` },
    // Only ask Google to index counties we actually cover — keeps thin,
    // no-coverage pages out of the index while still capturing enquiries.
    // Some covered counties are held back too: see countyIndexing.ts.
    robots: { index: coverage > 0 && !isHeldBack('tractor-hire', county), follow: true },
  };
}

export default async function TractorHireCountyPage({
  params,
}: {
  params: Promise<{ county: string }>;
}) {
  const { county } = await params;
  const resolved = await resolveCountyBySlug(county);
  if (!resolved) notFound();
  const coverage = (await getCountyServiceCoverage(VERTICALS['tractor-hire'].serviceId))[resolved.county.name] ?? 0;
  return (
    <CountyVerticalPage
      vertical="tractor-hire"
      county={resolved.county}
      siblings={resolved.siblings}
      coverage={coverage}
      extra={TRACTOR_HIRE_COUNTY_EXTRAS[county]}
    />
  );
}
