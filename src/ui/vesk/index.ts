import { bearingOf, poseFor } from '../Figure';
import type { ActivityId, Agent } from '../../sim/types';
import { identityOf, type Seeing } from './identity';
import { buildRig, type ToolKind } from './rig';
import type { Sink } from './sink';
import { paintVesk, type VeskStyle } from './styles';

export type { VeskStyle } from './styles';
export { painterSink, canvasSink } from './sink';
export { identityOf } from './identity';

/**
 * How every Vesk in the game is drawn. The figure lab (?lab) shows all three;
 * changing this line is the whole of switching.
 */
export const VESK_STYLE: VeskStyle = 'crisp';

const TOOL: Partial<Record<ActivityId, ToolKind>> = {
  chop: 'axe',
  build: 'mallet',
  firewood: 'axe',
  harvest: 'stick',
  sow: 'stick',
  tend: 'stick',
  forage: 'stick',
  hunt: 'spear',
  fish: 'rod',
};

const HUMMED: ReadonlySet<ActivityId> = new Set<ActivityId>(['hum', 'chant', 'whistle']);

/** The parts of an agent a figure needs. The lab fills these in by hand. */
export type Posable = Pick<Agent, 'id' | 'feel' | 'balked' | 'facing' | 'stride' | 'health' | 'wood'> & {
  walking: boolean;
};

export interface DrawOptions {
  style?: VeskStyle;
  /** World position of the feet. */
  x: number;
  y: number;
  /** World units per tile-sized figure. */
  size?: number;
  /** Screen pixels per world unit. */
  px: number;
  light?: number;
  /** Force the facing: 1 right, -1 left. */
  face?: number;
}

export function drawVesk(sink: Sink, who: Posable, act: ActivityId, tick: number, o: DrawOptions): void {
  const base = poseFor(act, 0);
  const phase = (((tick * base.rate) % 1) + 1) % 1;
  const bearing = bearingOf(who as unknown as Agent, poseFor(act, phase), tick);
  const gait = (((who.stride / 0.7) % 1) + 1) % 1;
  const rig = buildRig({
    pose: bearing.pose,
    bearing,
    walking: who.walking && !bearing.pose.prone,
    gait,
    phase,
    humming: HUMMED.has(act),
    tool: TOOL[act] ?? null,
    load: who.wood > 0.5 || act === 'haul',
  });
  const facing = o.face ?? (Math.cos(who.facing) < 0 ? -1 : 1);
  // Someone who cannot settle keeps looking back over their shoulder.
  const glance = who.feel?.kind === 'unease' && tick <= who.feel.until && Math.sin(tick * 0.09) > 0.55;
  const flip = bearing.turnAway !== glance ? -facing : facing;
  const seeing: Seeing = { light: o.light ?? 1, vivid: who.health < 0.35 ? 0.35 : 0.75 + who.health * 0.25 };
  paintVesk(sink, rig, identityOf(who.id), {
    x: o.x + bearing.jitter * 0.6,
    y: o.y,
    flip,
    size: o.size ?? 1,
    px: o.px,
    seeing,
  }, o.style ?? VESK_STYLE);
}
