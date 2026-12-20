import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import a from '../auth.module.css';
import h from './how.module.css';

/**
 * How it works, for contractors: from a job landing to the money in their
 * bank, drawn out. Reached from the header menu's "How does it work?" row.
 *
 * Every line here restates /terms (clauses 3–5 and 12) or what the won-jobs
 * page actually asks for (Mark job complete on the website, which needs no photos; the
 * invoice with its "matches my quote" box). If the terms or that flow change,
 * this page changes with them: the fee example uses the free-plan margin and
 * the card-cost formula in sq_gross_pence.
 */

export const metadata: Metadata = {
  title: 'How It Works for Contractors',
  description:
    'From a new job to money in your bank: how pricing, booking, the work, your invoice and payment work for contractors on Emmerdale Agriculture.',
  alternates: { canonical: '/how-it-works' },
};

type Who = 'you' | 'customer' | 'us';

const WHO_LABEL: Record<Who, string> = { you: 'You', customer: 'The customer', us: 'Us' };

type Step = { who: Who; icon: IconName; title: string; body: ReactNode };

const PHASES: { name: string; tagline: string; steps: Step[] }[] = [
  {
    name: 'Win the job',
    tagline: 'Free to price, no obligation to quote',
    steps: [
      {
        who: 'us',
        icon: 'inbox',
        title: 'A job lands for your patch',
        body: 'We check it over and send it to the contractors covering that county for that service, by email, text and the app. It comes with the acreage, the postcode district, access notes and photos.',
      },
      {
        who: 'you',
        icon: 'tag',
        title: 'Price it, or pass',
        body: (
          <>
            Your price is your price for the job as described, and it&rsquo;s what you&rsquo;re paid. Message the
            customer if you need to know more, but keep phone numbers and prices out of messages. On the free plan you
            can price or message 4 jobs a month.
          </>
        ),
      },
      {
        who: 'customer',
        icon: 'card',
        title: 'The customer books you',
        body: 'They accept your price and pay a deposit. The job is yours: it moves to Won jobs with their name, phone number and address.',
      },
    ],
  },
  {
    name: 'Do the job',
    tagline: 'Turn up when you said you would',
    steps: [
      {
        who: 'you',
        icon: 'phone',
        title: 'Ring them within 24 hours',
        body: 'Agree a day with the customer. Their phone number and address are on the job in Won jobs.',
      },
      {
        who: 'you',
        icon: 'tractor',
        title: 'Do the work on the day you agreed',
        body: 'Anything extra goes through us: propose it from Won jobs with your price, never agree it on the gate.',
      },
      {
        who: 'you',
        icon: 'check',
        title: 'Mark the job complete',
        body: 'When you’ve finished, tap Mark job complete on Won jobs. That asks the customer to sign the work off.',
      },
    ],
  },
  {
    name: 'Get paid',
    tagline: 'You never chase a customer for money',
    steps: [
      {
        who: 'customer',
        icon: 'thumb',
        title: 'The customer signs it off',
        body: 'They confirm the work is done. If they neither confirm nor raise a problem, it signs itself off three working days after you marked it complete.',
      },
      {
        who: 'you',
        icon: 'invoice',
        title: 'Send us your invoice',
        body: 'Upload it on Won jobs (a PDF or a photo) and tick that it matches your quote. If it doesn’t, give the figure and what changed and we’ll check it with the customer.',
      },
      {
        who: 'us',
        icon: 'bank',
        title: 'We collect the balance and pay you',
        body: 'We ask the customer for the balance, chase it if we have to, and pay your full price into your bank once their money has cleared. We email you when it’s sent.',
      },
    ],
  },
];

type IconName = 'inbox' | 'tag' | 'card' | 'phone' | 'tractor' | 'check' | 'thumb' | 'invoice' | 'bank' | 'pound';

const ICONS: Record<IconName, ReactNode> = {
  inbox: (
    <>
      <path d="M4 13 6.5 5h11L20 13v6H4z" />
      <path d="M4 13h4.5l1 2h5l1-2H20" />
    </>
  ),
  tag: (
    <>
      <path d="M4 12V5a1 1 0 0 1 1-1h7l8 8-8 8-8-8Z" />
      <path d="M8 8h.01" />
    </>
  ),
  card: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18M7 15h4" />
    </>
  ),
  phone: (
    <path d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5L16 14l4 1.5V19a1 1 0 0 1-1 1C11.3 20 4 12.7 4 5a1 1 0 0 1 1-1Z" />
  ),
  tractor: (
    <>
      <circle cx="7" cy="16" r="3.5" />
      <circle cx="18" cy="17.5" r="2" />
      <path d="M4 12.5V6h6l1.5 5H19v4.5M10.5 16H16M11.5 11 10 6" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.5 2.5 2.5 5-5" />
    </>
  ),
  thumb: (
    <>
      <path d="M7 11v9H4v-9z" />
      <path d="M7 11l4-7c1.5 0 2.5 1 2.2 2.6L12.6 10H19a1.5 1.5 0 0 1 1.5 1.8l-1.3 6.5A2 2 0 0 1 17.2 20H7" />
    </>
  ),
  invoice: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M15 3v4h4M9 12h7M9 16h5" />
    </>
  ),
  bank: (
    <>
      <path d="M3 9 12 4l9 5" />
      <path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" />
    </>
  ),
  pound: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M14.5 8.2A2.6 2.6 0 0 0 10 10v6.5M8.5 13h5M8.5 16.5H15" />
    </>
  ),
};

function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

/** The worked example: £500 on the free plan. (500 + 75 + 0.40) / 0.985 = £584.16, up to £585. */
const EXAMPLE = { price: 500, margin: 75, card: 10, total: 585 };

/** The money, drawn: what the customer pays and the part of it that is yours. */
function MoneyBar() {
  const pct = (n: number) => `${(n / EXAMPLE.total) * 100}%`;
  return (
    <figure className={h.money}>
      <div className={h.moneyRow}>
        <span className={h.moneyLabel}>The customer pays</span>
        <strong className={h.moneyTotal}>£{EXAMPLE.total}</strong>
      </div>
      <div className={h.bar} role="img" aria-label={`£${EXAMPLE.total} split into £${EXAMPLE.price} your price, £${EXAMPLE.margin} our margin, £${EXAMPLE.card} card costs`}>
        <span className={h.barYours} style={{ width: pct(EXAMPLE.price) }}>
          <span className={h.barText}>£{EXAMPLE.price}</span>
        </span>
        <span className={h.barOurs} style={{ width: pct(EXAMPLE.margin) }} />
        <span className={h.barCard} style={{ width: pct(EXAMPLE.card) }} />
      </div>
      <ul className={h.key}>
        <li>
          <i className={h.keyYours} />
          <span>
            <strong>£{EXAMPLE.price} your price.</strong> All of it is paid to you. Nothing comes off.
          </span>
        </li>
        <li>
          <i className={h.keyOurs} />
          <span>
            <strong>£{EXAMPLE.margin} our margin,</strong> added on top: 15% on the free plan, never less than £20 or
            more than £200 (less for members).
          </span>
        </li>
        <li>
          <i className={h.keyCard} />
          <span>
            <strong>£{EXAMPLE.card} card costs,</strong> also on top, with the total rounded up to the next £5.
          </span>
        </li>
      </ul>
      <div className={h.split}>
        <div className={h.splitPart} style={{ flexBasis: '15%' }}>
          <span className={h.splitName}>Deposit</span>
          <span className={h.splitWhen}>when they book</span>
        </div>
        <div className={h.splitPart} style={{ flexBasis: '85%' }}>
          <span className={h.splitName}>Balance</span>
          <span className={h.splitWhen}>once the job&rsquo;s signed off and your invoice is in</span>
        </div>
      </div>
      <figcaption className={h.caption}>
        An example: a £500 price on the free plan. The customer only ever sees the one total.
      </figcaption>
    </figure>
  );
}

/** From marking it complete to the money landing, as a line of stops. */
const TIMELINE: { when: string; what: string; mine?: boolean }[] = [
  { when: 'Day 0', what: 'You mark the job complete', mine: true },
  { when: 'Up to 3 working days', what: 'The customer signs it off, or it signs itself off' },
  { when: 'Then', what: 'You upload your invoice', mine: true },
  { when: 'On receipt', what: 'We ask the customer for the balance' },
  { when: 'Typically 7 days or less', what: 'Their money clears and we pay you' },
];

function Timeline() {
  return (
    <ol className={h.timeline}>
      {TIMELINE.map((t, i) => (
        <li key={i} className={t.mine ? `${h.stop} ${h.stopMine}` : h.stop}>
          <span className={h.stopDot} aria-hidden="true" />
          <span className={h.stopWhen}>{t.when}</span>
          <span className={h.stopWhat}>{t.what}</span>
        </li>
      ))}
    </ol>
  );
}

/** What the contractor has to do to be paid, as a checklist. */
const CHECKLIST: { title: string; body: ReactNode }[] = [
  {
    title: 'Add your bank details',
    body: (
      <>
        Once, from <Link href="/account/bank">Account › Bank details</Link>. It&rsquo;s where every payment goes.
      </>
    ),
  },
  { title: 'Mark the job complete', body: 'On Won jobs, as soon as the work is done. That starts the customer’s sign-off.' },
  {
    title: 'Upload your invoice',
    body: 'On the job in Won jobs, and tick that it matches your quote, or tell us the figure and why.',
  },
];

const DONTS: string[] = [
  'Invoice the customer or ask them for money: the balance is ours to collect.',
  'Ask for the customer’s phone number, email or address, or give them yours, before the job is yours. The same goes for prices in messages.',
  'Agree extra work on the day: propose it from Won jobs so it’s booked, insured and paid.',
];

export default function HowItWorksPage() {
  return (
    <div className={a.wrap}>
      <SiteHeader />
      <main className={a.main}>
        <div className={h.page}>
          <div className={a.eyebrow}>For contractors</div>
          <h1 className={a.title}>
            How it works, <em>from a new job to your bank.</em>
          </h1>
          <p className={a.sub}>
            We find the customers, check the job and handle the money. You price the work, do it, and send us one
            invoice. Here is every step, and the three things you need to do to get paid.
          </p>

          <ul className={h.legend} aria-label="Who does each step">
            {(Object.keys(WHO_LABEL) as Who[]).map((w) => (
              <li key={w} className={`${h.chip} ${h[`chip_${w}`]}`}>
                {WHO_LABEL[w]}
              </li>
            ))}
          </ul>

          {/* The journey: three phases, nine steps, each marked with whose move it is. */}
          <ol className={h.phases}>
            {PHASES.map((p, pi) => (
              <li key={p.name} className={h.phase}>
                <div className={h.phaseHead}>
                  <span className={h.phaseNum}>{pi + 1}</span>
                  <div>
                    <h2 className={h.phaseName}>{p.name}</h2>
                    <p className={h.phaseTag}>{p.tagline}</p>
                  </div>
                </div>
                <ol className={h.steps}>
                  {p.steps.map((s) => (
                    <li key={s.title} className={`${h.step} ${h[`step_${s.who}`]}`}>
                      <span className={h.stepIcon}>
                        <Icon name={s.icon} />
                      </span>
                      <div className={h.stepText}>
                        <span className={`${h.chip} ${h[`chip_${s.who}`]}`}>{WHO_LABEL[s.who]}</span>
                        <h3 className={h.stepTitle}>{s.title}</h3>
                        <p className={h.stepBody}>{s.body}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ol>

          <section className={h.section}>
            <h2 className={h.sectionH}>Where the money goes</h2>
            <p className={h.sectionSub}>
              You keep the price you quote. Our margin and the card costs go on top, and the customer pays them.
            </p>
            <MoneyBar />
          </section>

          <section className={h.section}>
            <h2 className={h.sectionH}>When you&rsquo;re paid</h2>
            <p className={h.sectionSub}>
              The clock starts when you mark the job complete. The yellow stops are yours.
            </p>
            <Timeline />
            <p className={h.premium}>
              <strong>Premium members are paid sooner:</strong> as soon as the customer&rsquo;s balance payment goes
              through, without waiting for it to clear, which is typically up to 3 days earlier.{' '}
              <Link href="/account/membership">See membership</Link>
            </p>
          </section>

          <section className={h.section}>
            <h2 className={h.sectionH}>Your part, to get paid</h2>
            <ol className={h.checklist}>
              {CHECKLIST.map((c, i) => (
                <li key={c.title} className={h.checkItem}>
                  <span className={h.checkNum}>{i + 1}</span>
                  <span>
                    <strong className={h.checkTitle}>{c.title}</strong>
                    <span className={h.checkBody}>{c.body}</span>
                  </span>
                </li>
              ))}
            </ol>
            <div className={h.donts}>
              <h3 className={h.dontsH}>Please don&rsquo;t</h3>
              <ul>
                {DONTS.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
              {/* The paid-only rule (contractor_paid_only): a second refused
                  contact attempt stops a free account pricing or messaging
                  until it holds a paid membership. Jobs still arrive. */}
              <p className={h.dontsRule}>
                <strong>Asking for a customer&rsquo;s details costs you your free account.</strong> Do it twice and
                you can no longer price or message on a free account: you&rsquo;ll still see jobs come in, but you&rsquo;ll
                need a paid membership to use the platform. Advertising is expensive, and it&rsquo;s what brings
                you the work.
              </p>
            </div>
          </section>

          <section className={h.section}>
            <h2 className={h.sectionH}>What we do</h2>
            <ul className={h.ours}>
              <li>
                <Icon name="inbox" size={20} /> Advertise, answer the enquiries and check every job before it reaches you.
              </li>
              <li>
                <Icon name="card" size={20} /> Take a deposit before you start, so nobody books work they don&rsquo;t mean.
              </li>
              <li>
                <Icon name="pound" size={20} /> Collect the balance and chase it if it&rsquo;s late. You never ring a
                customer about money.
              </li>
              <li>
                <Icon name="check" size={20} /> Cover work booked through us with our own public liability insurance.
              </li>
            </ul>
          </section>

          <div className={h.cta}>
            <Link href="/invitations" className={h.ctaMain}>
              Jobs to price
            </Link>
            <Link href="/won" className={h.ctaGhost}>
              Won jobs
            </Link>
            <Link href="/account/bank" className={h.ctaGhost}>
              Bank details
            </Link>
          </div>
          <p className={h.fine}>
            The full detail is in the <Link href="/terms">contractor terms</Link>. If anything here and the terms differ,
            the terms are what count.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
