import s from './home.module.css';

/** stars only where the person actually gave them: on /rate, or in the message quoted. */
type Review = { quote: string; name: string; county: string; job: string; stars?: number };

/**
 * What customers and contractors said, in their own words.
 *
 * Only reviews the customer has agreed to see published go here:
 * contractor_ratings carries no consent flag, so a comment left on /rate is
 * not on its own permission to quote it. Attribution is first name and county,
 * which is what the request email (2026-10-21) offered and nothing more.
 *
 * All three agreed on 2026-10-22. Adrian's two lines are his ratings of
 * N J Green Services, verbatim from contractor_ratings; Robert's and David's
 * came in their email replies.
 *
 * Added 2026-12-16 at Tom's request: Joe's two lines are from his email to us
 * (he also rated the hedge cutting 5 stars on /rate). Charlie is not a
 * customer: he is a South Yorkshire farmer who messaged us after seeing the
 * Facebook page, so he is labelled as that, not with a job.
 *
 * Added 2026-12-24 at Tom's request: Steven is a contractor on the network, not
 * a customer. His line is a public Facebook comment about the app, and the five
 * stars are the ones he typed at the end of it.
 * He agreed to be quoted (confirmed by Tom, 2026-12-24).
 *
 * Added 2026-12-26 at Tom's request: Emma's line is a public Facebook comment,
 * left after trying the hay shop. No stars, because no rating was given.
 */
const REVIEWS: Review[] = [
  {
    quote: 'Saved me a substantial amount of time trying to find a nearby reliable contractor.',
    name: 'Robert',
    county: 'Hampshire',
    job: 'Hedge cutting',
    stars: 5,
  },
  {
    quote: 'Very helpful, knowledgeable and professional.',
    name: 'Adrian',
    county: 'West Sussex',
    job: 'Paddock renovation',
    stars: 5,
  },
  {
    quote: 'Great work, really appreciated.',
    name: 'Adrian',
    county: 'West Sussex',
    job: 'Fertiliser and lime',
    stars: 5,
  },
  {
    quote: 'Quick and easy, thankyou.',
    name: 'David',
    county: 'West Sussex',
    job: 'Harrowing',
  },
  {
    quote: 'Dan is a great man. Your service very handy.',
    name: 'Joe',
    county: 'Hampshire',
    job: 'Hedge cutting',
    stars: 5,
  },
  {
    quote: 'What a good thing you have created.',
    name: 'Charlie',
    county: 'South Yorkshire',
    job: 'Farmer, via Facebook',
  },
  {
    quote:
      "It's a brilliant app, super easy to use with excellent support if you have any questions.",
    name: 'Steven',
    county: 'Dumfries and Galloway',
    job: 'Contractor, via Facebook',
    stars: 5,
  },
  {
    quote: 'What a fantastic concept.',
    name: 'Emma',
    county: 'South Yorkshire',
    job: 'Hay shop, via Facebook',
  },
];

const Stars = ({ n }: { n: number }) => (
  <span className={s.reviewStars} role="img" aria-label={`${n} out of 5 stars`}>
    {'★'.repeat(n)}
  </span>
);

export function Reviews() {
  return (
    <section className={s.reviews} aria-labelledby="reviews-title">
      <div className={s.container}>
        <h2 id="reviews-title" className={s.eyebrow}>
          What people say
        </h2>
        <ul className={s.reviewList}>
          {REVIEWS.map((r) => (
            <li key={r.quote} className={s.review}>
              <figure>
                {r.stars ? <Stars n={r.stars} /> : null}
                <blockquote className={s.reviewQuote}>
                  <p>&ldquo;{r.quote}&rdquo;</p>
                </blockquote>
                <figcaption className={s.reviewBy}>
                  <strong>
                    {r.name}, {r.county}
                  </strong>
                  <span>{r.job}</span>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
