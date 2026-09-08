import type { ActivityId, Agent } from '../sim/types';

/**
 * A villager, drawn from primitives and posed by what they are doing.
 *
 * Every activity declares a pose as a handful of numbers - lean, crouch, arm
 * angles, bob - and the animation comes from feeding the tick into those. A new
 * activity gets animation for free by adding a row here, which is the point: no
 * artwork to draw, and nothing to keep in sync.
 */

export interface Pose {
  /** Forward lean, radians. */
  lean: number;
  /** How far down they are, as a fraction of body height. */
  crouch: number;
  /** Shoulder angles, radians, measured from straight down. */
  armL: number;
  armR: number;
  /** Vertical bob, as a fraction of body height. */
  bob: number;
  /** Lying down changes the whole figure. */
  prone?: boolean;
  /** Speed of the cycle. */
  rate: number;
}

const REST: Pose = { lean: 0, crouch: 0, armL: 0.25, armR: -0.25, bob: 0, rate: 0.04 };

/**
 * Something in the hand, for the acts that plainly need one.
 *
 * Cheap, and it does a surprising amount: a figure with a haft reads as working
 * from right across the map, where the same figure without one reads as
 * gesturing. The colour is the material, not a category.
 */
const TOOLS: Partial<Record<ActivityId, string>> = {
  chop: '#8a6a3a',
  build: '#8a6a3a',
  harvest: '#9a8a4a',
  tend: '#7a7a4a',
  sow: '#7a7a4a',
  firewood: '#6b5636',
  forage: '#6f7a56',
};

/**
 * How each activity moves. `phase` runs 0..1 through the cycle, so anything that
 * wants to swing simply reads it.
 */
export function poseFor(activity: ActivityId, phase: number): Pose {
  const swing = Math.sin(phase * Math.PI * 2);
  const halfSwing = Math.sin(phase * Math.PI);

  switch (activity) {
    case 'chop':
      // A full overhead swing down onto the stroke.
      return { lean: 0.25, crouch: 0.05, armL: -2.2 + halfSwing * 2.6, armR: -2.0 + halfSwing * 2.6, bob: 0, rate: 0.1 };
    case 'build':
      return { lean: 0.2, crouch: 0.12, armL: -1.4 + swing * 0.5, armR: -1.6 - swing * 0.4, bob: 0, rate: 0.09 };
    case 'haul':
      return { lean: 0.35, crouch: 0.15, armL: 0.9, armR: 0.9, bob: Math.abs(swing) * 0.04, rate: 0.06 };
    case 'sow':
    case 'tend':
      return { lean: 0.5, crouch: 0.3, armL: -0.6 + swing * 0.8, armR: 0.4, bob: 0, rate: 0.07 };
    case 'harvest':
      return { lean: 0.45, crouch: 0.25, armL: -1.1 + swing * 1.0, armR: -0.8, bob: 0, rate: 0.1 };
    case 'forage':
      return { lean: 0.55, crouch: 0.35, armL: -0.3, armR: 0.3 + swing * 0.4, bob: 0, rate: 0.05 };
    case 'drink':
    case 'wash':
      return { lean: 0.65, crouch: 0.4, armL: -0.5, armR: -0.5, bob: 0, rate: 0.04 };
    case 'eat':
      return { lean: 0.1, crouch: 0.05, armL: -2.4 + swing * 0.3, armR: 0.2, bob: 0, rate: 0.08 };
    case 'rest':
      return { lean: 0, crouch: 0.8, armL: 0.1, armR: -0.1, bob: Math.sin(phase * Math.PI * 2) * 0.02, prone: true, rate: 0.012 };
    case 'firewood':
      return { lean: 0.3, crouch: 0.2, armL: -1.0 + swing * 0.6, armR: -0.9, bob: 0, rate: 0.07 };

    // ---- sociability and rite
    case 'talk':
      return { lean: 0, crouch: 0, armL: 0.3 + swing * 0.35, armR: -0.3, bob: 0, rate: 0.07 };
    case 'chant':
    case 'hum':
      return { lean: -0.12, crouch: 0, armL: 0.35, armR: -0.35, bob: Math.abs(swing) * 0.05, rate: 0.05 };
    case 'dance':
      return { lean: swing * 0.3, crouch: 0, armL: -1.8 + swing * 0.7, armR: -1.8 - swing * 0.7, bob: Math.abs(swing) * 0.16, rate: 0.14 };
    case 'kneel':
      return { lean: 0.3, crouch: 0.55, armL: -0.4, armR: -0.4, bob: 0, rate: 0.03 };
    case 'silence':
      return { lean: 0, crouch: 0, armL: 0.12, armR: -0.12, bob: 0, rate: 0.015 };
    case 'clap':
      return { lean: 0, crouch: 0, armL: -1.4 + halfSwing * 0.7, armR: -1.4 - halfSwing * 0.7, bob: 0, rate: 0.16 };
    case 'facesun':
      return { lean: -0.3, crouch: 0, armL: -2.4, armR: -2.4, bob: 0, rate: 0.02 };

    // ---- the small strange things
    case 'stack':
    case 'bury':
    case 'offer':
      return { lean: 0.6, crouch: 0.45, armL: -0.5 + swing * 0.5, armR: -0.5, bob: 0, rate: 0.06 };
    case 'spin':
      return { lean: 0, crouch: 0, armL: -1.6, armR: -1.6, bob: 0, rate: 0.22 };
    case 'ochre':
      return { lean: 0, crouch: 0, armL: -2.5, armR: 0.2, bob: 0, rate: 0.05 };
    case 'whistle':
      return { lean: -0.1, crouch: 0, armL: 0.2, armR: -0.2, bob: 0, rate: 0.06 };
    case 'touchtree':
      return { lean: 0.15, crouch: 0, armL: -1.9, armR: 0.2, bob: 0, rate: 0.03 };
    case 'breakstick':
      return { lean: 0.1, crouch: 0.05, armL: -1.5 + halfSwing * 0.5, armR: -1.5 - halfSwing * 0.5, bob: 0, rate: 0.12 };
    case 'ash':
      return { lean: 0, crouch: 0, armL: -2.0 + swing * 0.6, armR: 0.3, bob: 0, rate: 0.08 };
    case 'backward':
      return { lean: -0.25, crouch: 0, armL: 0.4, armR: -0.4, bob: 0, rate: 0.05 };
    default:
      return REST;
  }
}

/**
 * Draw one villager. `s` is the tile size in pixels, so figures scale with zoom.
 */
export function drawFigure(
  ctx: CanvasRenderingContext2D,
  agent: Agent,
  x: number,
  y: number,
  s: number,
  tick: number,
  skin: string,
  ring: string | null,
): void {
  const walking = agent.target !== null;
  const base = poseFor(agent.activity, 0);
  const phase = ((tick * base.rate) % 1 + 1) % 1;
  const pose = poseFor(agent.activity, phase);
  /**
   * The walk cycle runs on ground covered, not on the clock.
   *
   * Driving it from the tick meant every Vesk paced at the same rate whatever
   * they were doing, and a figure moving slowly under a load appeared to skate.
   * One stride is about two thirds of a tile, which at this scale looks like a
   * step.
   */
  const gait = ((agent.stride / 0.62) % 1 + 1) % 1;
  const swingL = Math.sin(gait * Math.PI * 2);

  const h = s * 0.62; // full body height
  const lw = Math.max(1, s * 0.075);
  const facingLeft = Math.cos(agent.facing) < 0;

  ctx.save();
  ctx.translate(x, y + h * 0.42);
  if (facingLeft) ctx.scale(-1, 1);

  if (pose.prone) {
    // Lying down: a short bar with a head, which reads instantly as asleep.
    ctx.strokeStyle = skin;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-h * 0.32, 0);
    ctx.lineTo(h * 0.28, 0);
    ctx.stroke();
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(h * 0.4, -h * 0.06, h * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (ring) haloRing(ctx, x, y, s, ring, agent.devotion);
    return;
  }

  // Weight shifts onto the leading foot, so the body rises and falls as it walks.
  const bounce = walking ? Math.abs(Math.cos(gait * Math.PI * 2)) * h * 0.035 : 0;
  const drop = h * (pose.crouch * 0.5 - pose.bob) - bounce;
  ctx.translate(0, drop);
  // Leaning into the walk. Carrying leans you further forward.
  ctx.rotate(pose.lean * 0.5 + (walking ? 0.1 + Math.min(0.25, agent.wood * 0.06) : 0));

  const hip = 0;
  const shoulder = -h * (0.42 - pose.crouch * 0.2);
  const headY = shoulder - h * 0.16;
  const legSpread = walking ? swingL * h * 0.2 : h * 0.07;

  ctx.strokeStyle = skin;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';

  // legs, with a knee bend on the trailing one so the stride reads as a stride
  const lift = walking ? Math.max(0, -swingL) * h * 0.1 : 0;
  ctx.beginPath();
  ctx.moveTo(0, hip);
  ctx.lineTo(-legSpread, h * 0.35 - lift);
  ctx.moveTo(0, hip);
  ctx.lineTo(legSpread, h * 0.35 - (walking ? Math.max(0, swingL) * h * 0.1 : 0));
  ctx.stroke();

  // spine
  ctx.beginPath();
  ctx.moveTo(0, hip);
  ctx.lineTo(0, shoulder);
  ctx.stroke();

  // arms, hanging from the shoulder at their pose angles, counter-swinging to
  // the legs while walking
  const arm = h * 0.34;
  const swing = walking ? swingL * 0.45 : 0;
  const aL = pose.armL - swing;
  const aR = pose.armR + swing;
  ctx.beginPath();
  ctx.moveTo(0, shoulder);
  ctx.lineTo(Math.sin(aL) * arm, shoulder + Math.cos(aL) * arm);
  ctx.moveTo(0, shoulder);
  ctx.lineTo(Math.sin(aR) * arm, shoulder + Math.cos(aR) * arm);
  ctx.stroke();

  // head
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(0, headY, h * 0.15, 0, Math.PI * 2);
  ctx.fill();

  // what they are carrying, and what they are carrying it with
  if (TOOLS[agent.activity]) {
    ctx.strokeStyle = TOOLS[agent.activity]!;
    ctx.lineWidth = lw * 1.1;
    const hand = { x: Math.sin(aL) * arm, y: shoulder + Math.cos(aL) * arm };
    ctx.beginPath();
    ctx.moveTo(hand.x - Math.sin(aL) * h * 0.12, hand.y - Math.cos(aL) * h * 0.12);
    ctx.lineTo(hand.x + Math.sin(aL) * h * 0.22, hand.y + Math.cos(aL) * h * 0.22);
    ctx.stroke();
  }

  if (agent.wood > 0.5) {
    ctx.strokeStyle = '#6b5636';
    ctx.lineWidth = lw * 1.4;
    ctx.beginPath();
    ctx.moveTo(-h * 0.18, shoulder - h * 0.06);
    ctx.lineTo(h * 0.3, shoulder - h * 0.16);
    ctx.stroke();
  }

  ctx.restore();
  if (ring) haloRing(ctx, x, y, s, ring, agent.devotion);
}

function haloRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  colour: string,
  devotion: number,
): void {
  ctx.strokeStyle = colour;
  ctx.globalAlpha = 0.35 + devotion * 0.5;
  ctx.lineWidth = Math.max(1, s * 0.05);
  ctx.beginPath();
  ctx.ellipse(x, y + s * 0.3, s * 0.28, s * 0.11, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}
