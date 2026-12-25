'use client';

import { useEffect } from 'react';

/**
 * The landing-page beacon: where people clicked, and how far down they got.
 *
 * Everything is a fraction of the document rather than a pixel, so a phone and
 * a 27-inch monitor land in the same coordinate space. Nothing identifying is
 * collected or sent — the session key exists only so one visitor's ten clicks
 * don't read as ten visitors, and it dies with the tab.
 *
 * Sent with sendBeacon each time the tab is hidden. A beacon survives the
 * navigation a fetch would lose, which is the point: the visits worth
 * measuring are the ones that leave. It used to be sent only the first time,
 * so anyone who looked something up in another tab and came back to finish
 * was lost from then on.
 */

type Event = {
  kind: 'click' | 'depth' | 'step';
  x?: number;
  y?: number;
  depth?: number;
  vw: number;
  dh: number;
  label?: string;
  seconds?: number;
};

/**
 * Milestones a page can report about its own flow — "they pressed Send",
 * "the parse came back", "they drew the field". Clicks and scroll say what a
 * visit looked like; these say how far through the job it got, which for a
 * form paid for by ad clicks is the question.
 *
 * One buffer per tracked page, held at module level so the step components
 * (which mount and unmount as the flow moves) can report into it without
 * owning it. Each milestone is recorded once per visit: the first time it
 * happens is the fact, and a retry is not a second visitor.
 */
type Buffer = { events: Event[]; startedAt: number; seen: Set<string> };
let active: Buffer | null = null;

export function trackStep(label: string): void {
  if (!active || active.seen.has(label)) return;
  active.seen.add(label);
  active.events.push({
    kind: 'step',
    label: label.slice(0, 80),
    seconds: Math.round((Date.now() - active.startedAt) / 1000),
    vw: window.innerWidth,
    dh: Math.max(document.documentElement.scrollHeight, 1),
  });
}

/**
 * Which channel this visit arrived from, read off the address bar.
 *
 * Sent so that the people who typed into the box and left — who never create a
 * submission row, and so are invisible to every other report — can still be
 * counted against the channel that paid for them.
 *
 * The gclid is reduced to a boolean on purpose. It is the one value here that
 * identifies a particular ad click, and this table exists on the promise that
 * it holds nothing identifying. "Was this Google Ads" is the whole question,
 * and a flag answers it.
 */
function attribution(): { utm_source?: string; utm_medium?: string; has_gclid?: boolean } {
  try {
    const q = new URLSearchParams(window.location.search);
    const clip = (v: string | null) => (v && v.trim() ? v.trim().slice(0, 200) : undefined);
    const src = clip(q.get('utm_source'));
    const med = clip(q.get('utm_medium'));
    const gcl = Boolean(q.get('gclid'));
    // Nothing to say is better than a row of empty strings.
    return { ...(src ? { utm_source: src } : {}), ...(med ? { utm_medium: med } : {}), ...(gcl ? { has_gclid: true } : {}) };
  } catch {
    return {};
  }
}

/** A short, stable description of what was clicked — never page text. */
function labelFor(el: Element | null): string | undefined {
  const node = el?.closest('a,button,[role="button"],summary,input,select,textarea');
  if (!node) return undefined;
  const aria = node.getAttribute('aria-label');
  if (aria) return aria.trim().slice(0, 80);
  // The path only: a query string can carry what the visitor typed (the hay
  // shop's links hold their postcode), and that must never reach this table.
  const href = node.getAttribute('href')?.split(/[?#]/)[0];
  if (href) return `${node.tagName.toLowerCase()} ${href}`.slice(0, 80);
  const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
  return (text ? `${node.tagName.toLowerCase()} ${text}` : node.tagName.toLowerCase()).slice(0, 80);
}

/**
 * One key per tab, not per mount. /start unmounts this component while a parse
 * is pending and remounts it if the parse fails, so a fresh key per mount would
 * count one frustrated visitor as two visits and deflate every per-visit figure.
 */
export function sessionKey(): string | null {
  try {
    const existing = sessionStorage.getItem('ea_sk');
    if (existing) return existing;
    const made = Math.random().toString(36).slice(2) + Date.now().toString(36);
    sessionStorage.setItem('ea_sk', made);
    return made;
  } catch {
    return null; // private mode, storage disabled — measure nothing rather than guess
  }
}

export function PageTracker({ path }: { path: string }) {
  useEffect(() => {
    // The admin heat overlay renders these pages in an iframe. Tracking there
    // would let looking at the report manufacture the data it reports — an
    // admin page-load would post a landing view and a 100%-depth visit, since
    // the frame is sized to the whole document.
    if (window.self !== window.top) return;

    // Honour the browser's own do-not-track signals. (prefers-reduced-motion is
    // deliberately NOT used here: it asks for less animation, not less
    // measurement, and gating on it would silently drop the accessibility
    // cohort from the numbers while they still appear in landing_views.)
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean; doNotTrack?: string };
    if (nav.globalPrivacyControl === true || nav.doNotTrack === '1') return;

    const session = sessionKey();
    if (!session) return;

    // The clock starts when the tab first landed, not when this mount
    // happened. The tracker remounts as the flow moves — step 1, the parse
    // skeleton, step 2 — so a per-mount clock would report "saw step 2" at
    // roughly zero seconds every time. Keyed on the tab like the session is.
    // Wall-clock, not performance.now(): that clock restarts on every page
    // load, so a stored value from before a reload would be nonsense against
    // it. Date.now() stored beside the session key means "seconds since this
    // tab first landed", across remounts and reloads alike.
    let startedAt = Date.now();
    try {
      const stored = Number(sessionStorage.getItem('ea_t0'));
      if (stored > 0 && stored <= startedAt) startedAt = stored;
      else sessionStorage.setItem('ea_t0', String(startedAt));
    } catch {
      /* no storage: seconds are since this mount, which is the best we have */
    }
    const buffer: Buffer = { events: [], startedAt, seen: new Set() };
    active = buffer;
    const events = buffer.events;
    let deepestPx = 0;
    let clicks = 0;
    let sentDepth = -1;

    const docHeight = () =>
      Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0, 1);
    const docWidth = () =>
      Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth ?? 0, 1);

    const onClick = (e: MouseEvent) => {
      // Cap clicks only; a handful of milestones must always fit.
      if (clicks >= 30) return;
      clicks += 1;
      events.push({
        kind: 'click',
        // Both fractions of the DOCUMENT: pageX against clientWidth overflows
        // past 1 on anything that scrolls sideways and piles up on the clamp.
        x: Math.min(1, Math.max(0, e.pageX / docWidth())),
        y: Math.min(1, Math.max(0, e.pageY / docHeight())),
        vw: window.innerWidth,
        dh: docHeight(),
        label: labelFor(e.target as Element | null),
      });
    };

    // Record the furthest PIXEL reached and turn it into a fraction at flush
    // time. Latching a ratio early would measure against a shorter document —
    // before late images and fonts land — and since it only ever rises, a
    // visitor who never left the fold could be recorded at 100%.
    const onScroll = () => {
      deepestPx = Math.max(deepestPx, window.scrollY + window.innerHeight);
    };

    const flush = () => {
      const dh = docHeight();
      const depth = Math.round(Math.min(1, Math.max(0, deepestPx / dh)) * 100);
      // Leaving fires both pagehide and visibilitychange: send only what is new.
      if (events.length === 0 && depth <= sentDepth) return;
      sentDepth = Math.max(sentDepth, depth);
      const batch: Event[] = [...events.splice(0), { kind: 'depth', depth, vw: window.innerWidth, dh }];
      try {
        navigator.sendBeacon?.(
          '/api/track',
          new Blob([JSON.stringify({ path, session, events: batch, ...attribution() })], {
            type: 'application/json',
          }),
        );
      } catch {
        /* a lost beacon is a lost statistic, nothing more */
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };

    onScroll();
    window.addEventListener('click', onClick, { passive: true, capture: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    // pagehide is the one that fires reliably on mobile Safari; visibilitychange
    // covers tab switches that never unload.
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('click', onClick, { capture: true } as EventListenerOptions);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
      flush();
      if (active === buffer) active = null;
    };
  }, [path]);

  return null;
}

/**
 * A milestone reported from a server-rendered page: mount it after the
 * <PageTracker> (sibling effects run in order, so the buffer exists by then).
 * A new label on a re-render — "Search again" on the same page — is a new
 * milestone; the same label twice in a visit is still one.
 */
export function TrackStep({ label }: { label: string }) {
  useEffect(() => {
    trackStep(label);
  }, [label]);
  return null;
}
