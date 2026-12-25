import { ViewOnce } from './Track';
import s from './home.module.css';

/**
 * Finding a contractor yourself, against booking one through us.
 *
 * The page's main persuasion block. It replaced an earlier draft built around
 * "your number doesn't get passed round a list" — a jab at lead-generation
 * sites that Nav rejected, because it isn't what landowners actually worry
 * about. What they worry about is someone turning up, getting several prices,
 * the work being done properly, and it being insured.
 *
 * Every promise here has something written behind it: the new date or deposit
 * back is customer terms 9.5, the 24-hour call is the service charter, and
 * putting work right within 7 days is terms 8.3. Before and after photos came
 * out on 2026-12-25: they are no longer taken.
 */

type Row = { bad: string; good: React.ReactNode };

const ROWS: Row[] = [
  {
    bad: 'Trawl and post in multiple Facebook groups hoping for a response, then ask everyone you know in case they know someone.',
    good: (
      <>
        <b>Tell us once.</b> One short form, about a minute, and we take the job
        to the operators for you.
      </>
    ),
  },
  {
    bad: 'They said Tuesday. It’s Friday, nobody’s been and nobody’s rung.',
    good: (
      <>
        <b>Someone who turns up when they say.</b> Your contractor rings within
        24 hours to agree a day. If they can’t make it, you get a new date
        within 7 days or your deposit back.
      </>
    ),
  },
  {
    bad: 'Three calls, one call back, and no idea if the price is fair.',
    good: (
      <>
        <b>Several prices side by side, usually inside 24 hours</b>, with each
        operator’s rating and how far away they are.
      </>
    ),
  },
  {
    bad: 'You have to ask if they’re insured, and take the answer on trust.',
    good: (
      <>
        <b>£5m of public liability cover on every job</b>, carried by us rather
        than left to whoever turns up. You never have the awkward conversation,
        and a claim is ours to handle.
      </>
    ),
  },
  {
    bad: 'Cash on the day, handed over before you’ve walked the field.',
    good: (
      <>
        {/* Was "we hold it until you've seen the work" — under the deposit
            model we hold 15% to book, not the whole price, and the balance is
            charged after sign-off. What survives is the part that is true and
            is the actual reassurance: the contractor is not paid until then. */}
        <b>You pay us, not the contractor.</b> We hold a deposit to book the
        job, and nobody gets paid until you’ve seen the work and said
        you’re happy.
      </>
    ),
  },
  {
    bad: 'If it’s done badly, it’s between you and a bloke with a tractor.',
    good: (
      <>
        <b>If it’s not right, tell us.</b> We get it put right within 7 days at
        no cost to you, or take money off the price.
      </>
    ),
  },
];

const Tick = () => (
  <svg
    className={s.vsBullet}
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="m5 12 5 5L20 7" />
  </svg>
);

export function Comparison() {
  return (
    <section className={s.vs} id="why">
      <div className={s.container}>
        <p className={s.eyebrow}>Why use Emmerdale</p>
        <h2 className={s.sectionH}>Get the job done, without the chasing.</h2>
        <p className={s.lede}>
          Finding a contractor is one thing. Getting one who turns up, does it
          properly and is insured is another.
        </p>

        {/* The main persuasion block — the question worth answering is whether
            reaching it predicts converting. */}
        <ViewOnce event="view_comparison" />

        <div className={s.vsWrap}>
          <div className={s.vsHead}>
            <div className={s.vsHeadBad}>Finding someone yourself</div>
            <div className={s.vsHeadGood}>Through Emmerdale</div>
          </div>

          {ROWS.map((r) => (
            <div className={s.vsRow} key={r.bad}>
              <div className={`${s.vsCell} ${s.vsBad}`}>
                <span>
                  {/* Shown only on narrow screens, where the two columns stack
                      and the header row is hidden. */}
                  <span className={s.vsColLabel}>Yourself</span>
                  <span className={s.vsText}>{r.bad}</span>
                </span>
              </div>
              <div className={`${s.vsCell} ${s.vsGood}`}>
                <Tick />
                <span>
                  <span className={s.vsColLabel}>Emmerdale</span>
                  <span className={s.vsText}>{r.good}</span>
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
