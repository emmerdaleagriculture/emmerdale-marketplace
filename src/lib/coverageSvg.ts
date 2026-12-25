import { UK_MAP_VIEWBOX } from '@/lib/ukCountyPaths';

const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A county map as a standalone SVG response, cached at the CDN for an hour. */
export function mapSvgResponse(shapes: { d: string; fill: string; title: string }[], label: string) {
  const paths = shapes
    .map(
      (c) =>
        `<path d="${c.d}" fill="${c.fill}" stroke="#fff" stroke-width="1"><title>${esc(c.title)}</title></path>`,
    )
    .join('');

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${UK_MAP_VIEWBOX}" role="img"` +
    ` aria-label="${esc(label)}">${paths}</svg>`;

  return new Response(svg, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
