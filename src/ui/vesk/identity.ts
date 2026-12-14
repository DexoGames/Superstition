/**
 * Who a Vesk is, to look at.
 *
 * Seeded from their id, so the same individual has the same plates on the map,
 * in the roster and in the inspector, for life. Following one person through a
 * crowd while an idea passes between them is most of the game, and that is
 * impossible if everyone wears the same colours.
 *
 * The palettes are chosen, not generated: a random hue on a dark island is far
 * more likely to look cheap than alive. Plates contrast with hide; bellies are
 * pale, the way a lot of real animals are.
 */

export type RGBA = readonly [number, number, number, number];

export interface Palette {
  plate: string;
  plateDark: string;
  hide: string;
  hideDark: string;
  belly: string;
}

export type Mark = 'none' | 'tips' | 'spots' | 'band';

export interface Identity {
  palette: Palette;
  mark: Mark;
  /** Which plate carries the band, when the mark is a band. */
  bandAt: number;
}

const PALETTES: Palette[] = [
  { plate: '#c9a35a', plateDark: '#7f6131', hide: '#7c8a5a', hideDark: '#4d5838', belly: '#d8cfa6' },
  { plate: '#93a7b4', plateDark: '#566874', hide: '#a08a6c', hideDark: '#665543', belly: '#d6ccb4' },
  { plate: '#b8704e', plateDark: '#743f2b', hide: '#8b8f6a', hideDark: '#575a42', belly: '#d9cfae' },
  { plate: '#d9d0b6', plateDark: '#958c72', hide: '#6f7f72', hideDark: '#46524b', belly: '#e3dcc4' },
  { plate: '#86a266', plateDark: '#4e663a', hide: '#9a7f62', hideDark: '#64503d', belly: '#d6c9a4' },
  { plate: '#a891b4', plateDark: '#655570', hide: '#8a8a70', hideDark: '#585846', belly: '#dad2bd' },
  { plate: '#73938f', plateDark: '#455d5b', hide: '#a48f70', hideDark: '#6e5e48', belly: '#ddd2b6' },
  { plate: '#c88d3e', plateDark: '#825626', hide: '#76705e', hideDark: '#4b463a', belly: '#d8cba8' },
];

const MARKS: Mark[] = ['none', 'tips', 'spots', 'band'];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const CACHE = new Map<string, Identity>();

export function identityOf(id: string): Identity {
  const found = CACHE.get(id);
  if (found) return found;
  const h = hash(id);
  const made: Identity = {
    palette: PALETTES[h % PALETTES.length],
    mark: MARKS[(h >>> 4) % MARKS.length],
    bandAt: 1 + ((h >>> 8) % 3),
  };
  CACHE.set(id, made);
  return made;
}

// ------------------------------------------------------------------ colour

const PARSED = new Map<string, [number, number, number]>();

function parse(hex: string): [number, number, number] {
  const found = PARSED.get(hex);
  if (found) return found;
  const n = parseInt(hex.slice(1), 16);
  const rgb: [number, number, number] = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  PARSED.set(hex, rgb);
  return rgb;
}

/**
 * How a colour is seen right now: in the light there is, and through how well
 * its owner is. Night cools and dims; illness greys.
 */
export interface Seeing {
  /** 0 dark .. 1 midday. */
  light: number;
  /** 0 grey .. 1 full colour. */
  vivid: number;
}

export function seen(hex: string, s: Seeing, alpha = 1): RGBA {
  const [r, g, b] = parse(hex);
  const grey = (r + g + b) / 3;
  const k = 0.5 + 0.5 * s.light;
  const cool = (1 - s.light) * 0.08;
  const mix = (c: number) => c * s.vivid + grey * (1 - s.vivid);
  return [mix(r) * k, mix(g) * k + cool * 0.4, mix(b) * k + cool, alpha];
}

export const lighten = (c: RGBA, k: number): RGBA => [
  c[0] + (1 - c[0]) * k,
  c[1] + (1 - c[1]) * k,
  c[2] + (1 - c[2]) * k,
  c[3],
];

export const withAlpha = (c: RGBA, a: number): RGBA => [c[0], c[1], c[2], a];
