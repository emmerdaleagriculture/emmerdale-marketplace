-- Our fee is what we keep AFTER card costs (2026-11-29, option 1 of the
-- card-fee review). The £20-£100 (or £2 a bale) from 20261129120000 is now
-- net: the customer price is grossed up so Stripe's 1.5% + 20p on each of
-- the two charges (deposit and balance) comes out of the customer's total,
-- not out of our fee, then rounded up to the next £5 as before.
--
-- Not a separate surcharge (that's not allowed on consumer cards): the card
-- cost is part of the one price the customer sees.
--
-- Constants, mirrored in src/lib/sealedQuotes/money.ts (CARD_RATE,
-- CARD_FIXED_PENCE): 1.5% and 40p (2 × 20p).
--
-- Active prices on jobs still taking prices are repriced, as with the
-- commission change.

create or replace function public.sq_gross_pence(p_contractor_pence integer, p_rate numeric, p_bales integer default null)
 returns numeric
 language sql
 immutable
as $function$
  select (p_contractor_pence + sq_fee_pence(p_contractor_pence, p_rate, p_bales) + 40) / (1 - 0.015);
$function$;

create or replace function public.sq_client_price(p_contractor_pence integer, p_rate numeric, p_bales integer default null)
 returns integer
 language sql
 immutable
as $function$
  select (ceil(sq_gross_pence(p_contractor_pence, p_rate, p_bales) / 500) * 500)::int;
$function$;

CREATE OR REPLACE FUNCTION public.sq_publish_quote(p_quote_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cq contractor_quotes%rowtype;
  v_js job_submissions%rowtype;
  v_rate numeric;
  v_label text;
  v_ct contractors%rowtype;
  v_premium boolean;
  v_bales int;
  v_client int;
  v_ratio numeric;
begin
  select * into v_cq from contractor_quotes where id = p_quote_id;
  select * into v_js from job_submissions where id = v_cq.submission_id;
  select * into v_ct from contractors where id = v_cq.contractor_id;
  -- The job's own rate: assigned on its first price (a split-test arm, or
  -- the standing rate), and the same for every price on the job after.
  v_rate := sq_job_markup_rate(v_cq.submission_id);
  -- Premium members pay the premium rate on every price, whatever the job's.
  v_premium := contractor_is_premium(v_cq.contractor_id);
  if v_premium then
    v_rate := least(v_rate, app_config_num('sq_premium_markup_rate', 0.05));
  end if;

  -- Hay, straw and haylage: £2 a bale, from the contractor's own count when
  -- they priced per bale, else the bales the customer asked for (20261129).
  if v_js.service_id = 16 then
    v_bales := case when v_cq.unit_label ilike '%bale%' and v_cq.unit_quantity > 0
                    then ceil(v_cq.unit_quantity)::int end;
    if v_bales is null and coalesce(v_js.service_attributes->>'bale_count', '') ~ '^[0-9]{1,6}$' then
      v_bales := nullif((v_js.service_attributes->>'bale_count')::int, 0);
    end if;
  end if;
  v_client := sq_client_price(v_cq.contractor_price_pence, v_rate, v_bales);
  -- A rate quote's rate and minimum carry the same proportion as the total.
  v_ratio := sq_gross_pence(v_cq.contractor_price_pence, v_rate, v_bales)
             / v_cq.contractor_price_pence::numeric;

  -- Stable label, shared with the message thread: a contractor who asked the
  -- customer a question before pricing already has one (20260925140000).
  v_label := sq_invitation_label(v_cq.invitation_id);

  insert into client_quotes (
    submission_id, contractor_quote_id, contractor_id,
    client_price_pence, markup_rate, premium,
    client_rate_value_pence, client_rate_minimum_pence,
    contractor_display_label, contractor_rating_avg, contractor_rating_count,
    distance_miles, site_visit_required, valid_until, price_basis,
    contractor_note, unit_label, unit_quantity, fee_bales
  )
  select
    v_cq.submission_id, v_cq.id, v_cq.contractor_id,
    v_client, v_rate, v_premium,
    -- Rate quotes: the rate itself is marked up to the penny (ceil); the
    -- headline indicative total above gets the full ceil-to-£5 treatment.
    case when v_cq.rate_value_pence is not null
         then ceil(v_cq.rate_value_pence * v_ratio)::int end,
    case when v_cq.rate_minimum_pence is not null
         then ceil(v_cq.rate_minimum_pence * v_ratio)::int end,
    v_label, v_ct.rating_avg, v_ct.rating_count,
    i.distance_miles, v_cq.site_visit_required, v_cq.valid_until, v_cq.price_basis,
    v_cq.note_to_client,
    -- Carried so the customer sees "£12 per bale × 20", not a bare total with
    -- no way to tell how it was arrived at.
    v_cq.unit_label, v_cq.unit_quantity, v_bales
  from job_invitations i where i.id = v_cq.invitation_id;

  update job_invitations set status = 'priced' where id = v_cq.invitation_id;

  perform log_job_event(v_cq.submission_id, 'quote_received', null, null, 'contractor',
    v_cq.contractor_id, null,
    jsonb_build_object('quote_id', v_cq.id,
      'client_price_pence', v_client));

  -- First price → quotes_receiving + immediate client email (§16a.1).
  -- The note deliberately does NOT go in this email: email cannot be
  -- retracted and toHtml() linkifies anything that looks like a URL.
  if v_js.status = 'distributed' then
    update job_submissions set status = 'quotes_receiving', quotes_notified_at = now()
     where id = v_js.id;
    perform log_job_event(v_js.id, 'status_change', 'distributed', 'quotes_receiving',
      'system', null, null, '{}');
    insert into pending_emails (kind, to_email, payload)
    values ('sq_first_quote', v_js.contact_email, jsonb_build_object(
      'client_token', v_js.client_token,
      'service', sq_service_label(v_js.service_id, v_js.service_verbatim),
      'client_price_pence', v_client,
      'contractor_label', v_label,
      'price_basis', v_cq.price_basis,
      'contact_name', v_js.contact_name,
      'sole_offer', v_js.first_refusal and not v_js.premium_window
                    and v_js.market_opens_at is not null
                    and v_js.preferred_contractor_id = v_cq.contractor_id));
  end if;
end;
$function$;


do $reprice$
declare
  r record;
  v_new int;
  v_ratio numeric;
  n int := 0;
begin
  for r in
    select cl.id, cl.submission_id, cl.client_price_pence, cl.markup_rate, cl.fee_bales,
           cq.contractor_price_pence, cq.rate_value_pence, cq.rate_minimum_pence
      from client_quotes cl
      join contractor_quotes cq on cq.id = cl.contractor_quote_id
      join job_submissions js on js.id = cl.submission_id
     where cl.status = 'active'
       and js.status in ('distributed', 'quotes_receiving')
     for update of cl
  loop
    v_new := sq_client_price(r.contractor_price_pence, r.markup_rate, r.fee_bales);
    v_ratio := sq_gross_pence(r.contractor_price_pence, r.markup_rate, r.fee_bales) / r.contractor_price_pence::numeric;
    update client_quotes
       set client_price_pence = v_new,
           client_rate_value_pence = case when r.rate_value_pence is not null then ceil(r.rate_value_pence * v_ratio)::int end,
           client_rate_minimum_pence = case when r.rate_minimum_pence is not null then ceil(r.rate_minimum_pence * v_ratio)::int end
     where id = r.id;
    if v_new <> r.client_price_pence then
      perform log_job_event(r.submission_id, 'price_repriced', null, null, 'system', null,
        'card costs added on top of our fee',
        jsonb_build_object('client_quote_id', r.id, 'old_client_pence', r.client_price_pence, 'new_client_pence', v_new));
      n := n + 1;
    end if;
  end loop;
  raise notice 'repriced % active prices', n;
end
$reprice$;
