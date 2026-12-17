'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { START_COMPLETE_PATH } from './copy';
import { confirmJobAction, saveContactDraftAction, type ConfirmActionState } from './actions';
import type { ParseResult } from '@/lib/jobParse/schema';
import { conditionsFor, hasAnswer, isAreaPriced, quantityFor, visibleChoices } from '@/lib/jobParse/conditions';
import { CANONICAL_SERVICES } from '@/lib/jobParse/services';
import { GATE_WIDTH_OPTIONS } from '@/lib/jobParse/access';
import { areaDiscrepancy } from '@/lib/jobParse/geometry';
import { submitForm } from '@/lib/submitForm';
import { useKeptForm } from '@/lib/keptForm';
import { BoundaryMap, type BoundaryState } from './BoundaryMap';
import { HAY_SERVICE, baleHints, hayShopHref } from '@/lib/hay/handoff';
import { ServiceQuestions } from './ServiceQuestions';
import { trackStep } from '@/components/PageTracker';
import { CoverageHint } from '@/components/CoverageHint';
import { EmailField } from '@/components/forms/EmailField';
import f from '@/components/forms/forms.module.css';
import a from '@/app/(frontend)/auth.module.css';
import s from './start.module.css';

const EMPTY: ConfirmActionState = {};

/**
 * What a customer looking for the job would call it, where our name alone
 * does not say. Display only: the value sent is still the canonical name.
 */
const SERVICE_HINT: Partial<Record<string, string>> = {
  'Paddock sweeping': 'Paddock sweeping (leaves, acorns, sycamore seeds)',
};
const serviceLabel = (name: string) => SERVICE_HINT[name] ?? name;

/**
 * Steps 3–4: the parse result as editable fields, then contact details, one
 * form. The editing is the accuracy mechanism, not a formality — nothing
 * downstream treats unconfirmed parse output as reliable.
 *
 * Service confirmation rules (spec §4): a suggested service is restated in
 * plain English with Yes / Not quite; "not quite" reveals the alternatives
 * plus a describe-it-yourself fallback; an unmatched parse skips straight to
 * the alternatives (we never present a guess the model declined to make);
 * and no choice here ever blocks submission.
 *
 * Area verification (§7): a draggable pin and a boundary drawn on satellite
 * imagery. Drawing is required for area-priced services — but only while the
 * map actually works; any imagery failure lifts the requirement rather than
 * dead-ending the page (§6.4). Stated-vs-drawn discrepancies over the
 * threshold raise a non-blocking flag; both figures are stored regardless.
 */
export function ConfirmStep({
  result,
  intro = true,
  sendLabel = 'Send to local contractors',
  rawText,
}: {
  result: ParseResult;
  /** The customer's words, where the caller has them: a hand-off to the hay
   *  shop reads the bale count and size out of them. */
  rawText?: string;
  /** The "what happens next" line. A caller that already says it — the
   *  repeat-order page, which may send to one contractor first — turns it off. */
  intro?: boolean;
  sendLabel?: string;
}) {
  // Not action={…}: React resets a form after its action, which wiped every
  // answer whenever Send failed. Success swaps the form for the sent card.
  const [state, , pending, kept] = useKeptForm(confirmJobAction, EMPTY);
  const router = useRouter();
  // A service picked on the front page is already the customer's answer, so
  // it is stated ("Fencing it is") rather than put back to them as a guess.
  const [view, setView] = useState<'suggested' | 'accepted' | 'alternatives'>(
    result.service ? (result.service_picked ? 'accepted' : 'suggested') : 'alternatives',
  );
  const [choice, setChoice] = useState<string>(result.service ?? '');
  const [otherOpen, setOtherOpen] = useState(false);
  // The full job list, opened from "Something else" — or shown outright when
  // nothing in the words matched a job.
  const [listOpen, setListOpen] = useState(false);
  const [areaValue, setAreaValue] = useState(result.area_value?.toString() ?? '');
  // Mirrors the postcode box for the coverage line under it; the box itself
  // stays uncontrolled so a resumed draft's value survives like the rest.
  const [postcodeTyped, setPostcodeTyped] = useState(result.postcode ?? '');
  // A repeat order or a resumed draft arrives with its answers already given.
  const [conditionValues, setConditionValues] = useState<Record<string, string>>(() => {
    const keys = new Set(conditionsFor(result.service).map((q) => q.key));
    return Object.fromEntries(
      Object.entries(result.service_attributes ?? {}).filter(([k]) => keys.has(k)),
    );
  });
  const [mapState, setMapState] = useState<BoundaryState | null>(null);

  // Milestones for the journey report: the parse came back, they drew the
  // field, they started on contact details, they finished (or hit an error).
  useEffect(() => {
    trackStep('parsed');
  }, []);
  useEffect(() => {
    // Keyed on the shape, not its figure: a ring that crosses itself has
    // no measurement but was still drawn.
    if (mapState?.boundary) trackStep('map_drawn');
  }, [mapState?.boundary]);
  useEffect(() => {
    if (state.ok) trackStep('sent');
    else if (state.error) trackStep('confirm_error');
  }, [state.ok, state.error]);
  const [mapStatus, setMapStatus] = useState<'pending' | 'ready' | 'unavailable'>('pending');
  const [keepStated, setKeepStated] = useState(false);
  const [gateWidth, setGateWidth] = useState(result.gate_width ?? '');
  // Boundary nudge: pressing Send without a boundary scrolls to the map and
  // asks for one, once. The customer can still send without it.
  const [drawRequest, setDrawRequest] = useState(0);
  const formRef = kept.ref;

  /**
   * Keep whatever contact details are on screen, without waiting for Send.
   *
   * Most people who reach this screen never press it, and until this existed
   * that meant a draft describing real work in a real postcode with nobody's
   * name on it. Reads the live form rather than tracking two more pieces of
   * state, so it always saves exactly what the customer can see.
   *
   * Fire-and-forget on purpose: nothing here is allowed to interrupt someone
   * in the middle of filling in a form.
   */
  const keepContact = () => {
    const form = formRef.current;
    if (!form) return;
    const data = new FormData(form);
    void saveContactDraftAction(
      result.submission_id,
      String(data.get('contact_name') ?? ''),
      String(data.get('contact_email') ?? ''),
    );
  };
  const sendWithoutBoundary = useRef(false);

  /**
   * The Send bar pinned to the foot of a phone screen.
   *
   * On a phone this form is ~5,000px — seven screens — and Send is the last
   * thing on it. In the week to 29 Sept, 20 of the 45 people who typed their
   * name went no further; they spent a median 112s here but reached a median
   * 57% of the page, while every one of the 25 who sent reached 100%. They
   * were never shown the button.
   *
   * So once there is a name and an email — the two things a lead costs — a
   * Send button follows them down the page. It is the same submit button in
   * every way that matters (same form, same nudges for the map and required
   * questions), and it gets out of the way when it would be a nuisance: while
   * the real button is on screen, and while a field has focus, so it never
   * sits over the keyboard or the box being typed in. Phones only (CSS).
   */
  const [contactReady, setContactReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [footVisible, setFootVisible] = useState(false);
  const footRef = useRef<HTMLDivElement>(null);
  const readContact = () => {
    const form = formRef.current;
    if (!form) return;
    const data = new FormData(form);
    const name = String(data.get('contact_name') ?? '').trim();
    const email = String(data.get('contact_email') ?? '').trim();
    setContactReady(name.length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
  };
  useEffect(() => {
    const el = footRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setFootVisible(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const barShown = contactReady && !editing && !footVisible;
  useEffect(() => {
    if (!barShown) return;
    trackStep('send_bar_shown');
    // The feedback tab is fixed to the same corner; this lifts it clear.
    document.body.dataset.sendBar = 'on';
    return () => {
      delete document.body.dataset.sendBar;
    };
  }, [barShown]);
  // A required question (the weeds on a spraying job) asks once, then lets
  // them send regardless — the same bargain as the boundary nudge.
  const [askedFor, setAskedFor] = useState<string | null>(null);
  const requiredAsked = useRef(false);
  // The same bargain for the service itself. A job that goes out as the
  // customer's words alone reads like "3.5acres approx" to the contractor —
  // that Dyfed job drew seven invitations, one question and no prices.
  const serviceAsked = useRef(false);

  // Step changes are state swaps, not navigations — the browser keeps the
  // old scroll position, leaving the customer mid-page. Reset on mount (the
  // confirm step appearing) and again when the success card replaces it.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    if (state.ok || state.error) window.scrollTo({ top: 0 });
  }, [state]);
  // A sent job lands on its own URL so ad platforms can count it. The inline
  // success card below stays as the fallback while the navigation happens.
  useEffect(() => {
    if (state.ok) router.replace(START_COMPLETE_PATH);
  }, [state.ok, router]);

  const missing = (k: string) => result.missing_fields.includes(k);
  const low = (k: string) => (result.parse_confidence[k] ?? 0) < 0.6;
  const fieldClass = (k: string) => (missing(k) || low(k) ? `${f.field} ${s.flagged}` : f.field);

  // Picking hay here (it was a suggestion, not a match) goes to the hay
  // shop, as a matched hay request already did. A job that arrived as hay
  // (a draft resumed, a repeat) stays: only a change of service moves.
  const pickedService = otherOpen ? null : choice || null;
  const arrivedAs = useRef(pickedService);
  useEffect(() => {
    if (pickedService !== HAY_SERVICE || arrivedAs.current === HAY_SERVICE) return;
    trackStep('hay_shop_handoff');
    const answered = Object.fromEntries(Object.entries(conditionValues).filter(([, v]) => v));
    router.push(hayShopHref({ postcode: result.postcode, attrs: { ...baleHints(rawText), ...answered } }));
  }, [pickedService]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state.ok) {
    return (
      <div className={`${a.card} ${s.card}`}>
        <p className={f.success} style={{ fontSize: 16, margin: 0 }}>
          {state.message}
        </p>
      </div>
    );
  }

  const accepted = view === 'accepted';
  // "Change" on a service we named must still offer that service back —
  // a front-page pick arrives with no alternatives, and without this the
  // customer would face a bare text box while still holding the pick.
  const alternatives =
    result.service && !result.service_alternatives.includes(result.service)
      ? [result.service, ...result.service_alternatives]
      : result.service_alternatives;
  // The service the customer currently stands behind — null means "their own
  // words" (stored as unmatched).
  const currentService = otherOpen ? null : choice || null;
  // Only the questions the answers so far leave standing: a capping rail
  // means nothing on post and rail, so it is neither shown nor sent.
  const choices = visibleChoices(currentService, conditionValues);
  const questions = conditionsFor(currentService).filter(
    (q) => q.kind === 'quantity' || choices.includes(q),
  );
  // A flow with its own quantity (fencing's metres) asks it in sequence, in
  // its own unit, in place of the generic area field.
  const quantity = quantityFor(currentService);

  // Metres of fence are not acres: only a ground area has a drawn figure to
  // disagree with.
  const statedAcres = !quantity && Number(areaValue) > 0 ? Number(areaValue) : null;
  const mappedAcres = mapState?.mappedAcres ?? null;
  const showDiscrepancy = !keepStated && areaDiscrepancy(statedAcres, mappedAcres);

  // §7: boundary drawing is expected for area-priced services — while the
  // map is actually usable. An unavailable map never blocks. It is a nudge,
  // not a gate: a disabled Send button reads as "nothing happened" (a live
  // customer reported exactly that), so the first press without a boundary
  // scrolls to the map and asks; the customer can then draw, or send anyway.
  // Only ground has an edge: hay, tractor hire and per-metre work get the pin
  // alone, with no acreage box. An unmatched job keeps both (it may yet be a
  // field) unless every service we suggested for it has no area: "30 small
  // bales of hay" parsed as a suggestion, not a match, still showed "Draw the
  // field edge" until the customer tapped Hay.
  const suggested = !otherOpen && currentService === null ? alternatives : [];
  const canDraw =
    currentService !== null
      ? isAreaPriced(currentService)
      : suggested.length === 0 || suggested.some((x) => isAreaPriced(x));
  const boundaryWanted =
    isAreaPriced(currentService) &&
    mapStatus === 'ready' &&
    result.lat !== null &&
    !mapState?.boundary;
  const nudged = drawRequest > 0 && boundaryWanted;

  const listed = [...CANONICAL_SERVICES].sort((x, y) => x.localeCompare(y));
  const showList = listOpen || alternatives.length === 0;
  // The unit the figure in the box is in: a flow's own (hedge metres), else
  // the generic area field's, which starts from the parsed unit.
  const boxUnit = (service: string | null) => quantityFor(service)?.unit ?? result.area_unit;
  // Switching service keeps the figure only when its unit stays the same:
  // 200 metres of hedge must not become 200 acres of topping, nor the reverse.
  const switchService = (name: string | null) => {
    if (boxUnit(currentService) !== boxUnit(name)) setAreaValue('');
    setChoice(name ?? '');
    setOtherOpen(name === null);
  };
  const pickService = (name: string) => switchService(name);

  return (
    <form
      ref={formRef}
      action={kept.action}
      className={`${a.card} ${s.card}`}
      onInput={readContact}
      onFocus={(e) => setEditing(isTypingField(e.target))}
      onBlur={() => {
        setEditing(false);
        // Autofill fills without an input event in some browsers.
        readContact();
      }}
      onSubmit={(e) => {
        if (view === 'alternatives' && !choice && !otherOpen && !serviceAsked.current) {
          e.preventDefault();
          serviceAsked.current = true;
          setAskedFor('service');
          document
            .getElementById('q-service')
            ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
          return;
        }
        const unanswered = choices.find((q) => q.required && !hasAnswer(q, conditionValues[q.key]));
        if (unanswered && !requiredAsked.current) {
          e.preventDefault();
          requiredAsked.current = true;
          setAskedFor(unanswered.key);
          document
            .getElementById(`q-${unanswered.key}`)
            ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
          return;
        }
        if (boundaryWanted && !sendWithoutBoundary.current) {
          e.preventDefault();
          setDrawRequest((n) => n + 1);
          return;
        }
        kept.onSubmit(e);
      }}
    >
      {/* Tiles come from Mapbox the moment the map mounts — start the TLS
          handshake now. React hoists this into <head>. */}
      {result.lat !== null && <link rel="preconnect" href="https://api.mapbox.com" />}
      {state.error && <p className={f.error}>{state.error}</p>}

      <input type="hidden" name="submission_id" value={result.submission_id} />
      <input type="hidden" name="service_choice" value={otherOpen ? 'other' : choice || 'other'} />
      <input type="hidden" name="service_confirmed" value={accepted ? 'yes' : 'no'} />
      {/* Pin coords are submitted only once the customer has actually touched
          the map — an untouched pin is just the parse-time geocode, and it
          must not override a postcode corrected on this page. */}
      <input type="hidden" name="lat" value={mapState?.lat ?? ''} />
      <input type="hidden" name="lng" value={mapState?.lng ?? ''} />
      {/* The answer to "which is right?" below — the server records that the
          customer chose their own figure over the drawn one. */}
      <input type="hidden" name="area_keep_stated" value={keepStated ? 'yes' : ''} />
      <input
        type="hidden"
        name="boundary"
        value={
          !canDraw
            ? ''
            : mapState?.boundary
              ? JSON.stringify(mapState.boundary)
              : result.boundary
                ? JSON.stringify(result.boundary)
                : ''
        }
      />
      {choices.map(
        (q) =>
          hasAnswer(q, conditionValues[q.key]) && (
            <input
              key={q.key}
              type="hidden"
              name={`condition_${q.key}`}
              value={conditionValues[q.key]}
            />
          ),
      )}

      {/* What happens next, before anything is asked. Both buttons that led
          here said "Get my prices", and this page has no prices on it: of the
          39 visits in the fortnight to 23 Sep that left here without touching
          a field, 22 clicked nothing at all. Prices take contractors time —
          the median first one lands 36 minutes after sending, 13 of 16 inside
          a day — so the page says so rather than letting the button imply
          they are one tap away. */}
      {intro && (
        <p className={s.servicePrompt}>
          <strong>Nearly there.</strong> Check the details and we&rsquo;ll send your job to
          local contractors. Prices usually start arriving within a few hours, and we&rsquo;ll
          email you as they come in.
        </p>
      )}

      {/* ── Contact ──────────────────────────────────────────────────── */}
      {/* First on the form, above even the service and its questions, on
          purpose — and this is the whole point of the ordering. A service
          with its own flow (fencing asks nine things) would otherwise push
          these two inputs back down the page they were rescued from. Of the 27 people who reached this screen in
          the week to 21 Sep 2026, only 8 typed into a contact field — and of
          the 9 who scrolled to the very bottom, where these two inputs used
          to sit below seven optional ones, 7 did. One in eighteen of everyone
          who stopped short did. The form was asking for everything it merely
          wanted before the only thing it actually needs.

          The details below still matter and most people still fill them in;
          they are simply not what a lost lead costs. Capture beats
          completeness (spec §4 step 3). */}
      <div className={a.groupTitle}>How should we reach you?</div>
      {/* Read at the exact step people were abandoning: the heading used to say
          contractors would reach them, which is only true after they accept. */}
      {/* Says that the details are kept before Send, because they are:
          keepContact writes them on blur. Someone who types an email here and
          then leaves will hear from us, and they should learn that from the
          form rather than from the email. It is also the honest reason to
          fill it in early — the job is not lost if they run out of time. */}
      <p className={f.hint}>
        Your details stay with us. A contractor only gets them if you accept their
        price. If you don&rsquo;t finish now, we&rsquo;ll email you a link to pick up
        where you left off.
      </p>

      <div className={a.row2}>
        <label className={f.field}>
          <span className={f.label}>Your name</span>
          <input
            className={f.input}
            type="text"
            name="contact_name"
            required
            autoComplete="name"
            onInput={() => trackStep('contact')}
            onBlur={keepContact}
          />
        </label>
        <EmailField
          name="contact_email"
          required
          hint="Everything about your job comes to this address."
          onBlur={keepContact}
        />
      </div>

      {/* ── The service ──────────────────────────────────────────────── */}
      {view === 'suggested' && result.service && (
        <div className={s.serviceBlock}>
          <p className={s.servicePrompt}>
            Sounds like you need <strong>{result.service}</strong>. Is that right?
          </p>
          <div className={s.serviceButtons}>
            <button
              type="button"
              className={f.btnPrimary}
              onClick={() => {
                setChoice(result.service!);
                setView('accepted');
              }}
            >
              Yes, that&rsquo;s it
            </button>
            <button type="button" className={f.btnGhost} onClick={() => setView('alternatives')}>
              Not quite
            </button>
          </div>
        </div>
      )}

      {accepted && (
        <div className={s.serviceBlock}>
          <p className={s.servicePrompt}>
            <strong>{choice}</strong> it is.{' '}
            <button type="button" className={s.linkButton} onClick={() => setView('alternatives')}>
              Change
            </button>
          </p>
        </div>
      )}

      {view === 'alternatives' && (
        <div className={s.serviceBlock} id="q-service">
          <p className={s.servicePrompt}>
            {alternatives.length ? 'Which of these is closest?' : 'What work do you need?'}
          </p>
          {alternatives.length > 0 && (
            <div className={f.chips}>
              {alternatives.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={choice === name && !otherOpen ? `${f.chip} ${f.chipOn}` : f.chip}
                  onClick={() => {
                    pickService(name);
                    setListOpen(false);
                  }}
                >
                  {serviceLabel(name)}
                </button>
              ))}
              <button
                type="button"
                className={listOpen ? `${f.chip} ${f.chipOn}` : f.chip}
                onClick={() => {
                  setListOpen(true);
                  if (boxUnit(currentService) !== boxUnit(null)) setAreaValue('');
                  setChoice('');
                }}
              >
                Something else
              </button>
            </div>
          )}
          {showList && (
            <label className={f.field}>
              <span className={f.label}>
                {alternatives.length ? 'Pick from the full list' : 'Pick the closest job'}
              </span>
              <select
                className={f.input}
                value={otherOpen ? 'other' : choice}
                onChange={(e) => {
                  if (e.target.value === 'other') {
                    switchService(null);
                  } else {
                    pickService(e.target.value);
                  }
                }}
              >
                <option value="" disabled>
                  Choose…
                </option>
                {listed.map((name) => (
                  <option key={name} value={name}>
                    {serviceLabel(name)}
                  </option>
                ))}
                <option value="other">None of these (I&rsquo;ll describe it)</option>
              </select>
            </label>
          )}
          {askedFor === 'service' && !choice && !otherOpen && (
            <p className={s.discrepancy} role="alert" style={{ margin: '4px 0' }}>
              Pick the closest job so the right contractors can price it, or choose{' '}
              <strong>None of these</strong> and describe it. Or press Send again to send it as it is.
            </p>
          )}
          {otherOpen && (
            <label className={f.field}>
              <span className={f.label}>Describe it in your own words</span>
              <textarea
                className={f.textarea}
                name="service_other_text"
                rows={4}
                maxLength={2000}
                defaultValue={result.service_verbatim}
              />
            </label>
          )}
        </div>
      )}

      {/* ── Condition questions (spec §26a.2) ────────────────────────── */}
      {questions.length > 0 && (
        <div className={s.serviceBlock}>
          <ServiceQuestions
            questions={questions}
            askedFor={askedFor && !choices.some((q) => q.key === askedFor && hasAnswer(q, conditionValues[q.key])) ? askedFor : null}
            values={conditionValues}
            onAnswer={(key, value) => setConditionValues((prev) => ({ ...prev, [key]: value }))}
            quantity={areaValue}
            onQuantity={setAreaValue}
            quantityClassName={fieldClass('area')}
          />
        </div>
      )}

      {/* ── The details ──────────────────────────────────────────────── */}
      <div className={a.groupTitle}>Check the details</div>

      {/* The flow's own quantity question stands in for this one — and work
          not priced by the acre (hay, a hired tractor) has no ground to ask
          about at all. An unmatched job keeps the box: it may yet be acres. */}
      {!quantity && canDraw && (
        <div className={a.row2}>
          <label className={fieldClass('area')}>
            <span className={f.label}>How much ground?</span>
            {/* Never `required`: for an unmatched job (a roof, a barn) there is
                no sensible answer, and a blocked submit is a lost lead — capture
                beats completeness (spec §4 step 3). The flag styling still asks. */}
            <input
              className={f.input}
              type="number"
              name="area_value"
              inputMode="decimal"
              step="any"
              min="0"
              value={areaValue}
              onChange={(e) => setAreaValue(e.target.value)}
            />
          </label>
          <label className={fieldClass('area')}>
            <span className={f.label}>Unit</span>
            <select className={f.input} name="area_unit" defaultValue={result.area_unit ?? 'acres'}>
              <option value="acres">acres</option>
              <option value="hectares">hectares</option>
              <option value="sq_m">square metres</option>
              <option value="linear_m">metres (hedges &amp; ditches)</option>
            </select>
          </label>
        </div>
      )}

      {/* ── Map pin + boundary (spec §7) ─────────────────────────────── */}
      {result.lat !== null && result.lng !== null && (
        <BoundaryMap
          lat={result.lat}
          lng={result.lng}
          onChange={setMapState}
          onStatus={setMapStatus}
          drawRequest={drawRequest}
          canDraw={canDraw}
        />
      )}

      {nudged && (
        <div className={s.discrepancy} role="alert">
          <p className={s.servicePrompt}>
            <strong>One more thing before we send it:</strong> tap the corners of the
            area on the map above, one by one, so contractors can see exactly what
            they&rsquo;re quoting for. Then press <strong>{sendLabel}</strong> again.
          </p>
          <div className={s.serviceButtons}>
            <button
              type="button"
              className={f.btnGhost}
              onClick={() => {
                sendWithoutBoundary.current = true;
                submitForm(formRef.current);
              }}
            >
              I can&rsquo;t draw it, send anyway
            </button>
          </div>
        </div>
      )}

      {showDiscrepancy && (
        <div className={s.discrepancy}>
          <p className={s.servicePrompt}>
            You said <strong>{statedAcres} acres</strong>, but the boundary you drew
            measures about <strong>{mappedAcres} acres</strong>. Which is right?
          </p>
          <div className={s.serviceButtons}>
            <button
              type="button"
              className={f.btnPrimary}
              onClick={() => setAreaValue(String(mappedAcres))}
            >
              Use {mappedAcres} acres
            </button>
            <button type="button" className={f.btnGhost} onClick={() => setKeepStated(true)}>
              Keep {statedAcres}
            </button>
          </div>
        </div>
      )}

      {result.county_candidates.length > 0 && (
        <label className={f.field}>
          <span className={f.label}>Which county?</span>
          <select className={f.input} name="county_id" defaultValue="" required>
            <option value="" disabled>
              Choose…
            </option>
            {result.county_candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <span className={f.hint}>
            {result.county_choice_reason === 'border'
              ? 'That postcode sits on a county border. Tell us which side your land is on.'
              : 'We couldn’t place that from what you gave us, so pick the county your land is in.'}
          </span>
        </label>
      )}
      {/* Nothing placed the land at all — no postcode, no pin — and the one
          other explanation is that it isn't in the UK. Outside the label, so
          the link doesn't also open the select. */}
      {result.county_choice_reason === 'unplaced' && !result.postcode && result.lat == null && (
        <p className={f.hint}>
          Not in the UK? We only cover the UK for now:{' '}
          <Link href="/outside-the-uk?from=/start">tell us where you are</Link> and we’ll let you know
          when we open there.
        </p>
      )}

      <label className={fieldClass('location')}>
        <span className={f.label}>Postcode</span>
        <input
          className={f.input}
          type="text"
          name="postcode"
          autoComplete="postal-code"
          required={missing('location')}
          defaultValue={result.postcode ?? ''}
          onInput={(e) => setPostcodeTyped(e.currentTarget.value)}
        />
        {result.county_name && postcodeTyped.trim().toUpperCase() === (result.postcode ?? '').toUpperCase() && (
          <span className={f.hint}>We make that {result.county_name}.</span>
        )}
        {/* Who the job goes to. Asked for the postcode in the box, so an edit
            answers for the new postcode, not the one they arrived with. */}
        <CoverageHint postcode={postcodeTyped} className={f.hint} />
      </label>

      <div className={a.row2}>
        <label className={fieldClass('urgency')}>
          <span className={f.label}>When&rsquo;s it needed?</span>
          <select
            className={f.input}
            name="urgency"
            required={missing('urgency')}
            defaultValue={result.urgency ?? ''}
          >
            <option value="" disabled>
              Choose…
            </option>
            <option value="asap">As soon as possible</option>
            <option value="within_month">Within the month</option>
            <option value="flexible">I&rsquo;m flexible</option>
            <option value="dated">By a specific date</option>
          </select>
        </label>
        <label className={f.field}>
          <span className={f.label}>Date (if you have one)</span>
          <input
            className={f.input}
            type="date"
            name="target_date"
            defaultValue={result.target_date ?? ''}
          />
        </label>
      </div>

      {/* Gate / access: the contractor's first question is "does the machine
          fit", and a what3words square finds the gate down an unnamed track. */}
      <div className={f.field}>
        <span className={f.label}>How wide is the gate or entrance? (optional)</span>
        <input type="hidden" name="gate_width" value={gateWidth} />
        <div className={f.chips}>
          {GATE_WIDTH_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              className={gateWidth === o.value ? `${f.chip} ${f.chipOn}` : f.chip}
              onClick={() => setGateWidth(gateWidth === o.value ? '' : o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <label className={f.field}>
        <span className={f.label}>what3words for the gate (optional)</span>
        <input
          className={f.input}
          type="text"
          name="gate_w3w"
          inputMode="text"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={60}
          placeholder="e.g. filled.count.soap"
          defaultValue={result.gate_w3w ?? ''}
        />
        <span className={f.hint}>
          The three words for the entrance itself, from the what3words app.
        </span>
      </label>

      <label className={f.field}>
        <span className={f.label}>Getting machinery in (optional)</span>
        <textarea
          className={f.textarea}
          name="access_notes"
          rows={2}
          maxLength={1000}
          placeholder="Gates, narrow lanes, anything a tractor needs to know about"
          defaultValue={result.access_notes}
        />
      </label>

      <label className={f.field}>
        <span className={f.label}>Anything in the way? (optional)</span>
        <textarea
          className={f.textarea}
          name="obstacles"
          rows={2}
          maxLength={1000}
          placeholder="Trees, fences, wet ground, livestock…"
          defaultValue={result.obstacles}
        />
      </label>

      <div className={a.actions} ref={footRef}>
        {boundaryWanted && (
          <p className={f.hint}>
            {nudged
              ? 'Trace round the area on the map above, then press Send again.'
              : 'Tip: tracing round the area on the map means contractors know exactly what they are looking at.'}
          </p>
        )}
        <button className={f.btnYellow} type="submit" disabled={pending}>
          {pending ? 'Sending…' : sendLabel}
        </button>
      </div>

      <div className={`${s.sendBar}${barShown ? ` ${s.sendBarOn}` : ''}`} aria-hidden={!barShown}>
        <button
          className={`${f.btnYellow} ${s.sendBarButton}`}
          type="submit"
          disabled={pending}
          tabIndex={barShown ? 0 : -1}
          onClick={() => trackStep('send_bar_pressed')}
        >
          {pending ? 'Sending…' : sendLabel}
        </button>
        <p className={s.sendBarHint}>You can send now. The details below help contractors price it.</p>
      </div>
    </form>
  );
}

/** A field that raises the on-screen keyboard (or a picker) on a phone. */
function isTypingField(el: EventTarget): boolean {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (!(el instanceof HTMLInputElement)) return false;
  return !['button', 'submit', 'checkbox', 'radio', 'hidden', 'range', 'file'].includes(el.type);
}
