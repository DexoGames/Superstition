import type { PracticeDef, PracticeId } from './types';

/**
 * The raw material of superstition.
 *
 * These are all things the villagers do anyway - fidgets, chores, small comforts.
 * None of them is religious to begin with. Belief attaches to whichever one
 * happened to precede something dramatic, and `unusualness` biases which one
 * gets picked: a memorable act makes a better explanation than a forgettable one.
 */
export const PRACTICES: Record<PracticeId, PracticeDef> = {
  dance:      { label: 'dance',            phrase: 'danced in a circle',          gerund: 'dancing in a circle',        unusualness: 0.60, glyph: '✦', social: true },
  chant:      { label: 'chant',            phrase: 'chanted a rising note',       gerund: 'chanting a rising note',     unusualness: 0.55, glyph: '♪', social: true },
  clap:       { label: 'clap thrice',      phrase: 'clapped three times',         gerund: 'clapping three times',       unusualness: 0.35, glyph: '❉', social: true },
  stack:      { label: 'stack stones',     phrase: 'stacked a small cairn',       gerund: 'stacking stones',            unusualness: 0.70, glyph: '⌂', social: false },
  offer:      { label: 'leave food',       phrase: 'left food on the ground',     gerund: 'leaving food on the ground', unusualness: 0.75, glyph: '◈', social: false },
  wash:       { label: 'wash',             phrase: 'washed in the water',         gerund: 'washing in the water',       unusualness: 0.30, glyph: '≈', social: false },
  facesun:    { label: 'face the sun',     phrase: 'turned to face the sun',      gerund: 'facing the sun',             unusualness: 0.45, glyph: '☼', social: true },
  backward:   { label: 'walk backward',    phrase: 'walked backward a while',     gerund: 'walking backward',           unusualness: 0.80, glyph: '↤', social: false },
  touchtree:  { label: 'touch a tree',     phrase: 'pressed a palm to a tree',    gerund: 'touching a tree',            unusualness: 0.40, glyph: '⑂', social: false },
  whistle:    { label: 'whistle',          phrase: 'whistled thinly',             gerund: 'whistling',                  unusualness: 0.40, glyph: '♬', social: true },
  bury:       { label: 'bury a bone',      phrase: 'buried a bone',               gerund: 'burying a bone',             unusualness: 0.85, glyph: '⌄', social: false },
  sleepeast:  { label: 'sleep facing east', phrase: 'slept facing east',          gerund: 'sleeping facing east',       unusualness: 0.50, glyph: '☾', social: false },
  ochre:      { label: 'paint the face',   phrase: 'smeared ochre on the face',   gerund: 'painting the face',          unusualness: 0.80, glyph: '◍', social: false },
  silence:    { label: 'keep silence',     phrase: 'held a long silence',         gerund: 'keeping silence',            unusualness: 0.50, glyph: '·', social: true },
  spin:       { label: 'spin thrice',      phrase: 'spun around three times',     gerund: 'spinning three times',       unusualness: 0.75, glyph: '↻', social: false },
  ash:        { label: 'scatter ash',      phrase: 'scattered ash on the wind',   gerund: 'scattering ash',             unusualness: 0.80, glyph: '✳', social: true },
  redberry:   { label: 'eat a red berry',  phrase: 'ate a red berry',             gerund: 'eating a red berry',         unusualness: 0.45, glyph: '●', social: false },
  breakstick: { label: 'break a stick',    phrase: 'snapped a stick in two',      gerund: 'snapping a stick',           unusualness: 0.55, glyph: '✂', social: false },
  kneel:      { label: 'kneel',            phrase: 'knelt on the bare ground',    gerund: 'kneeling on bare ground',    unusualness: 0.50, glyph: '◡', social: true },
  hum:        { label: 'hum',              phrase: 'hummed a low tune',           gerund: 'humming a low tune',         unusualness: 0.30, glyph: '♩', social: true },
};

export const PRACTICE_IDS = Object.keys(PRACTICES) as PracticeId[];
