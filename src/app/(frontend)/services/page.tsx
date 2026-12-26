import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { Breadcrumb } from '@/components/Breadcrumb';
import { HOME_SERVICES } from '@/lib/home/services';
import { SERVICE_PAGES, servicePagePath } from '@/lib/services';
import { FilterList } from '@/components/find/FilterList';
import a from '../auth.module.css';
import css from '@/components/find/find.module.css';

export const metadata: Metadata = {
  title: 'Agricultural Contracting Services',
  description:
    'Every job we price: paddock topping, harrowing, hedge cutting, fencing, forestry, tracks and more. What each involves, when to do it and what moves the price.',
  alternates: { canonical: '/services' },
};

/** The services-table names behind a card, so the search knows them too. */
function cardWords(slug: string): string {
  return SERVICE_PAGES.find((p) => p.card === slug)?.canonical.join(' ') ?? '';
}

/**
 * The index of every service page — the crawlable way in to them, and the
 * page the header's "Services" link now points at.
 */
export default function ServicesIndex() {
  const items = HOME_SERVICES.map((c) => ({ ...c, href: servicePagePath(c.slug) }))
    .filter((c): c is typeof c & { href: string } => c.href !== null)
    .sort((x, y) => x.name.localeCompare(y.name, 'en-GB', { sensitivity: 'base' }));
  return (
    <div className={a.wrap}>
      <SiteHeader />
      <main className={a.main}>
        <div className={a.wide}>
          <Breadcrumb tone="light" items={[{ label: 'Services' }]} />
          <div className={a.eyebrow}>Everything we price</div>
          <h1 className={a.title}>
            Agricultural contracting services: <em>what each job involves.</em>
          </h1>
          <FilterList
            label="What needs doing?"
            placeholder="Search, e.g. topping, hedge, fence"
            items={items.map((c) => ({
              id: c.slug,
              text: `${c.name} ${c.blurb} ${cardWords(c.slug)}`,
              node: (
                <Link href={c.href} className={css.row}>
                  <span>
                    <span className={css.rowName}>{c.name}</span>
                    <span className={css.rowBlurb}>{c.blurb}</span>
                  </span>
                  <span aria-hidden="true">›</span>
                </Link>
              ),
            }))}
            none="No page for that, but we can still get it priced."
            describe={{ label: 'Describe the job', src: 'services' }}
          />
          <p className={a.sub} style={{ marginTop: 28 }}>
            Each page covers what the job involves, when it&rsquo;s best done and what affects the
            price, and gets you prices from contractors covering your area.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
