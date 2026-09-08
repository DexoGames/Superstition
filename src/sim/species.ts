import { perDay } from './time';

/**
 * The Vesk.
 *
 * Not people. Low, six-limbed, plated along the back, and they speak by humming
 * through a resonant plate in the throat - which is why so much of what they do
 * together is tonal, and why a silence held on purpose is a heavy thing.
 *
 * Three facts about their bodies do most of the work in this simulation:
 *
 *  - They cannot make their own salts. They must take **brack** from mineral
 *    seeps in the rock, and there are only a few of those. So a handful of
 *    places on the map are quietly necessary, everybody goes there, and
 *    everybody has strong feelings about them long before anybody has a god.
 *  - They tire. **Vigour** is spent on work and only comes back with sleep, so a
 *    village that is short of food is also a village that cannot build.
 *  - Deprived of brack they lose the thread. They stop working, walk away from
 *    the village, and are usually not seen again - which the others notice, and
 *    explain.
 */

export const SPECIES = {
  name: 'Vesk',
  plural: 'Vesk',
  /** What one of them is, for panel copy. */
  one: 'a Vesk',
  /** A group of them. */
  many: 'the Vesk',
};

/**
 * How fast each need drains over a day, before circumstances are applied.
 *
 * Per *day*, not per tick. A Vesk gets through a little under half a day's water
 * before it starts to press, and about three and a half days of food. Written
 * this way these are numbers you can reason about; written per-tick they were
 * four decimal places nobody could hold in their head, and they silently encoded
 * the length of a day in every one of them.
 */
export const DRAIN_PER_DAY = {
  /**
   * Eased deliberately. A Vesk should be hungry often - hunger is interesting,
   * it makes them credulous and desperate and is half of why doctrine gets made
   * - but it should rarely be the thing that kills them. At the old rates the
   * round trip for a drink cost a third of every waking day, subsistence
   * swallowed the village whole at any decent population, and the interesting
   * part of the simulation never got to happen because everybody was walking to
   * the river.
   */
  food: 0.22,
  water: 0.26,
  brack: 0.04,
  social: 0.22,
  /** Vigour drains with work, not with time; this is only the idle trickle. */
  vigour: 0.05,
};

export const DRAIN = {
  food: perDay(DRAIN_PER_DAY.food),
  water: perDay(DRAIN_PER_DAY.water),
  brack: perDay(DRAIN_PER_DAY.brack),
  social: perDay(DRAIN_PER_DAY.social),
  vigour: perDay(DRAIN_PER_DAY.vigour),
};

/** Sleep is the only thing that gives strength back: a day and a half's worth. */
export const VIGOUR_RECOVERY = perDay(1.5);

/**
 * Work costs strength, but what it costs is a property of the action rather than
 * a table over here keyed by the same names. See `ActionDef.vigour`
 * (`actions.ts:67`) - the cost now lives beside the thing that charges it, and a
 * new action cannot forget to declare one.
 */

/** Below this, they cannot work at all. */
export const SPENT = 0.18;

/** Below this, the brack shortage starts to tell. */
export const BRACK_LOW = 0.28;
/** Below this they lose the thread entirely and walk away. */
export const BRACK_BREAKING = 0.1;
