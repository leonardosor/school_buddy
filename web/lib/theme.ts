/**
 * Shared visual tokens for charts and maps.
 *
 * Magnitude (math proficiency) uses ONE hue, light → dark, so "darker = higher"
 * reads the same on the national map, the county map, school markers, and the
 * income-bracket stacks. Steps come from a validated blue sequential ramp.
 * UI accent (terracotta) is kept off the data scale on purpose: it marks
 * selection, trend lines and interactive affordances, never a value.
 */

export const NO_DATA = '#e4ded3';

/** Map/marker bins for grade-8 math % proficient. [threshold, color] pairs. */
export const MATH_BINS: { min: number; color: string; label: string }[] = [
  { min: 0, color: '#9dc8f7', label: '< 25%' },
  { min: 25, color: '#6aabf1', label: '25–35' },
  { min: 35, color: '#338ced', label: '35–45' },
  { min: 45, color: '#2370cd', label: '45–55' },
  { min: 55, color: '#1757ac', label: '55–65' },
  { min: 65, color: '#0e3d7e', label: '≥ 65%' },
];

/** MapLibre `step` expression tail: thr0, color0, thr1, color1, … */
export const MATH_STEP_EXPR: (number | string)[] = MATH_BINS.flatMap(b => [b.min, b.color]);

export function mathColor(v: number | null | undefined): string {
  if (v == null) return NO_DATA;
  let c = MATH_BINS[0].color;
  for (const b of MATH_BINS) if (v >= b.min) c = b.color;
  return c;
}

/** Ordinal steps for the 4 proficiency bands (lightest still clears 2:1 on paper). */
export const BAND_COLORS = ['#84b9f3', '#338ced', '#1b64be', '#0e3d7e'] as const;

export const SERIES = '#257de0';
export const ACCENT = '#b4441e';
export const SURFACE = '#fffdf9';

/** Plain-language strength for a correlation coefficient. */
export function rStrength(r: number | null | undefined): string {
  if (r == null) return 'Not enough data';
  const a = Math.abs(r);
  const dir = r > 0 ? 'positive' : r < 0 ? 'negative' : '';
  if (a < 0.1) return 'No meaningful link';
  if (a < 0.3) return `Weak ${dir}`;
  if (a < 0.5) return `Moderate ${dir}`;
  if (a < 0.7) return `Strong ${dir}`;
  return `Very strong ${dir}`;
}
