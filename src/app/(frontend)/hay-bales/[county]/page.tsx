import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CountyVerticalPage } from '@/components/verticals/CountyVerticalPage';
import { allCountyRefs, resolveCountyBySlug, VERTICALS } from '@/lib/verticals';
import { getCountyServiceCoverage } from '@/lib/reference';
import { isHeldBack } from '@/lib/countyIndexing';
import { getCountyStock } from '@/lib/hay/countyStock.server';
import { CountyHayStock } from '@/components/hay/CountyHayStock';

// Not `false`, as on the other county pages: outside Vercel, Next answers 404
// for such a page once revalidatePath() has marked it stale, and the hourly
// stock job does that. An unknown county still 404s, through notFound() below.
export const dynamicParams = true;
// A week, not a day. Hundreds of county pages each see under a visit a day,
// so a daily expiry meant most visitors waited for a fresh render (~750ms,
// measured 2026-10-30). Coverage changes made through the app — a contractor
// approved, suspended, deleted, or editing their counties or services —
// rebuild every county page through revalidateDirectory(); the week is the
// ceiling for changes made in SQL, which nothing in the app hears about. The
// bales on sale are kept fresh by the hourly hay-orders job, which rebuilds a
// county's page when what is in reach of it changes.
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
  const v = VERTICALS['hay-bales'];
  const [covered, stock] = await Promise.all([getCountyServiceCoverage(v.serviceId), getCountyStock()]);
  const coverage = covered[resolved.county.name] ?? 0;
  const inStock = stock[resolved.county.name]?.open ?? false;
  return {
    title: v.metaTitle(resolved.county.name),
    description: v.metaDescription(resolved.county.name),
    alternates: { canonical: `/hay-bales/${county}` },
    // Only ask Google to index counties we actually cover — keeps thin,
    // no-coverage pages out of the index while still capturing enquiries.
    // Some covered counties also wait for bales in reach: see countyIndexing.ts.
    robots: { index: coverage > 0 && !isHeldBack('hay-bales', county, inStock), follow: true },
  };
}

export default async function HayBalesCountyPage({
  params,
}: {
  params: Promise<{ county: string }>;
}) {
  const { county } = await params;
  const resolved = await resolveCountyBySlug(county);
  if (!resolved) notFound();
  const name = resolved.county.name;
  const [covered, stock] = await Promise.all([
    getCountyServiceCoverage(VERTICALS['hay-bales'].serviceId),
    getCountyStock(),
  ]);
  return (
    <CountyVerticalPage
      vertical="hay-bales"
      county={resolved.county}
      siblings={resolved.siblings}
      coverage={covered[name] ?? 0}
      stock={<CountyHayStock county={name} lines={stock[name]?.lines ?? []} />}
    />
  );
}
