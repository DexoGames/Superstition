import { EVENTS, type EventKind } from './types';
import type { Rng } from './rng';

/**
 * Procedural naming. This is the fallback the whole LLM layer degrades to, so it
 * has to stand on its own - with no API key the pantheon still reads well.
 */

const ONSETS = ['b', 'br', 'd', 'dr', 'f', 'g', 'h', 'k', 'kr', 'l', 'm', 'n', 'r', 's', 'sh', 't', 'th', 'v', 'y', 'z', 'ul', 'en', 'ar'];
const NUCLEI = ['a', 'e', 'i', 'o', 'u', 'ae', 'ei', 'ou', 'ia', 'eo'];
const CODAS = ['n', 'l', 'r', 's', 'm', 'th', 'sh', 'k', 'v', '', '', ''];

function syllable(rng: Rng, final: boolean): string {
  const onset = rng.pick(ONSETS);
  const nucleus = rng.pick(NUCLEI);
  const coda = final ? rng.pick(CODAS) : rng.chance(0.4) ? rng.pick(CODAS) : '';
  return onset + nucleus + coda;
}

function word(rng: Rng, syllables: number): string {
  let out = '';
  for (let i = 0; i < syllables; i++) out += syllable(rng, i === syllables - 1);
  return out.charAt(0).toUpperCase() + out.slice(1);
}

export function personName(rng: Rng): string {
  return word(rng, rng.chance(0.55) ? 2 : 3);
}

export function deityName(rng: Rng): string {
  return word(rng, rng.chance(0.5) ? 2 : 3);
}

const EPITHETS: Partial<Record<EventKind, string[]>> = {
  rain:      ['the Giver of Water', 'the Grey Mother', 'Who Opens the Sky'],
  storm:     ['the Loud One', 'Breaker of Quiet', 'the Black Wind'],
  lightning: ['the Fire-Thrower', 'Who Strikes Once', 'the White Hand'],
  sunbeam:   ['the Bright Eye', 'Who Looks Down', 'the Warm Regard'],
  drought:   ['the Withholder', 'the Dry Tongue', 'Who Turns Away'],
  fog:       ['the Veiled', 'Who Hides the Path', 'the Soft Blindness'],
  hail:      ['the Stone-Caster', 'Who Throws Cold', 'the Bruising Hand'],
  rainbow:   ['the Sign-Maker', 'the Coloured Promise', 'Who Speaks Without Words'],
  frost:     ['the Still One', 'Who Numbs the Root', 'the Long Cold'],
  heat:      ['the Burning Patience', 'Who Presses Down', 'the Weight of Noon'],
  quake:     ['the Under-Walker', 'Who Moves Beneath', 'the Deep Shrug'],
  wind:      ['the Restless', 'Who Cannot Sit', 'the Thousand Voices'],
  bounty:    ['the Open Hand', 'the Green Gift', 'Who Feeds Without Asking'],
  blight:    ['the Rotting Word', 'Who Sours the Field', 'the Black Green'],
  fire:      ['the Red Appetite', 'Who Eats the Forest', 'the Hungry Light'],
  death:     ['the Taker', 'Who Counts Us', 'the Last Quiet'],
  birth:     ['the Doubler', 'Who Adds to Us', 'the New Cry'],
  illness:   ['the Slow Hand', 'Who Enters the Body', 'the Weakening'],
};

export function deityEpithet(rng: Rng, domain: EventKind): string {
  const list = EPITHETS[domain];
  if (list) return rng.pick(list);
  return `Lord of ${EVENTS[domain].label}`;
}

const SECT_PATTERNS = [
  (deity: string) => `The Cairn of ${deity}`,
  (deity: string) => `Children of ${deity}`,
  (deity: string) => `The House of ${deity}`,
  (deity: string) => `Those Who Wait on ${deity}`,
  (deity: string) => `The ${deity} Watch`,
  (deity: string) => `Kin of ${deity}`,
];

const SCHISM_ADJECTIVES = [
  'Second', 'Reformed', 'True', 'Quiet', 'Elder', 'Lesser',
  'Stubborn', 'Bitter', 'Older', 'Plain',
];

/**
 * Breakaway sects are named after the god, never after the sect they left -
 * otherwise the prefixes stack up and you end up with the Second Quiet Reformed
 * Cairn of somebody.
 */
export function religionName(
  rng: Rng,
  deity: string,
  isSchism: boolean,
  taken: string[] = [],
): string {
  const free = (name: string) => !taken.some((t) => t.toLowerCase() === name.toLowerCase());

  if (isSchism) {
    const option = rng.shuffled(SCHISM_ADJECTIVES).map((adj) => `The ${adj} ${deity}`).find(free);
    if (option) return option;
  }

  const fresh = rng.shuffled(SECT_PATTERNS).map((pattern) => pattern(deity));
  return fresh.find(free) ?? `The ${rng.pick(SCHISM_ADJECTIVES)} ${deity}`;
}

const RELIGION_COLOURS = [
  '#e0a458', '#8fb3d9', '#c08497', '#7fb069', '#b08bbb',
  '#d98e73', '#69a8a0', '#c9b458', '#9a86c4', '#d47f9c',
];

export function religionColour(index: number): string {
  return RELIGION_COLOURS[index % RELIGION_COLOURS.length];
}
