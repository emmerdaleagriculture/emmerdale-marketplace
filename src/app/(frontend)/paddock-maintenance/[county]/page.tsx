import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { jsonLd } from '@/lib/jsonld';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { Breadcrumb } from '@/components/Breadcrumb';
import { NotesTeaser } from '@/components/notes/NotesTeaser';
import { StartJobForm } from '../StartJobForm';
import { CountyDirectory } from '@/components/directory/CountyDirectory';
import {
  ServicesSection,
  HowItWorksSection,
  CredSection,
  FaqSection,
  faqSchema,
  type Faq,
} from '@/components/paddock/PaddockSections';
import { allCountyRefs, resolveCountyBySlug, regionPhrase, type CountyRef } from '@/lib/verticals';
import { getServices, getCountyCoverage } from '@/lib/reference';
import { paddockNote } from '@/lib/paddockRegions';
import { PADDOCK_COUNTY_EXTRAS } from '@/lib/countyExtras';
import { CountyExtraSection } from '@/components/CountyExtraSection';
import { COMPANY_LEGAL_NAME, ORG_ID, siteUrl } from '@/lib/site';
import a from '../../auth.module.css';
import s from '../../landing.module.css';

// Canonical origin for structured data — www in production.
const SITE = siteUrl();

/**
 * Per-county paddock maintenance pages — the organic catch for "paddock
 * maintenance in <county>" style searches, feeding the same /start flow as the
 * front page.
 *
 * Indexing differs deliberately from the hay/tractor county pages, which
 * noindex counties with no contractors: a paddock job in an uncovered county
 * still has somewhere to go (the flow captures it, and the demand is what
 * recruits contractors there), so these are indexable everywhere. The trade
 * that makes that defensible rather than doorway-spam is real per-county
 * content — live coverage, region, neighbours and ground notes — instead of 99
 * copies with the name swapped.
 */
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
  const name = resolved.county.name;
  // "Agricultural contractors" leads: Search Console (2026-10-11) shows these
  // pages ranking for "agricultural contractors <place>" far more than for
  // "paddock maintenance <place>", and a title that named only paddocks was
  // being skipped by the people searching for contractors. The brand suffix
  // is what gets truncated on long county names, which is the right loss.
  const extra = PADDOCK_COUNTY_EXTRAS[county];
  const coverage = extra?.metaTitle ? ((await getCountyCoverage())[name] ?? 0) : 0;
  const title = extra?.metaTitle?.(coverage) ?? `Agricultural Contractors & Paddock Maintenance in ${name}`;
  const description =
    extra?.metaDescription ??
    `Agricultural contractors in ${name}: topping, harrowing, spraying, hedges, fencing. Describe the job, contractors near you send prices. No obligation.`;
  return {
    title,
    description,
    alternates: { canonical: `/paddock-maintenance/${county}` },
    // No page-level openGraph: it would replace the layout's block and lose
    // the site image. og:title and og:description are inherited.
  };
}

function countyFaqs(name: string, region: string, coverage: number): Faq[] {
  return [
    {
      q: `Who does paddock maintenance in ${name}?`,
      a:
        coverage > 0
          ? `We pass jobs to agricultural contractors covering ${name}: ${coverage} of them are in the network today. Describe what needs doing and the ones who cover your area get in touch with you directly.`
          : `We match paddock work in ${name} with agricultural contractors covering ${regionPhrase(region)}. Coverage grows as contractors join, so send the job through and we’ll tell you honestly where we stand in your area. There’s no obligation either way.`,
    },
    {
      q: `How much does paddock topping cost in ${name}?`,
      a: `It depends on the acreage, how heavy the growth is, how good the access is for machinery and how far the contractor travels to reach you, so the price comes from the contractor who’d do the work, not from us. Describing the job takes a minute and quotes are free.`,
    },
    {
      q: `Will someone come out to a small paddock in ${name}?`,
      a: `Yes. A single pony paddock is a perfectly normal job. We handle work for private paddock owners and one-horse fields through to equestrian yards, smallholdings, farms and estates across ${name}.`,
    },
    {
      q: `What if my field is in ${name} but near the border?`,
      a: `Not a problem. Give us the postcode and we’ll match on where the field actually is. Contractors work across county lines all the time, and plenty cover more than one county.`,
    },
    {
      q: 'Who runs this?',
      a: `${COMPANY_LEGAL_NAME}, the company behind Hampshire Paddock Management, a contracting firm that does paddock work every day. You book and pay through us, and the contractor does the work.`,
    },
    {
      q: 'How do I pay?',
      a: 'A 15% deposit by card to book the job, and the rest once the work is done, you have confirmed it and your contractor has invoiced: we send you the balance to pay by card or bank transfer, due on receipt. The deposit is non-refundable if you cancel.',
    },
  ];
}

export default async function PaddockCountyPage({
  params,
}: {
  params: Promise<{ county: string }>;
}) {
  const { county } = await params;
  const resolved = await resolveCountyBySlug(county);
  if (!resolved) notFound();

  const [services, coverageMap] = await Promise.all([getServices(), getCountyCoverage()]);
  const { county: ref, siblings } = resolved;
  const name = ref.name;
  const coverage = coverageMap[name] ?? 0;
  const note = paddockNote(name, ref.region);
  const extra = PADDOCK_COUNTY_EXTRAS[county];
  const faqs = [...countyFaqs(name, ref.region, coverage), ...(extra?.faqs ?? [])];

  const serviceJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: `Paddock maintenance in ${name}`,
    serviceType: services.filter((svc) => svc.listed !== false).map((svc) => svc.name),
    description: `Paddock maintenance and agricultural contracting in ${name}: field topping, chain harrowing, rolling, weed spraying, hedge cutting, fencing and land clearance for paddock owners, equestrian yards, smallholdings, farms and estates.`,
    url: `${SITE}/paddock-maintenance/${county}`,
    areaServed: { '@type': 'AdministrativeArea', name },
    provider: {
      '@type': 'Organization',
      '@id': ORG_ID,
      name: 'Emmerdale Agriculture',
      legalName: COMPANY_LEGAL_NAME,
      url: SITE,
    },
  };

  return (
    <div className={a.wrap}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(serviceJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(faqSchema(faqs)) }} />
      <SiteHeader />
      <main className={a.main}>
        <div className={a.wide}>
          <Breadcrumb
            tone="light"
            items={[
              { label: 'Paddock maintenance', href: '/paddock-maintenance' },
              { label: name },
            ]}
          />
          <div className={a.eyebrow}>Paddock &amp; field work · {name}</div>
          <h1 className={a.title}>
            Agricultural contractors and paddock maintenance in {name}:{' '}
            <em>tell us what needs doing.</em>
          </h1>
          <p className={a.sub}>
            Describe the job and contractors near you send prices. Free, no obligation.
          </p>

          <StartJobForm />

          <p className={a.sub} style={{ marginTop: 28 }}>
            An overgrown paddock, a field of docks and nettles, grass that got
            away from you over the summer. Describe it in your own words and
            we&rsquo;ll pass it to agricultural contractors covering {name},
            free, and with no obligation to accept a quote.
          </p>

          <p className={a.sub} style={{ marginTop: -6 }}>
            {coverage > 0 ? (
              <>
                <strong>
                  {coverage} {coverage === 1 ? 'contractor' : 'contractors'}
                </strong>{' '}
                in the network already cover {name}
                {name === ref.region ? '' : `, in ${regionPhrase(ref.region)}`}. Send the
                job through and whoever&rsquo;s keen gets in touch with you directly.
              </>
            ) : (
              <>
                We&rsquo;re still building coverage in {name}
                {name === ref.region ? '' : ` and across ${regionPhrase(ref.region)}`}.
                Send the job through anyway. We&rsquo;ll tell you
                straight where we stand rather than leave you waiting, and jobs
                coming in are exactly how we bring contractors into a new area.
              </>
            )}
          </p>
        </div>
      </main>

      <CountyDirectory county={name} />

      <section className={`${s.section} ${s.sectionAlt}`}>
        <div className={s.sectionInner}>
          <div className={s.kicker}>The ground</div>
          <h2 className={s.sectionTitle}>
            Grazing ground in {name}, <em>and what it needs.</em>
          </h2>
          <div className={s.sectionInner} style={{ maxWidth: 760 }}>
            <p className={s.sectionLede}>{note.ground}</p>
            <p className={s.sectionLede}>{note.timing}</p>
            <p className={s.sectionLede}>
              Not sure which of those your field needs? Describe what it looks
              like and the contractor will tell you: that&rsquo;s their job, not
              yours.
            </p>
          </div>
        </div>
      </section>

      {extra?.sections?.map((sec, i) => (
        <CountyExtraSection key={sec.h2} section={sec} alt={i % 2 === 0} />
      ))}

      <ServicesSection
        services={services}
        title={
          <>
            What we sort in {name}, <em>whatever the field needs.</em>
          </>
        }
        lede={`The full range of paddock maintenance and land work, for anything from a single pony paddock to a whole estate.`}
      />

      <HowItWorksSection
        alt
        title={
          <>
            One description, <em>the right contractor.</em>
          </>
        }
        lede={
          <>
            You don&rsquo;t need to know the machinery, the acreage or the
            technical term for the job. That&rsquo;s our end.
          </>
        }
      />

      <CredSection />

      <FaqSection
        faqs={faqs}
        title={
          <>
            Paddock work in {name}, <em>answered.</em>
          </>
        }
      />

      <NotesTeaser
        service="paddock-maintenance"
        fillWithRecent
        heading={
          <>
            Written from <em>the seat of a tractor.</em>
          </>
        }
        lede={`What paddocks need through the year: the same jobs the contractors covering ${name} are doing this month.`}
      />

      {siblings.length > 0 && (
        <section className={`${s.section} ${s.sectionAlt}`}>
          <div className={s.sectionInner}>
            <div className={s.kicker}>Nearby counties</div>
            <h2 className={s.sectionTitle}>
              Also covering the <em>rest of {regionPhrase(ref.region)}.</em>
            </h2>
            <div
              className={s.sectionInner}
              style={{ maxWidth: 760, display: 'flex', flexWrap: 'wrap', gap: '10px 18px' }}
            >
              {siblings.map((c: CountyRef) => (
                <Link key={c.slug} href={`/paddock-maintenance/${c.slug}`} prefetch={false}>
                  {c.name}
                </Link>
              ))}
            </div>
            <p className={s.sectionLede} style={{ marginTop: 24 }}>
              <Link href="/paddock-maintenance">Every county we cover →</Link>
            </p>
          </div>
        </section>
      )}

      <SiteFooter />
    </div>
  );
}
