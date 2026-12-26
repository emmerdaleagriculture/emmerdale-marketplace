import { jsonLd } from '@/lib/jsonld';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { Breadcrumb } from '@/components/Breadcrumb';
import { NotesTeaser } from '@/components/notes/NotesTeaser';
import { EnquiryForm } from '@/components/enquiry/EnquiryForm';
import { HaySearch } from '@/components/hay/HaySearch';
import { CountyDirectory } from '@/components/directory/CountyDirectory';
import { COMPANY_LEGAL_NAME, ORG_ID, siteUrl } from '@/lib/site';
import { VERTICALS, regionPhrase, type VerticalKey, type CountyRef } from '@/lib/verticals';
import { verticalNote, verticalNoteHeading } from '@/lib/verticalRegions';
import type { CountyExtra } from '@/lib/countyExtras';
import { CountyExtraSection } from '@/components/CountyExtraSection';
import { InlineMd, stripInlineMd } from '@/components/InlineMd';
import a from '@/app/(frontend)/auth.module.css';
import s from '@/app/(frontend)/landing.module.css';

// Canonical origin for structured data — www in production.
const SITE = siteUrl();

/**
 * Shared renderer for a per-county vertical landing page, e.g.
 * /hay-bales/hampshire or /tractor-hire/surrey. Copy + schema come from the
 * vertical config, keyed on the county name.
 */
export async function CountyVerticalPage({
  vertical,
  county,
  siblings,
  coverage,
  extra,
  stock,
}: {
  vertical: VerticalKey;
  county: CountyRef;
  siblings: CountyRef[];
  /** Approved contractors covering this county — real per-county signal. */
  coverage: number;
  /** Hand-written per-county section and FAQs (countyExtras.ts). */
  extra?: CountyExtra;
  /** Hay only: what is on sale in reach of the county. */
  stock?: ReactNode;
}) {
  const v = VERTICALS[vertical];
  const name = county.name;
  const faqs = [...v.faqs(name), ...(extra?.faqs ?? [])];
  // Real per-county substance. Without it these 148 pages were the template
  // with a proper noun swapped in — see verticalRegions.ts.
  const note = verticalNote(vertical, name, county.region);
  const noteHeading = verticalNoteHeading(vertical, name);

  const serviceJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: v.serviceName,
    serviceType: v.serviceType,
    description: v.serviceDescription(name),
    url: `${SITE}/${vertical}/${county.slug}`,
    areaServed: { '@type': 'AdministrativeArea', name },
    provider: {
      '@type': 'Organization',
      '@id': ORG_ID,
      name: 'Emmerdale Agriculture',
      legalName: COMPANY_LEGAL_NAME,
      url: SITE,
    },
  };
  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: stripInlineMd(f.a) },
    })),
  };

  return (
    <div className={a.wrap}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(serviceJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(faqJsonLd) }} />
      <SiteHeader />
      <main className={a.main}>
        <div className={a.wide}>
          {/* Real breadcrumb (with BreadcrumbList JSON-LD) rather than the
              bare back-link these pages used to carry. */}
          <Breadcrumb
            tone="light"
            items={[{ label: v.crumbLabel, href: `/${vertical}` }, { label: name }]}
          />
          <div className={a.eyebrow}>{v.eyebrow} · {name}</div>
          <h1 className={a.title}>
            {v.h1Main(name)} <em>{v.h1Em}</em>
          </h1>
          <p className={a.sub}>
            {v.category === 'hay'
              ? 'See who has bales in stock near you, and what they cost.'
              : 'Driver included. Tell us the occasion; no obligation.'}
          </p>

          {/* Hay can be bought outright from suppliers' listings; the
              enquiry stays below for anything nobody has listed. */}
          {v.category === 'hay' && (
            <>
              <HaySearch />
              {stock}
              <div className={a.groupTitle} style={{ marginTop: 28 }}>
                Or send an enquiry
              </div>
            </>
          )}
          <EnquiryForm
            category={v.category}
            detailsLabel={v.detailsLabel}
            detailsPlaceholder={v.detailsPlaceholder}
            submitLabel={v.submitLabel}
          />

          <p className={a.sub} style={{ marginTop: 28 }}>{v.intro(name)}</p>

          <p className={a.sub} style={{ marginTop: -6 }}>
            {coverage > 0 ? (
              <>
                <strong>
                  {coverage} {coverage === 1 ? 'contractor' : 'contractors'}
                </strong>{' '}
                in our network already cover {name}, in {regionPhrase(county.region)}. Send your
                enquiry and it goes straight to them, and whoever’s keen gets in touch.
              </>
            ) : (
              <>
                We’re expanding our network across {regionPhrase(county.region)}. Send your
                enquiry and we’ll match you with someone as coverage in {name} grows.
                There’s no obligation.
              </>
            )}
          </p>
        </div>
      </main>

      <CountyDirectory county={name} serviceId={v.serviceId} />

      {extra?.sections?.map((sec, i) => (
        <CountyExtraSection key={sec.h2} section={sec} alt={i % 2 === 0} />
      ))}

      <section className={s.section}>
        <div className={s.sectionInner}>
          <div className={s.kicker}>{noteHeading.kicker}</div>
          <h2 className={s.sectionTitle}>
            {noteHeading.title} <em>{noteHeading.titleEm}</em>
          </h2>
          <div className={s.sectionInner} style={{ maxWidth: 760 }}>
            <p className={s.sectionLede}>{note.supply}</p>
            <p className={s.sectionLede}>{note.practical}</p>
          </div>
        </div>
      </section>

      <section className={`${s.section} ${s.sectionAlt}`}>
        <div className={s.sectionInner}>
          <div className={s.kicker}>Common questions</div>
          <h2 className={s.sectionTitle}>
            {name}, <em>answered.</em>
          </h2>
          <div className={s.sectionInner} style={{ maxWidth: 760 }}>
            <dl>
              {faqs.map((f) => (
                <div key={f.q} style={{ padding: '18px 0', borderTop: '1px solid var(--rule)' }}>
                  <dt style={{ fontFamily: 'var(--font-display-stack)', fontSize: 19, color: 'var(--jd-green-deep)', marginBottom: 8 }}>
                    {f.q}
                  </dt>
                  <dd style={{ margin: 0, color: 'var(--ink-2)', lineHeight: 1.6 }}>
                    <InlineMd text={f.a} />
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <NotesTeaser
        service={vertical}
        heading={
          <>
            More on <em>{v.crumbLabel.toLowerCase()}.</em>
          </>
        }
      />

      {siblings.length > 0 && (
        <section className={s.section}>
          <div className={s.sectionInner}>
            <div className={s.kicker}>Nearby areas</div>
            <h2 className={s.sectionTitle}>
              Also covering the <em>rest of the region.</em>
            </h2>
            <div className={s.sectionInner} style={{ maxWidth: 760, display: 'flex', flexWrap: 'wrap', gap: '10px 18px' }}>
              {siblings.map((c) => (
                <Link key={c.slug} href={`/${vertical}/${c.slug}`} prefetch={false}>
                  {c.name}
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <SiteFooter />
    </div>
  );
}
