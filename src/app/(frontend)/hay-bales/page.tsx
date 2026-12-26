import { jsonLd } from '@/lib/jsonld';
import type { Metadata } from 'next';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { Breadcrumb } from '@/components/Breadcrumb';
import { EnquiryForm } from '@/components/enquiry/EnquiryForm';
import { HaySearch } from '@/components/hay/HaySearch';
import { CountyLinks } from '@/components/verticals/CountyLinks';
import { NotesTeaser } from '@/components/notes/NotesTeaser';
import { COMPANY_LEGAL_NAME, ORG_ID, SERVICE_AREA, siteUrl } from '@/lib/site';
import a from '../auth.module.css';
import s from '../landing.module.css';

// Canonical origin for structured data — www in production.
const SITE = siteUrl();

// ISR: the copy is static, but the notes teaser below picks up newly
// published posts — so re-render hourly rather than freezing at build.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Hay, Straw & Haylage Suppliers Near You',
  description:
    'Need hay, straw or haylage? Tell us what you want and we’ll match you with a supplier near you, anywhere in the UK. Big or small bales, delivered or collected.',
  alternates: { canonical: '/hay-bales' },
  // No page-level openGraph: it would replace the layout's block and lose the
  // site image. og:title and og:description are inherited from the above.
};

const serviceJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'Hay, straw & haylage supply',
  serviceType: ['Hay supply', 'Straw supply', 'Haylage supply'],
  description:
    `Sourcing hay, straw and haylage for horse owners, smallholders, farms and equestrian yards, matched to suppliers by area across ${SERVICE_AREA}.`,
  areaServed: { '@type': 'AdministrativeArea', name: SERVICE_AREA },
  provider: {
    '@type': 'Organization',
    '@id': ORG_ID,
    name: 'Emmerdale Agriculture',
    legalName: COMPANY_LEGAL_NAME,
    url: SITE,
  },
};

const faqs = [
  {
    q: 'What can you supply?',
    a: 'Meadow and seed hay, barley and wheat straw, and haylage, in big square or round bales, or conventional small bales. Tell us the type, quantity and how you’d like it delivered or collected, and we’ll match you with a supplier who has it.',
  },
  {
    q: 'Do you deliver hay and straw?',
    a: 'Many of our suppliers deliver locally; some offer collection only. Put your postcode on the enquiry and we’ll match you with someone who can get it to you.',
  },
  {
    q: 'How much does it cost?',
    a: 'Each supplier sets their own price per bale, often cheaper by the load, and their own delivery charge. Search your postcode to see the full price, delivery and our service charge included, before you pay. If nobody near you has what you need listed, send an enquiry and suppliers will price it for you.',
  },
  {
    q: 'Which areas do you cover?',
    a: `We match hay, straw and haylage enquiries with suppliers across ${SERVICE_AREA}. ${COMPANY_LEGAL_NAME} runs the network and passes your enquiry to the right supplier for your area.`,
  },
];

const faqJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: faqs.map((f) => ({
    '@type': 'Question',
    name: f.q,
    acceptedAnswer: { '@type': 'Answer', text: f.a },
  })),
};

export default function HayBalesPage() {
  return (
    <div className={a.wrap}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(serviceJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(faqJsonLd) }} />
      <SiteHeader />
      <main className={a.main}>
        <div className={a.wide}>
          <Breadcrumb tone="light" items={[{ label: 'Hay, straw & haylage' }]} />
          <div className={a.eyebrow}>Hay · Straw · Haylage</div>
          <h1 className={a.title}>
            Hay, straw &amp; haylage, <em>matched to a supplier near you.</em>
          </h1>
          <p className={a.sub}>See who has bales in stock near you, and what they cost.</p>

          <HaySearch />

          <div className={a.groupTitle} style={{ marginTop: 28 }}>
            Or send an enquiry
          </div>
          <EnquiryForm
            category="hay"
            detailsLabel="Anything else the supplier should know?"
            detailsPlaceholder="e.g. good meadow hay for two horses, needed by the end of the month. Access is fine for a tractor and trailer"
            submitLabel="Send hay enquiry"
          />

          <p className={a.sub} style={{ marginTop: 28 }}>
            Whether you need a few small bales for the ponies or a full load of big
            bales for the yard, put in your postcode and see what suppliers near you
            have for sale, delivered or to collect, and buy it there and then. Nothing
            listed near you? Send an enquiry and we’ll find a supplier, across{' '}
            {SERVICE_AREA}.
          </p>
        </div>
      </main>

      <section className={`${s.section} ${s.sectionAlt}`}>
        <div className={s.sectionInner}>
          <div className={s.kicker}>What we supply</div>
          <h2 className={s.sectionTitle}>
            Forage for horses, livestock <em>and land.</em>
          </h2>
          <p className={s.sectionLede}>
            Hay for horses and smallholdings, straw for bedding, and haylage for
            harder-keeping animals, in whatever bale size suits you.
          </p>
          <div className={s.sectionInner} style={{ maxWidth: 760, lineHeight: 1.9 }}>
            <ul>
              <li>
                <strong>Hay</strong>: meadow and seed hay, small or big bales.
              </li>
              <li>
                <strong>Straw</strong>: barley and wheat straw for bedding.
              </li>
              <li>
                <strong>Haylage</strong>: wrapped bales for horses and livestock.
              </li>
              <li>
                <strong>By the load or the trailer-full</strong>: small quantities
                for private owners through to bulk for yards and farms.
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section className={s.section}>
        <div className={s.sectionInner}>
          <div className={s.kicker}>How it works</div>
          <h2 className={s.sectionTitle}>
            Search, buy, <em>done.</em>
          </h2>
          <p className={s.sectionLede}>
            Put in your postcode, what you need and how many. You see every supplier who
            can deliver to you or has bales to collect nearby, with the full price. Pay
            online and the supplier gets your order straight away. We hold your money
            until you’ve had your bales, and refund you in full if they don’t come within
            7 days. Nothing near you? Send an enquiry and suppliers will price it.
          </p>
        </div>
      </section>

      <section className={`${s.section} ${s.sectionAlt}`}>
        <div className={s.sectionInner}>
          <div className={s.kicker}>Common questions</div>
          <h2 className={s.sectionTitle}>
            Hay &amp; straw, <em>answered.</em>
          </h2>
          <div className={s.sectionInner} style={{ maxWidth: 760 }}>
            <dl>
              {faqs.map((f) => (
                <div key={f.q} style={{ padding: '18px 0', borderTop: '1px solid var(--rule)' }}>
                  <dt style={{ fontFamily: 'var(--font-display-stack)', fontSize: 19, color: 'var(--jd-green-deep)', marginBottom: 8 }}>
                    {f.q}
                  </dt>
                  <dd style={{ margin: 0, color: 'var(--ink-2)', lineHeight: 1.6 }}>{f.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <NotesTeaser
        service="hay-bales"
        heading={
          <>
            Hay, straw & haylage, <em>explained.</em>
          </>
        }
        lede="Bale types, cut timing and what good forage actually looks like: notes from people who make it."
      />

      <CountyLinks vertical="hay-bales" heading="Find hay & straw in your county" />

      <SiteFooter />
    </div>
  );
}
