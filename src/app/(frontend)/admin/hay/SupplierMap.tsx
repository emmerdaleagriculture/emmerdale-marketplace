'use client';

import { useEffect, useRef, useState } from 'react';
import type * as Leaflet from 'leaflet';
import m from './supplierMap.module.css';

const MAPBOX_TOKEN = (process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '').trim();
const METRES_PER_MILE = 1609.344;
/** The UK, Scilly to Shetland and out to Fermanagh: the view with no suppliers. */
const UK_BOUNDS: [[number, number], [number, number]] = [
  [49.8, -8.3],
  [60.9, 1.9],
];
const GREEN = '#367c2b';
const GREY = '#8a8f86';
const BROWN = '#9a6b1f';

export type MapSupplier = {
  id: string;
  name: string;
  postcode: string;
  place: string | null;
  lat: number;
  lng: number;
  collect: boolean;
  /** Delivery radius in miles, as the supplier set it (road miles); null when they don't deliver. */
  deliveryMiles: number | null;
  /** On sale now: approved, not paused, at least one active listing. */
  live: boolean;
  /** One line per open listing, e.g. "Hay, small · 1000 at £5.50". */
  listings: string[];
};

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/**
 * Every hay supplier's yard, with what the search would actually reach
 * round it. The shop measures distance as straight line × roadFactor
 * (hay_road_miles) and compares that with the delivery radius, or with
 * collectMaxMiles for collection, so a circle's true straight-line radius is
 * the setting ÷ roadFactor. Anyone not on sale (paused, not approved,
 * nothing listed) is grey, so the colour is what a customer searching today
 * could actually buy from.
 */
export function SupplierMap({
  suppliers,
  roadFactor,
  collectMaxMiles,
}: {
  suppliers: MapSupplier[];
  roadFactor: number;
  collectMaxMiles: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const collectRef = useRef<{ map: Leaflet.Map; layer: Leaflet.FeatureGroup } | null>(null);
  const [showCollect, setShowCollect] = useState(true);
  const showCollectRef = useRef(showCollect);
  showCollectRef.current = showCollect;
  const [failed, setFailed] = useState(false);

  const factor = roadFactor > 0 ? roadFactor : 1;
  const straight = (roadMiles: number) => roadMiles / factor;
  const collectStraight = Math.round(straight(collectMaxMiles));

  useEffect(() => {
    if (!ref.current) return;
    let cancelled = false;
    let map: Leaflet.Map | null = null;

    (async () => {
      let L: typeof Leaflet;
      try {
        L = (await import('leaflet')).default as unknown as typeof Leaflet;
        await import('leaflet/dist/leaflet.css');
      } catch {
        if (!cancelled) setFailed(true);
        return;
      }
      if (cancelled || !ref.current) return;

      map = L.map(ref.current, { zoomSnap: 0.25, scrollWheelZoom: false });
      const tiles = MAPBOX_TOKEN
        ? L.tileLayer(
            `https://api.mapbox.com/styles/v1/mapbox/light-v11/tiles/512/{z}/{x}/{y}@2x?access_token=${MAPBOX_TOKEN}`,
            { attribution: '© Mapbox © OpenStreetMap', tileSize: 512, zoomOffset: -1, maxZoom: 18 },
          )
        : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 18 });
      let sawTile = false;
      tiles.on('load', () => {
        sawTile = true;
      });
      tiles.on('tileerror', () => {
        if (!sawTile && !cancelled) setFailed(true);
      });
      tiles.addTo(map);

      const bounds = L.latLngBounds([]);
      // Collection reach goes on after the first fit (a layer group added
      // before the map has a view throws in Leaflet's renderer) and is sent
      // to the back. Not circle.getBounds() for the fit either: that also
      // needs a view.
      const collectLayer = L.featureGroup();
      const collectMetres = straight(collectMaxMiles) * METRES_PER_MILE;
      for (const s of suppliers) {
        if (!s.collect) continue;
        L.circle([s.lat, s.lng], {
          radius: collectMetres,
          color: s.live ? BROWN : GREY,
          weight: 1,
          dashArray: '2 5',
          fillColor: s.live ? BROWN : GREY,
          fillOpacity: s.live ? 0.04 : 0.02,
          interactive: false,
        }).addTo(collectLayer);
      }
      for (const s of suppliers) {
        if (s.deliveryMiles == null) continue;
        const metres = straight(s.deliveryMiles) * METRES_PER_MILE;
        L.circle([s.lat, s.lng], {
          radius: metres,
          color: s.live ? GREEN : GREY,
          weight: 1.5,
          dashArray: s.live ? undefined : '4 4',
          fillColor: s.live ? GREEN : GREY,
          fillOpacity: s.live ? 0.14 : 0.06,
          interactive: false,
        }).addTo(map);
        bounds.extend(L.latLng(s.lat, s.lng).toBounds(metres * 2));
      }
      for (const s of suppliers) {
        const routes = [
          s.deliveryMiles != null
            ? `delivers ${s.deliveryMiles} road mi (≈${Math.round(straight(s.deliveryMiles))} mi straight)`
            : null,
          s.collect ? 'collect' : null,
        ]
          .filter(Boolean)
          .join(' · ');
        const where = `${escapeHtml(s.postcode)}${s.place ? ` (${escapeHtml(s.place)})` : ''}`;
        L.circleMarker([s.lat, s.lng], {
          radius: 6,
          color: '#fff',
          weight: 1.5,
          fillColor: s.live ? '#17330d' : GREY,
          fillOpacity: 1,
        })
          .bindTooltip(`${escapeHtml(s.name)} · ${escapeHtml(routes)}`)
          .bindPopup(
            `<strong>${escapeHtml(s.name)}</strong>${s.live ? '' : ' <em>(not on sale)</em>'}<br>` +
              `${where}<br>${escapeHtml(routes)}` +
              (s.listings.length ? `<br><br>${s.listings.map(escapeHtml).join('<br>')}` : '<br><br>Nothing listed') +
              `<br><br><a href="/admin/contractors/${encodeURIComponent(s.id)}">Open contractor</a>`,
          )
          .addTo(map);
        bounds.extend([s.lat, s.lng]);
      }

      // Leaflet measures the box when it's created, which can be before the
      // page has laid it out: re-measure, then fit.
      const fit = () => {
        if (!map) return;
        map.invalidateSize();
        if (bounds.isValid()) map.fitBounds(bounds, { padding: [20, 20], maxZoom: 10 });
        else map.fitBounds(UK_BOUNDS);
      };
      fit();
      if (showCollectRef.current) collectLayer.addTo(map).bringToBack();
      collectRef.current = { map, layer: collectLayer };
      requestAnimationFrame(() => {
        if (!cancelled) fit();
      });
    })();

    return () => {
      cancelled = true;
      collectRef.current = null;
      map?.remove();
    };
    // Server data for this page view: initialise once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const c = collectRef.current;
    if (!c) return;
    if (showCollect) c.layer.addTo(c.map).bringToBack();
    else c.layer.remove();
  }, [showCollect]);

  if (failed) return <div className={m.unavailable}>The map couldn&rsquo;t load (the map tiles failed).</div>;
  return (
    <div>
      <label className={m.toggle}>
        <input type="checkbox" checked={showCollect} onChange={(e) => setShowCollect(e.target.checked)} /> Show
        collection reach
      </label>
      <div ref={ref} className={m.map} />
      <p className={m.note}>
        <span className={m.keyLive} /> on sale, solid circle = delivery reach ·{' '}
        <span className={m.keyCollect} /> dotted circle = collection reach, {collectMaxMiles} road miles for every
        supplier · <span className={m.keyOff} /> not on sale (paused, not approved or nothing listed). The shop
        counts road miles as straight line × {factor}, so each circle is drawn at its setting ÷ {factor} (
        {collectMaxMiles} road miles ≈ {collectStraight} miles straight). Click a pin for the supplier.
      </p>
    </div>
  );
}
