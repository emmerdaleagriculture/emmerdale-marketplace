import type { Metadata } from 'next';
import Link from 'next/link';
import { FUEL_PRICE, NAAC_FUEL_BASIS, OPERATIONS, SOURCES } from '@/lib/info/costData';
import { ACRES_PER_HA } from '@/lib/info/sprayMaths';
import { InfoHelp } from '../InfoHelp';
import { InfoFrame } from '../InfoFrame';
import { CostTools } from './CostTools';
import { money } from '@/lib/info/costMaths';
import c from '../calc.module.css';

export const metadata: Metadata = {
  title: 'Cost of Production Calculator: Machinery, Fuel and Crop Budgets',
  description:
    'Work out what a field job costs you per acre (fuel, driver, repairs and owning the machine) against contractor rates, and what a crop of hay, silage, wheat, barley, rape, oats, beans or maize costs per tonne.',
  alternates: { canonical: '/info/cost-of-production' },
};

export default function CostOfProductionPage() {
  const rated = OPERATIONS.filter((o) => o.contractor?.value.per === 'ha');
  return (
    <InfoFrame
      slug="cost-of-production"
      crumb="Cost of production"
      eyebrow="Info · Costs"
      title={
        <>
          What it costs to grow, <em>by the acre and the tonne.</em>
        </>
      }
      sub="Cost a job with your own tractor against a contractor, then build a season’s budget for a crop: work, seed, fertiliser, sprays, and what is left."
    >
      <CostTools />

      <InfoHelp title="How it is worked out, and the sources">
        <section className={c.prose}>
          <h2 id="job-sums">A job</h2>
          <p>
            <strong>Work rate</strong> is width × speed × the share of the time actually working, ÷ 10, in hectares an hour. Turning, filling, unblocking
            and the headlands eat the rest of the hour: ASABE puts a drill at about 70%, a plough at 85%, a sprayer at 65%.
          </p>
          <p>
            <strong>Fuel</strong> starts from your tractor. Pick the make and model and the page uses, in this order: the litres an hour you put in;
            what other owners of that tractor report for the same job (the middle figure); or its own fuel line from an independent test report
            (the Nebraska Tractor Test Laboratory’s summaries of its own and OECD tests), read off at the share of its power you choose. The tests
            hold the throttle wide open at every load, so for light work at lower revs they give the most it would burn rather than what it will,
            which is why owners’ figures come first. There is no published test for most compacts under 40 hp; for those, put in your own figure. Without a tractor, the page can use litres a
            hectare measured for the job (the SAC handbook, or Teagasc farm surveys, on farm and contractor-size kit), or ASABE’s sum from PTO power,
            which is fitted to big tractors at full throttle and overstates small ones.
          </p>
          <p>
            <strong>Owning a machine</strong> is what it loses in value, the interest on the money in it, insurance and the shed, and repairs, all
            divided by the hours it works. ASABE’s repair curve rises with the hours, so an old machine costs more an hour to keep going; its resale
            curve comes from auction prices. Both are estimates: the standard itself says repairs are “within 25%” for a typical machine.
          </p>
          <p>
            The hours a year matter more than anything else. A £40,000 machine worked 50 hours a year costs four times as much an hour to own as one
            worked 200. That is the sum behind using a contractor.
          </p>

          <h2 id="margins">A crop</h2>
          <ul>
            <li>
              <strong>Gross margin</strong> is the output less seed, fertiliser, sprays and the other inputs. Like AHDB and the SAC handbook, it leaves out
              the work, so it compares crops rather than farms.
            </li>
            <li>
              <strong>After the work</strong> takes off every operation too, contractor or your own (running costs and, if you put them in, owning the
              machinery).
            </li>
            <li>
              <strong>Cost a tonne</strong> is everything ÷ the yield, after any straw sold is taken off. Rent, your own time and overheads only count if
              you add them as lines.
            </li>
          </ul>
          <p>
            For a crop you feed rather than sell (silage, grazing, maize), the price is what it would cost to buy in. The cost a tonne is the useful figure.
          </p>

          <h2 id="saving">Saving budgets and your own records</h2>
          <p>
            Pro and Premium members can save a budget for each field and year, and download it as a spreadsheet. Signed in, the page also reads your
            own records:
          </p>
          <ul>
            <li>
              <strong>Spray diary:</strong> pick a field and year and the products and doses you recorded go into the budget, with the spraying job
              going out once for each day you sprayed. You put in what each product cost.
            </li>
            <li>
              <strong>Coverage map:</strong> your saved runs give your own hectares an hour for spraying, spreading and drilling. The clock runs while
              the machine is moving, so turning counts and stops to fill do not.
            </li>
            <li>
              <strong>Books:</strong> the last twelve months of farm fuel, seed, fertiliser and sprays, contractors and crop sales, as a check on the
              budgets added up across your fields.
            </li>
          </ul>
          <p>Budgets you have saved stay yours to open if your membership ends.</p>

          <h2 id="contractors">Contractor rates</h2>
          <p>
            These are the NAAC’s 2026 survey of its members: UK averages, including tractor and driver. They assume red diesel at {NAAC_FUEL_BASIS * 100}p a
            litre; it was {Math.round(FUEL_PRICE.value * 100)}p in October 2026, so the budget can add the difference at the litres a hectare the job
            uses. Many contractors charge a fuel surcharge in the same way.
          </p>
          <div className={c.tableWrap}>
            <table className={c.table}>
              <thead>
                <tr>
                  <th scope="col">Job</th>
                  <th scope="col">£ an acre</th>
                  <th scope="col">£ a hectare</th>
                </tr>
              </thead>
              <tbody>
                {rated.map((o) => (
                  <tr key={o.id}>
                    <td>{o.label}</td>
                    <td>{money(o.contractor!.value.price / ACRES_PER_HA)}</td>
                    <td>{money(o.contractor!.value.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Small paddocks cost more an acre than this: most contractors have a minimum charge for turning up. See{' '}
            <Link href="/cost-per-acre">what our customers have paid</Link>.
          </p>

          <h2 id="sources">Sources</h2>
          <ul>
            {Object.values(SOURCES).map((s) => (
              <li key={s.url + s.title}>
                <a href={s.url} rel="noopener">
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
          <p className={c.fine}>
            Read on 29 November 2026. Fertiliser rates are RB209’s general recommendations for the soil and index named on the crop; a FACTS-qualified
            adviser can set them for your own soil. Prices move: put in what you are paying.
          </p>
        </section>
      </InfoHelp>
    </InfoFrame>
  );
}
