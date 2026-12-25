/**
 * The site's choropleth colours: a light-to-dark brand-green ramp and the
 * neutral for "nothing here". The coverage map and the cost-per-acre map
 * both draw from this so the two never drift apart.
 */
export const MAP_NEUTRAL = '#eceee9';
/** The hay shop's ramp: the brand yellow, deepening to straw. */
export const MAP_YELLOWS = ['#fdf0a3', '#ffde00', '#eab000', '#b57f00'] as const;
export const MAP_GREENS = ['#c3dcad', '#86b267', '#4f8638', '#245018', '#17330d'] as const;
