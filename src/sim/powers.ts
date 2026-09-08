import { perDay } from './time';
import type { EventKind } from './types';

export type PowerId =
  | 'rain' | 'sunbeam' | 'rainbow' | 'storm' | 'lightning' | 'wind'
  | 'fog' | 'drought' | 'heat' | 'frost' | 'hail' | 'quake'
  | 'bounty' | 'blight';

export interface PowerDef {
  id: PowerId;
  label: string;
  kind: EventKind;
  cost: number;
  radius: number;
  magnitude: number;
  glyph: string;
  /**
   * False for powers that change nothing in the world - no food, no moisture,
   * no damage. They are pure sign, and they are the cheapest things you can do.
   * Meaning something turns out to be a lot less work than doing something.
   */
  material: boolean;
  hint: string;
}

export const POWERS: PowerDef[] = [
  { id: 'sunbeam',   label: 'Sunbeam',   kind: 'sunbeam',   cost:  4, radius:  4, magnitude: 0.7,  glyph: '☀', material: false, hint: 'A shaft of light and nothing else. Pure sign, almost free.' },
  { id: 'rainbow',   label: 'Rainbow',   kind: 'rainbow',   cost:  6, radius:  9, magnitude: 0.9,  glyph: '◜', material: false, hint: 'Changes nothing. Means everything. The strongest omen in the game.' },
  { id: 'rain',      label: 'Rain',      kind: 'rain',      cost: 10, radius:  8, magnitude: 0.7,  glyph: '☔', material: true,  hint: 'Waters the ground and grows food. The answer to most prayers.' },
  { id: 'wind',      label: 'Wind',      kind: 'wind',      cost:  7, radius: 10, magnitude: 0.6,  glyph: '≋', material: true,  hint: 'Scatters people. Mostly an omen with a push behind it.' },
  { id: 'fog',       label: 'Fog',       kind: 'fog',       cost:  8, radius: 11, magnitude: 0.7,  glyph: '░', material: true,  hint: 'Blinds them. Highly ambiguous, so highly interpretable.' },
  { id: 'storm',     label: 'Storm',     kind: 'storm',     cost: 14, radius: 10, magnitude: 0.8,  glyph: '☁', material: true,  hint: 'Rain with menace attached.' },
  { id: 'lightning', label: 'Lightning', kind: 'lightning', cost: 18, radius:  3, magnitude: 1.0,  glyph: '⚡', material: true,  hint: 'Can kill. Nothing else generates belief this fast.' },
  { id: 'hail',      label: 'Hail',      kind: 'hail',      cost: 15, radius:  7, magnitude: 0.8,  glyph: '⁂', material: true,  hint: 'Flattens food and hurts.' },
  { id: 'frost',     label: 'Frost',     kind: 'frost',     cost: 16, radius: 10, magnitude: 0.8,  glyph: '❄', material: true,  hint: 'Kills the crop and chills the bones.' },
  { id: 'heat',      label: 'Heat',      kind: 'heat',      cost: 15, radius: 12, magnitude: 0.7,  glyph: '♨', material: true,  hint: 'A lasting swelter that dries the land out.' },
  { id: 'drought',   label: 'Drought',   kind: 'drought',   cost: 22, radius: 14, magnitude: 0.9,  glyph: '☉', material: true,  hint: 'Withhold water for a long while. Despair is fertile ground.' },
  { id: 'quake',     label: 'Quake',     kind: 'quake',     cost: 26, radius: 12, magnitude: 1.0,  glyph: '≈', material: true,  hint: 'Terrifying and inexplicable. Makes gods out of nothing.' },
  { id: 'bounty',    label: 'Bounty',    kind: 'bounty',    cost: 20, radius:  9, magnitude: 0.9,  glyph: '❀', material: true,  hint: 'The land gives freely. The most convincing reward you have.' },
  { id: 'blight',    label: 'Blight',    kind: 'blight',    cost: 20, radius:  9, magnitude: 0.9,  glyph: '☠', material: true,  hint: 'Rot the fields. Punishment they will feel for days.' },
];

export const POWER_BY_ID: Record<PowerId, PowerDef> = Object.fromEntries(
  POWERS.map((p) => [p.id, p]),
) as Record<PowerId, PowerDef>;

export const MAX_FAVOUR = 100;
/**
 * Per tick, not per second, so fast-forwarding does not hand out free miracles.
 * Slow enough that intervening is a decision: about twenty seconds of world time
 * for a rainbow, a minute or so for a bolt of lightning.
 */
export const FAVOUR_REGEN = perDay(10);
