import type { ActivityDef, ActivityId, FacetDef, FacetId } from './types';

/**
 * Everything a person here does.
 *
 * Work, upkeep, sociability and pure fidgeting all sit in one vocabulary,
 * because superstition does not distinguish between them. A belief can attach to
 * chopping wood exactly as readily as to spinning three times, and which one it
 * picks is decided by novelty rather than by category.
 */
export const ACTIVITIES: Record<ActivityId, ActivityDef> = {
  // ---- work
  chop:      { label: 'chop wood',      verb: 'chopped wood',              gerund: 'chopping wood',            glyph: '⑃', social: false, work: true },
  build:     { label: 'build',          verb: 'worked on a house',         gerund: 'building',                 glyph: '⌂', social: true,  work: true },
  sow:       { label: 'sow',            verb: 'sowed a field',             gerund: 'sowing',                   glyph: '⁙', social: true,  work: true },
  tend:      { label: 'tend the field', verb: 'tended the crop',           gerund: 'tending the crop',         glyph: '≑', social: true,  work: true },
  harvest:   { label: 'harvest',        verb: 'took in the harvest',       gerund: 'harvesting',               glyph: '⋔', social: true,  work: true },
  forage:    { label: 'forage',         verb: 'foraged',                   gerund: 'foraging',                 glyph: '❦', social: false, work: true },
  haul:      { label: 'haul',           verb: 'hauled timber back',        gerund: 'hauling timber',           glyph: '≣', social: false, work: true },
  // The uncertain work. A trip out after game or fish may come good or come home
  // empty, and nothing the hunter can see decides which - which is exactly where
  // Malinowski found magic grows.
  hunt:      { label: 'hunt',           verb: 'went out after game',       gerund: 'hunting',                  glyph: '➶', social: false, work: true },
  fish:      { label: 'fish',           verb: 'fished from the shore',     gerund: 'fishing',                  glyph: '⌇', social: false, work: true },

  // ---- upkeep
  eat:       { label: 'eat',            verb: 'ate',                       gerund: 'eating',                   glyph: '◗', social: true,  work: false },
  drink:     { label: 'drink',          verb: 'drank at the water',        gerund: 'drinking',                 glyph: '≈', social: false, work: false },
  rest:      { label: 'rest',           verb: 'slept',                     gerund: 'sleeping',                  glyph: '☾', social: false, work: false },
  firewood:  { label: 'keep a fire',    verb: 'kept the fire in',          gerund: 'keeping a fire',           glyph: '✷', social: true,  work: true },
  lick:      { label: 'take brack',     verb: 'took brack from the seep',  gerund: 'taking brack',             glyph: '◇', social: true,  work: true },
  wash:      { label: 'wash',           verb: 'washed',                    gerund: 'washing',                  glyph: '∿', social: false, work: false },

  // ---- sociability
  talk:      { label: 'talk',           verb: 'talked with someone',       gerund: 'talking',                  glyph: '❞', social: true,  work: false },
  chant:     { label: 'chant',          verb: 'chanted',                   gerund: 'chanting',                 glyph: '♪', social: true,  work: false },
  dance:     { label: 'dance',          verb: 'danced',                    gerund: 'dancing',                  glyph: '✦', social: true,  work: false },
  hum:       { label: 'hum',            verb: 'hummed',                    gerund: 'humming',                  glyph: '♩', social: true,  work: false },
  silence:   { label: 'keep silence',   verb: 'kept a long silence',       gerund: 'keeping silence',          glyph: '·', social: true,  work: false },

  // ---- the small strange things
  kneel:     { label: 'kneel',          verb: 'knelt',                     gerund: 'kneeling',                 glyph: '◡', social: true,  work: false },
  stack:     { label: 'stack stones',   verb: 'stacked stones',            gerund: 'stacking stones',          glyph: '⌸', social: false, work: false },
  offer:     { label: 'leave food out', verb: 'left food on the ground',   gerund: 'leaving food out',         glyph: '◈', social: false, work: false },
  bury:      { label: 'bury a bone',    verb: 'buried a bone',             gerund: 'burying a bone',           glyph: '⌄', social: false, work: false },
  ochre:     { label: 'paint the face', verb: 'painted their face',        gerund: 'painting the face',        glyph: '◍', social: false, work: false },
  spin:      { label: 'spin thrice',    verb: 'spun around three times',   gerund: 'spinning three times',     glyph: '↻', social: false, work: false },
  whistle:   { label: 'whistle',        verb: 'whistled',                  gerund: 'whistling',                glyph: '♬', social: true,  work: false },
  clap:      { label: 'clap thrice',    verb: 'clapped three times',       gerund: 'clapping three times',     glyph: '❉', social: true,  work: false },
  breakstick:{ label: 'break a stick',  verb: 'snapped a stick',           gerund: 'snapping a stick',         glyph: '✂', social: false, work: false },
  touchtree: { label: 'touch a tree',   verb: 'put a palm on a tree',      gerund: 'touching a tree',          glyph: '⑂', social: false, work: false },
  facesun:   { label: 'face the sun',   verb: 'turned to face the sun',    gerund: 'facing the sun',           glyph: '☼', social: true,  work: false },
  backward:  { label: 'walk backward',  verb: 'walked backward a while',   gerund: 'walking backward',         glyph: '↤', social: false, work: false },
  ash:       { label: 'scatter ash',    verb: 'scattered ash',             gerund: 'scattering ash',           glyph: '✳', social: true,  work: false },
};

export const ACTIVITY_IDS = Object.keys(ACTIVITIES) as ActivityId[];

/** The pointless ones. These are what people do when they have nothing to do. */
export const IDLE_ACTIVITIES: ActivityId[] = [
  'kneel', 'stack', 'offer', 'bury', 'ochre', 'spin', 'whistle', 'clap',
  'breakstick', 'touchtree', 'facesun', 'backward', 'ash', 'hum', 'silence',
  'chant', 'dance',
];

/**
 * The circumstances an act can be performed in.
 *
 * These matter more than the act. A villager who has chopped wood every day of
 * their life will never suspect chopping wood - but they have never chopped wood
 * *at night*, and that is a different thing entirely.
 */
export const FACETS: Record<FacetId, FacetDef> = {
  alone:      { label: 'alone',              phrase: 'alone',                     weight: 1.15 },
  in_group:   { label: 'in company',         phrase: 'with others',               weight: 0.85 },
  in_rain:    { label: 'in the rain',        phrase: 'in the rain',               weight: 1.1 },
  in_cold:    { label: 'in the cold',        phrase: 'in the cold',               weight: 1.0 },
  in_heat:    { label: 'in the heat',        phrase: 'in the heat',               weight: 1.0 },
  near_home:  { label: 'by the houses',      phrase: 'by the houses',             weight: 0.8 },
  near_water: { label: 'by the water',       phrase: 'by the water',              weight: 0.95 },
  in_woods:   { label: 'under the trees',    phrase: 'under the trees',           weight: 1.05 },
  high_up:    { label: 'on the high ground', phrase: 'on the high ground',        weight: 1.25 },
  near_crops: { label: 'in the fields',      phrase: 'in the fields',             weight: 0.9 },
  near_holy:  { label: 'at the cairn',       phrase: 'at the cairn',              weight: 1.3 },
  near_closed:{ label: 'by the closed ground', phrase: 'near the closed ground',  weight: 1.45 },
  hungry:     { label: 'hungry',             phrase: 'on an empty stomach',       weight: 1.1 },
};

export const FACET_IDS = Object.keys(FACETS) as FacetId[];

/**
 * How plausible a cause something is, given how often this person has done it.
 *
 * This is the single most important line in the attribution model. Familiarity
 * is exculpatory: the things you do constantly are invisible to you as causes,
 * and suspicion falls on whatever you have hardly ever done.
 */
export function novelty(count: number): number {
  return 1 / (1 + count / 22);
}
