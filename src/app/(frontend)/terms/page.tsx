import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { COMPANY_REG_LINE } from '@/lib/site';
import a from '../auth.module.css';
import { Breadcrumb } from '@/components/Breadcrumb';
import l from '../legal.module.css';

export const metadata: Metadata = {
  title: 'Contractor terms',
  description:
    'Contractor terms for the Emmerdale Agriculture network: how jobs reach you, how you price them, and how and when you are paid.',
  alternates: { canonical: '/terms' },
};

export default function TermsPage() {
  return (
    <div className={a.wrap}>
      <SiteHeader />
      <main className={a.main}>
        <article className={l.prose}>
          <Breadcrumb tone="light" items={[{ label: 'Contractor terms' }]} />
          <h1>Contractor terms</h1>
          <p className={l.updated}>Version 2.24, 24 December 2026. {COMPANY_REG_LINE}</p>

          <p>
            These terms cover work you take on through Emmerdale Agriculture. They are
            written in plain English on purpose. If anything is unclear, ask us before
            you price a job. They sit alongside our{' '}
            <Link href="/customer-terms">customer terms</Link> and{' '}
            <Link href="/service-charter">service charter</Link>, which set
            out what we promise the customer on every job you take on.
          </p>

          <h2>1. How this works now</h2>
          <p>
            The customer&rsquo;s contract is with us, not with you. We take the job,
            set the price the customer pays, take their money and hold it, and we are
            responsible to them for the work being done properly. You carry out the
            work for us as an independent contractor.
          </p>
          <p>
            You are not employed by us. You use your own machinery, decide how the work
            is done, and are responsible for your own tax and National Insurance.
          </p>

          <h2>2. Approval, cover and competence</h2>
          <p>
            Registration is free and subject to approval. We check who you are and that
            you are a working contracting business, and we speak to you before any job
            reaches you.
          </p>
          <p>
            Work you carry out for us is covered by our own public liability insurance,
            so <strong>you are not required to hold cover of your own</strong> in order
            to take jobs through us. That cover applies only to work booked through us
            (see clause 8 on working off-platform).
          </p>
          <p>
            We do not ask to see spraying, chainsaw or machinery certificates. What you
            are qualified and ticketed to operate is your responsibility as an
            independent business, and{' '}
            <strong>
              you must not take on work you are not competent and lawfully entitled to
              carry out
            </strong>
            . Where the law requires a certificate for the work (spraying in
            particular), holding it remains your obligation, not ours to verify.
          </p>
          <p>
            We may suspend or remove an account where work falls short or where conduct
            towards a customer is unacceptable.
          </p>

          <h2>3. Being invited, and pricing</h2>
          <p>
            Jobs are sent to approved contractors covering the county. Each invitation
            includes what the customer told us: the work, the acreage (often measured
            from a boundary they drew on a map), the postcode district, access notes,
            gate width and photographs. The full address and contact details come only
            if the job becomes yours.
          </p>
          <p>
            You price it or you pass. There is no obligation to quote and no cost to
            quote. A price you give is <strong>your price</strong> for the job as
            described, and it is valid for the period shown, usually 7 days.
          </p>
          <p>
            <strong>Messages.</strong> You can message the customer from the job page,
            before and after you price. Until the job is yours the customer knows you
            only by a letter (&ldquo;Contractor B&rdquo;), so a message must not contain a
            phone number, email address or website. The page will not send one that
            does. Once the job is yours you can share contact details to arrange the
            work. <strong>Never put your price, or any charge, in a message</strong>, before
            or after the job is yours: the customer&rsquo;s price includes our margin, and
            a change of price or extra work goes through us (clause 5). Messages are kept
            with the job, and we can read them, to help if something goes wrong, and to
            make sure these terms are kept.
          </p>

          <h2>4. What you are paid</h2>
          <p>
            You keep the price you quote. Our margin is added on top and is paid by the
            customer. It is not deducted from you. The customer sees a single price
            that includes both.
          </p>
          <p>
            Our margin is a percentage of your price (currently 15%, or the member rate in
            clause 12), but never less than <strong>£20</strong> or more than{' '}
            <strong>£200</strong> on a price, or <strong>£100</strong> while you are a member. For hay, straw and haylage it is instead{' '}
            <strong>£2 a bale</strong>, on the number of bales you price for (or, if you give a
            single price, the number the customer asked for), with no minimum or maximum. The
            cost of the customer&rsquo;s card payments (currently 1.5% of their total plus 20p on
            each of the two payments) is then added, so it comes out of neither your price nor
            our margin, and the customer&rsquo;s total is rounded up to the next £5. The margin is fixed when
            you send the price, and if your price changes later (after a site visit, or on your
            invoice) it is worked out again on the same basis.
          </p>
          <p>
            The customer pays a deposit to book the job, and the balance falls due when
            the work is done and they confirm it, or automatically{' '}
            <strong>three working days</strong> after you mark it complete, if they
            neither confirm nor raise a problem. The balance is payable by them{' '}
            <strong>on receipt</strong> of our request at that point.
          </p>
          <p>
            You are paid your full quoted price once that balance has cleared and we have
            your invoice (Premium members are paid sooner: clause 12). If the customer&rsquo;s balance fails and cannot be recovered,
            we will tell you and agree what happens next: we will not simply leave it
            outstanding.
          </p>
          <p>
            You do not invoice the customer and must not ask them for payment.
          </p>

          <h2>5. Changes, extras and problems</h2>
          <p>
            <strong>Pricing subject to a site visit.</strong> If you cannot stand behind a
            price without seeing the site, tick &ldquo;I&rsquo;d need to see the site before
            confirming this price&rdquo; when you price the job. The customer books it with the
            usual deposit and you receive their details to arrange the visit. Within 7 days of
            the booking, confirm your price or revise it, with your reason, from your won-jobs
            page; if you do neither, the price you quoted stands. A revised price cannot be
            below what the customer has already paid. If the customer declines a revised
            price the job is cancelled, their deposit is refunded in full, and the visit is
            not paid for. Contact details exchanged before a job is booked must not be used to
            arrange a visit or any work.
          </p>
          <p>
            If the site is materially different from the description, stop and tell us.
            We will re-price it with the customer, and work continues once they have
            accepted the change; the difference is added to their balance. Do not agree extra work directly with the
            customer: it goes through us so it is recorded, insured and covered by these
            terms. If you see more worth doing, propose it from your won-jobs page with
            your price; the customer accepts it there, or not, and it is booked as a job
            of its own with its own deposit.
          </p>
          <p>
            If a customer raises a problem within their three working days, we hold off
            collecting their balance while we deal with it. Where work is incomplete or not to a reasonable
            standard, we will ask you to return and put it right within 7 days at no cost
            to the customer. Where that is not possible, we may refund the customer an
            appropriate part of the price and reduce or withhold payment to you
            accordingly.
          </p>

          <h2>6. Cancellations</h2>
          <p>
            A customer can cancel before work starts. If you have already been booked and
            have incurred a call-out, tell us and we will agree what is owed to you out
            of the deposit we retain. If a customer fails to give access at the
            agreed time, tell us the same day.
          </p>
          <p>
            If you cannot do a job you have taken, tell us as soon as you know so we can
            offer the customer a new date or reassign it. Repeatedly dropping accepted
            work is grounds for removal.
          </p>

          <h2>7. Customer information</h2>
          <p>
            When a job becomes yours we share only what you need to do it: the
            customer&rsquo;s name, contact details, the site address and access details,
            the job description and their photographs. We give the customer your business
            name, contact name, phone number and email address at the same time.
          </p>
          <p>
            You may use those details <strong>solely to carry out that job</strong>. Not
            for marketing, not passed to anyone else, and deleted once the job is
            finished and any query period has passed. You are an independent data
            controller for what you hold.
          </p>

          <h2>8. Working off the platform</h2>
          <p>
            Do not solicit a customer introduced through us for work outside the platform,
            and do not accept work from them off-platform for six months after a job. It
            is not about the fee: off-platform work has no insurance cover from us, no
            record, and no protection for either of you.
          </p>
          <p>
            This clause does not apply to a Premium member (clause 12) for a job they were
            invited to while a member: Premium exists so that you can deal with the customer
            directly. Clause 7 still does, and so does the last sentence above: work you
            agree directly is between you and the customer, and nothing in clauses 4 to 6
            applies to it.
          </p>

          <h2>9. Ratings</h2>
          <p>
            Customers may rate and review work. Reviews are theirs, and we publish them
            with a first name and county. We will not remove a review for being
            unfavourable, but tell us if you believe one is untrue or not about your work.
          </p>

          <h2>10. No guarantee of work</h2>
          <p>
            We do not guarantee any volume of jobs, or that you will win any particular
            job. Customers choose from the prices they are shown.
          </p>

          <h2>11. General</h2>
          <p>
            Either of us can end this arrangement at any time. Jobs already accepted are
            seen through. We may update these terms; the version in force when you
            priced a job applies to that job. They are governed by the law of England and
            Wales.
          </p>
          <p>
            Questions: <a href="mailto:tom@emmerdaleagriculture.com">tom@emmerdaleagriculture.com</a>.
          </p>

          <h2>12. Pro and Premium membership</h2>
          <p>
            Without a membership you can price or message the customer on up to{' '}
            <strong>4 jobs</strong> in each calendar month (UK time), counted together: messaging
            on three jobs and pricing one uses all four. A job counts in the month you first send
            a price, a message or a site-visit suggestion on it; after that, pricing, revising and
            messaging on that job do not count again. You still receive every job you are invited
            to and can pass on them. Pro and Premium members have no limit.
          </p>
          <p>
            Membership is optional. Pro costs <strong>£29 a month</strong> or{' '}
            <strong>£199 a year</strong>; Premium costs <strong>£69 a month</strong> or{' '}
            <strong>£399 a year</strong>, paid by card through Stripe. It renews
            automatically until you cancel. If you joined before 29 November 2026 at the
            earlier monthly price (£20 for Pro, £49 for Premium), you keep that price for as
            long as your membership continues; if it ends and you join again, the price at
            that time applies. You can cancel at any time from your
            dashboard; membership then runs to the end of the period you have paid for,
            and we do not refund part-periods. You can join when you apply: membership then
            starts working once we approve you, and if we do not approve your application
            we cancel the membership and refund what you paid in full. You can move between
            Pro and Premium from your dashboard; the difference is worked out from the day
            you move.
          </p>
          <p>
            <strong>First refusal.</strong> A new job in a county you cover, and within
            reach of your base, goes to members before anyone else. It is held
            for up to <strong>7 days</strong>, or until every member it was sent
            to has priced or passed, whichever comes first; then it goes to other
            contractors as usual. Where we text you the job and the text is delivered,
            not opening it within <strong>2 hours</strong> counts as passing for the
            purpose of the hold (you can still price it). Opening the job and then not
            pricing it, passing or messaging the customer within <strong>6 hours</strong>{' '}
            counts as passing in the same way. If no member has
            priced it or messaged the customer within <strong>24 hours</strong>, it
            goes to other contractors then. Within the hold, where both Premium and Pro
            members are in range, Premium members are sent the job first and Pro members
            follow up to <strong>12 hours</strong> later, or sooner if every Premium member has
            priced or passed; the 24 hours above still run from the start of the hold. Where another contractor already has first refusal in an
            area by separate agreement, that comes first and membership follows it. Repeat
            jobs a customer has asked a named contractor for are not included, and nor are
            hay, straw and haylage jobs, which go to every supplier in reach at once. The
            customer can accept any price at any time, including during the window.
          </p>
          <p>
            <strong>Lower margin.</strong> While you are a member, the margin we add to
            each price you give is <strong>5%</strong> instead of our standard rate
            (currently 15%), within the same £20 minimum and £100 maximum (clause 4; hay,
            straw and haylage stay at £2 a bale). You still keep the price you quote (clause 4); the customer
            simply sees a lower total. The rate is fixed when you send the price.
          </p>
          <p>
            <strong>Premium: lower margin, card costs on us.</strong> While you are a Premium
            member the margin is <strong>3%</strong>, with a minimum of <strong>£25</strong> and
            the same £100 maximum, and we pay the cost of the customer&rsquo;s card payments
            ourselves rather than adding it to their total. Where the margin reaches the £100
            maximum, the card costs are added to the customer&rsquo;s total as in clause 4. Hay,
            straw and haylage stay at £2 a bale, with card costs added.
          </p>
          <p>
            <strong>Premium: the customer&rsquo;s details.</strong> Premium includes everything in
            Pro. In addition, every job you are invited to while a Premium member shows you
            the customer&rsquo;s name, phone number, email address and postcode as soon as you
            open it, before any price is sent. You may contact the customer and agree the work
            and its price with them directly; clause 8 does not apply to that job, and we add
            nothing to what you agree. Work agreed directly is a contract between you and the
            customer alone: we are not party to it, take no deposit or payment for it, and our
            insurance cover, guarantee and payment protection do not apply. You may instead send
            a price through us as usual, at the Premium rate. Clause 7 applies to every detail
            you are shown: use them only for that job, do not pass them on, and delete them
            when it is done. We record which jobs&rsquo; details each member has seen, and may
            end a Premium membership, without refund of the current period, if the details are
            misused. The details stop showing once the customer has accepted another price or
            you have passed on the job. While you are a Premium member we also list your business
            name, the services you offer and, if you give one, your website on our public pages
            for the counties you cover, with a form customers use to write to you alone; you can
            turn the listing off from your dashboard. What a customer sends through it is between
            you and them in the same way.
          </p>
          <p>
            <strong>Premium: expedited payouts.</strong> For other contractors, Pro members
            included, we pay the price in clause 4 once the customer&rsquo;s funds have cleared
            into our bank account. While you are a Premium member, we pay you once the
            customer&rsquo;s balance payment has gone through and we have your invoice, without
            waiting for those funds to reach us, which is typically up to <strong>3 days</strong>{' '}
            sooner. Whether you are a Premium member is judged on the day we pay. Clauses 4 and 5
            still apply, including what happens when the customer raises a problem or their
            balance fails.
          </p>
          <p>
            <strong>Premium: sending VAT returns to HMRC.</strong> Where it is offered to you,
            Books can send your VAT returns to HMRC under Making Tax Digital. You connect it
            yourself with your business&rsquo;s Government Gateway login, and you can disconnect
            at any time. Books is the software you use to send your return: we are not your
            agent or adviser, and we do not send anything to HMRC unless you tell Books to.
            Before a return is sent you are shown its figures and HMRC&rsquo;s declaration; by
            sending it you make that declaration to HMRC yourself, and the return is your
            responsibility. The figures come from what is recorded in your books, so check them,
            and any receipts not yet posted, before you send. Once sent, a return can only be
            corrected by telling HMRC. If Books or HMRC is unavailable you must still send your
            return on time by another means. How we handle the details involved is set out in
            our privacy policy.
          </p>
          <p>
            <strong>Premium: Ask.</strong> Premium includes Ask, which answers questions about
            your books and your work through us from your own records, and can set up changes
            to your books when you ask for them (such as recording an expense or drafting an
            invoice). Nothing is changed in your books until you confirm it, and you should
            check what a change says before you confirm it. Each question, follow-up question
            or request uses one token. You are given 100 tokens when you first use it as a Premium member and
            another 100 every 12 months after that; tokens we give you lapse 12 months after
            they are given. You can buy more in packs at the price shown when you buy. Tokens
            you have bought do not lapse, but tokens of either kind can only be used while you
            are a Premium member. A question that cannot be answered does not use a token.
            Tokens that have been used are not refundable. Answers are produced by an AI
            system from what is recorded in your account, so they can be incomplete or wrong
            where your records are; they are figures and pointers, not tax, legal or financial
            advice, and you should check anything you intend to rely on.
          </p>
          <p>
            Membership does not guarantee any volume of work (clause 10). If your payment
            fails, Stripe will retry; membership lapses if it cannot be collected. We may
            change the price or what membership includes with 30 days&rsquo; notice, and you
            can cancel before the change takes effect.
          </p>

          <h2>The previous job board</h2>
          <p>
            Until now, jobs were posted to a board, every covering contractor could open
            the customer&rsquo;s details, and you agreed a price and invoiced the customer
            directly. That board is being withdrawn. Any job you took through it is
            settled with the customer as before. These terms apply to work invited and
            priced through the new route. If you are mid-job and unsure which applies,{' '}
            <Link href="/account">ask us</Link>.
          </p>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
