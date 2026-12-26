'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  type CostSnapshot,
  type Rate,
  countiesWithData,
  countyAverages,
  countyRates,
  mapVars,
  pounds,
  range,
  rateBinsInUse,
  rateFill,
  regionRates,
  servicesByJobs,
} from '@/lib/costPerAcre/model';
import css from './costPerAcre.module.css';

/** The id of the server-rendered map wrapper the explorer colours and listens to. */
export const MAP_ID = 'cpa-map';

/**
 * The interactive half of /cost-per-acre: pick a job, the map shades every
 * county with a figure for it; tap (or choose) a county and its figures for
 * every job appear beside the region's for comparison.
 *
 * The map itself is NOT rendered here: it is 120KB of county outlines, and
 * rendering it from a client component would put that in the JavaScript
 * bundle as well as the HTML. So the page renders the map as a server
 * sibling (#cpa-map, see page.tsx), each path painting with
 * `fill: var(--c-<county>)`, and this component reaches it by id: recolouring
 * is a set of CSS variables on that wrapper, a tap is one delegated listener
 * reading `data-county`. The grid is the parent's; this renders its cells.
 * (The outlines still appear in React's streamed payload as well as the
 * DOM, as every server-rendered element does; that is the framework's cost,
 * not this component's.)
 */
export function CostExplorer({
  snapshot,
  servicePaths,
}: {
  snapshot: CostSnapshot;
  /** Service name to its /services page, for the links in the panel. */
  servicePaths: Record<string, string>;
}) {
  const services = useMemo(() => servicesByJobs(snapshot), [snapshot]);
  const counties = useMemo(() => countiesWithData(snapshot), [snapshot]);
  const [serviceId, setServiceId] = useState<number>(services[0]?.serviceId ?? 0);
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  // A tapped county with no figure for anything: named in the caption, not
  // selected (the panel and the select only know counties with figures).
  const [noticed, setNoticed] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const byCounty = useMemo(() => countyAverages(snapshot, serviceId), [snapshot, serviceId]);
  const service = services.find((s) => s.serviceId === serviceId);
  const bins = rateBinsInUse(byCounty);

  // Colour the map (the page set the same variables for the first paint).
  useEffect(() => {
    const el = document.getElementById(MAP_ID);
    if (!el) return;
    el.style.cssText = Object.entries(mapVars(byCounty, selected))
      .map(([k, v]) => `${k}:${v}`)
      .join(';');
  }, [byCounty, selected]);

  // Listen to the map: one delegated handler each for tap and hover.
  useEffect(() => {
    const el = document.getElementById(MAP_ID);
    if (!el) return;
    const countyAt = (e: Event) =>
      (e.target as Element).closest?.('path[data-county]')?.getAttribute('data-county') ?? null;
    const onClick = (e: Event) => {
      const name = countyAt(e);
      if (!name) return;
      if (!counties.includes(name)) {
        setNoticed(name);
        return;
      }
      setNoticed(null);
      setSelected(name);
      // When the panel is off screen (a phone, where it stacks above the
      // map), bring it back.
      const box = panelRef.current?.getBoundingClientRect();
      const panel = panelRef.current;
      if (panel && box && (box.bottom < 120 || box.top > window.innerHeight * 0.8)) {
        panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
    const onOver = (e: Event) => setHovered(countyAt(e));
    const onLeave = () => setHovered(null);
    el.addEventListener('click', onClick);
    el.addEventListener('pointerover', onOver);
    el.addEventListener('pointerleave', onLeave);
    return () => {
      el.removeEventListener('click', onClick);
      el.removeEventListener('pointerover', onOver);
      el.removeEventListener('pointerleave', onLeave);
    };
  }, [counties]);

  const captionFor = (name: string | null) => {
    if (!name) return 'Hover or tap a county.';
    if (!counties.includes(name)) return `${name}: no prices yet.`;
    const r = byCounty[name];
    if (!r) return `${name}: no ${service?.service.toLowerCase() ?? ''} priced here yet.`;
    return `${name}: ${pounds(r.avg)} an acre on average.`;
  };
  const caption = captionFor(hovered ?? noticed ?? selected);

  const selectedRates = selected ? countyRates(snapshot, selected) : [];
  const selectedRegion = selectedRates[0]?.region ?? null;
  const regionComparison = selectedRegion ? regionRates(snapshot, selectedRegion) : [];

  return (
    <>
      <div className={`${css.chips} ${css.areaChips}`} role="group" aria-label="Choose a job">
        {services.map((s) => (
          <button
            key={s.serviceId}
            type="button"
            onClick={() => setServiceId(s.serviceId)}
            aria-pressed={s.serviceId === serviceId}
            className={`${css.chip} ${s.serviceId === serviceId ? css.chipOn : ''}`}
          >
            {s.service}
          </button>
        ))}
      </div>

      <div className={css.areaCaption}>
        <p className={css.caption} aria-live="polite">
          {caption}
        </p>
        {bins.length > 0 && (
          <ul className={css.legend} aria-label="Map key">
            {bins.map((b) => (
              <li key={b.label} className={css.legendItem}>
                <span className={css.swatch} style={{ background: b.fill }} aria-hidden="true" />
                {b.label}
              </li>
            ))}
            <li className={css.legendItem}>
              <span className={css.swatch} style={{ background: rateFill(undefined) }} aria-hidden="true" />
              No figure yet
            </li>
          </ul>
        )}
      </div>

      <div className={`${css.panel} ${css.areaPanel}`} ref={panelRef}>
        <label className={css.panelLabel} htmlFor="cpa-county">
          County
        </label>
        <select
          id="cpa-county"
          className={css.select}
          value={selected ?? ''}
          onChange={(e) => {
            setNoticed(null);
            setSelected(e.target.value || null);
          }}
        >
          <option value="">Pick a county with a figure</option>
          {counties.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        {selected && selectedRates.length > 0 ? (
          <>
            <h3 className={css.panelTitle}>{selected}</h3>
            <p className={css.panelSub}>{selectedRegion}. Average of what customers were quoted, per acre.</p>
            <RateTable rates={selectedRates} servicePaths={servicePaths} />
            {regionComparison.length > 0 && (
              <>
                <h4 className={css.panelH}>Across {selectedRegion}</h4>
                <RateTable rates={regionComparison} servicePaths={servicePaths} />
              </>
            )}
            <Link href="/start" className={css.cta}>
              Get prices for your land
            </Link>
          </>
        ) : service ? (
          <>
            <h3 className={css.panelTitle}>{service.service} across the UK</h3>
            <p className={css.panelSub}>
              {pounds(service.avg)} an acre on average, {pounds(service.median)} typical, across{' '}
              {Object.keys(byCounty).length} {Object.keys(byCounty).length === 1 ? 'county' : 'counties'}.
            </p>
            <p className={css.empty}>
              Tap a shaded county on the map, or choose one above, to see every job priced there.
            </p>
          </>
        ) : (
          <p className={css.empty}>No figures yet.</p>
        )}
      </div>
    </>
  );
}

function RateTable({ rates, servicePaths }: { rates: Rate[]; servicePaths: Record<string, string> }) {
  return (
    <table className={css.table}>
      <thead>
        <tr>
          <th scope="col">Job</th>
          <th scope="col" className={css.num}>
            Average
          </th>
          <th scope="col" className={css.num}>
            Range
          </th>
        </tr>
      </thead>
      <tbody>
        {rates.map((r) => (
          <tr key={`${r.scope}-${r.serviceId}`}>
            <td>{servicePaths[r.service] ? <Link href={servicePaths[r.service]}>{r.service}</Link> : r.service}</td>
            <td className={`${css.num} ${css.avg}`}>{pounds(r.avg)}</td>
            <td className={`${css.num} ${css.muted}`}>{range(r)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
