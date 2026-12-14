/**
 * How long a day is, and how everything else is measured against it.
 *
 * Every rate in this simulation used to be a bare per-tick decimal — `0.0022`
 * water drain, `0.004` field growth, a `520` tick rite interval — which meant
 * the tick was load-bearing in about forty places at once and could never be
 * changed. Wanting to *watch* the village rather than skim it made that the
 * first thing in the way.
 *
 * So: the day is the unit. `TICKS_PER_DAY` is the resolution the day is
 * simulated at, and everything else is written as "per day" or "in days" and
 * converted here. Doubling the resolution now costs one number and changes
 * nothing about how the village lives — only how finely you can watch it.
 */

/**
 * The resolution of a day.
 *
 * Was 200, which put a whole day in twenty seconds at normal speed and meant a
 * Vesk crossed a third of the world between meals. At 480 the same day's work
 * happens in the same order at two and a half times the detail: strokes of an
 * axe land separately, a walk across the valley is a walk, and a rite is
 * something you watch begin, gather and end.
 */
export const TICKS_PER_DAY = 480;

/** Days in a year, for the chronicle's reckoning. */
export const DAYS_PER_YEAR = 12;
export const TICKS_PER_YEAR = TICKS_PER_DAY * DAYS_PER_YEAR;

/** A rate given per day, as the per-tick amount to actually apply. */
export const perDay = (amount: number): number => amount / TICKS_PER_DAY;

/** A duration given in days, as a number of ticks. */
export const days = (n: number): number => Math.round(n * TICKS_PER_DAY);

/** A duration given in hours, as ticks. Twelve waking-ish hours to a day here. */
export const hours = (n: number): number => Math.round((n / 24) * TICKS_PER_DAY);

/**
 * A chance expressed as "about once every N days", as a per-tick probability.
 * Reads far better than `0.00035` at the call site, and survives a change of
 * resolution.
 */
export const oncePer = (dayCount: number): number => 1 / (dayCount * TICKS_PER_DAY);

// ------------------------------------------------------------ the shape of a day

/**
 * Where in the day a tick falls, 0 at midnight. The offset starts a new world in
 * the morning rather than in the small hours, so the first thing you see is a
 * village at work.
 */
export const DAY_OFFSET = 0.32;

export function timeOfDay(tick: number): number {
  return (((tick + TICKS_PER_DAY * DAY_OFFSET) % TICKS_PER_DAY) + TICKS_PER_DAY) % TICKS_PER_DAY / TICKS_PER_DAY;
}

export function isNight(tick: number): boolean {
  const t = timeOfDay(tick);
  return t < 0.22 || t > 0.82;
}

/** 0 in the dead of night, 1 at midday. Drives both behaviour and lighting. */
export function daylight(tick: number): number {
  const t = timeOfDay(tick);
  return Math.max(0, Math.min(1, (Math.sin((t - 0.25) * Math.PI * 2) + 1) / 2) ** 0.7);
}

/**
 * The parts a Vesk divides a day into.
 *
 * These replace the old pair of facets, `at_night` and `at_dawn`, which were the
 * only clock anybody had - so no belief could ever be about *dusk*, or about
 * doing something in the heat of midday. A part of the day is now a thing that
 * can be blamed in its own right, and paired with an act ("hunting at dusk").
 */
export type Daypart = 'dawn' | 'morning' | 'midday' | 'afternoon' | 'dusk' | 'night';

export const DAYPARTS: readonly Daypart[] = ['dawn', 'morning', 'midday', 'afternoon', 'dusk', 'night'];

export function daypartOf(tick: number): Daypart {
  const t = timeOfDay(tick);
  if (t < 0.22 || t > 0.82) return 'night';
  if (t < 0.32) return 'dawn';
  if (t < 0.45) return 'morning';
  if (t < 0.58) return 'midday';
  if (t < 0.71) return 'afternoon';
  return 'dusk';
}

/**
 * Which day it is, as a Vesk counts them: from before first light to the small
 * hours, rather than from midnight. "Twice in one day" means between one waking
 * and the next, so the boundary sits in the dead of night when nobody is up -
 * otherwise a hunt at dusk and a hunt an hour after midnight would be two days.
 */
export function dayOf(tick: number): number {
  return Math.floor((tick + TICKS_PER_DAY * (DAY_OFFSET - 0.2)) / TICKS_PER_DAY);
}

// --------------------------------------------------------------------- the moon

/**
 * An eight-day moon. It causes nothing at all, which is exactly why it is here:
 * a calendar is the commonest thing in the world to read meaning into, and a
 * village with no calendar can never come to believe that you must not hunt
 * under the dark moon.
 */
export const MOON_DAYS = 8;

export type MoonPhase = 'new' | 'waxing' | 'full' | 'waning';

/** 0..1 through the lunar cycle; 0 and 1 are the dark moon, 0.5 is full. */
export function moonAt(tick: number): number {
  const d = (tick + TICKS_PER_DAY * DAY_OFFSET) / TICKS_PER_DAY;
  return (((d + 1) % MOON_DAYS) + MOON_DAYS) % MOON_DAYS / MOON_DAYS;
}

/** Two days of each phase. */
export function moonPhase(tick: number): MoonPhase {
  const p = moonAt(tick);
  if (p < 0.125 || p >= 0.875) return 'new';
  if (p < 0.375) return 'waxing';
  if (p < 0.625) return 'full';
  return 'waning';
}
