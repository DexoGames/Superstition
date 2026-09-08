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
