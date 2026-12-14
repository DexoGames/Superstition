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
  /** Shoulder angles, radians, from straight down: positive reaches forward, negative back. */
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
      return { lean: 0.1, crouch: 0.05, armL: 2.4 + swing * 0.3, armR: 0.2, bob: 0, rate: 0.08 };
    case 'rest':
      return { lean: 0, crouch: 0.8, armL: 0.1, armR: -0.1, bob: Math.sin(phase * Math.PI * 2) * 0.02, prone: true, rate: 0.012 };
    case 'firewood':
      return { lean: 0.3, crouch: 0.2, armL: -1.0 + swing * 0.6, armR: -0.9, bob: 0, rate: 0.07 };
    case 'hunt': {
      // Stalking low with the spear back, then the throw: most of the cycle is
      // the long, still wait, and only the last part is the arm coming over.
      const throwing = phase > 0.78 ? (phase - 0.78) / 0.22 : 0;
      return {
        lean: 0.4 - throwing * 0.3,
        crouch: 0.32 - throwing * 0.25,
        armL: -2.5 + throwing * 3.8,
        armR: -0.9 + Math.sin(phase * Math.PI * 4) * 0.08,
        bob: 0,
        rate: 0.035,
      };
    }
    case 'fish':
      // Hunched at the water's edge with the line out, barely moving - and now
      // and then a twitch of the wrist.
      return {
        lean: 0.25,
        crouch: 0.48,
        armL: 1.95 + (phase > 0.9 ? Math.sin((phase - 0.9) * Math.PI * 10) * 0.25 : 0),
        armR: -0.7,
        bob: 0,
        rate: 0.018,
      };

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
      return { lean: 0, crouch: 0, armL: 1.5 + halfSwing * 0.5, armR: 1.5 - halfSwing * 0.5, bob: 0, rate: 0.16 };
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
      return { lean: 0, crouch: 0, armL: 2.5, armR: 0.2, bob: 0, rate: 0.05 };
    case 'whistle':
      return { lean: -0.1, crouch: 0, armL: 0.2, armR: -0.2, bob: 0, rate: 0.06 };
    case 'touchtree':
      return { lean: 0.15, crouch: 0, armL: 1.75, armR: 0.2, bob: 0, rate: 0.03 };
    case 'breakstick':
      return { lean: 0.1, crouch: 0.05, armL: 1.5 + halfSwing * 0.5, armR: 1.5 - halfSwing * 0.5, bob: 0, rate: 0.12 };
    case 'ash':
      return { lean: 0, crouch: 0, armL: 2.0 + swing * 0.6, armR: 0.3, bob: 0, rate: 0.08 };
    case 'backward':
      return { lean: -0.25, crouch: 0, armL: 0.4, armR: -0.4, bob: 0, rate: 0.05 };
    default:
      return REST;
  }
}

/**
 * How a state of mind bends the body.
 *
 * The activity sets the pose; what they *feel* about it bends it. This is where
 * superstition becomes something you can see without reading: a Vesk who sets
 * off to hunt and remembers it is the second time today does not get a word over
 * their head, they stop, rock back with their hands up, and turn round. One who
 * has done their part stands with their face to the sky. One who has not kept
 * their usual rite cannot keep still.
 */
export interface Bearing {
  pose: Pose;
  /** Facing the other way from where they were heading - the turn of a balk. */
  turnAway: boolean;
  /** Sideways fidget, in body heights. */
  jitter: number;
  /** Head pushed back and up, 0..1: looking at the sky. */
  gazeUp: number;
  /** An arm out straight at somebody. */
  point: boolean;
}

/** How long the recoil-and-turn of a balk takes to play out, in ticks. */
export const BALK_TICKS = 58;

export function bearingOf(agent: Agent, base: Pose, tick: number): Bearing {
  const out: Bearing = { pose: base, turnAway: false, jitter: 0, gazeUp: 0, point: false };
  const kind = agent.feel && tick <= agent.feel.until ? agent.feel.kind : null;

  // A balk is read off the moment it happened, so it plays as a motion - stop,
  // rock back, turn - rather than as a held pose.
  const since = agent.balked ? tick - agent.balked.tick : Infinity;
  if (since >= 0 && since < BALK_TICKS) {
    const t = since / BALK_TICKS;
    const recoil = t < 0.45 ? Math.sin((t / 0.45) * Math.PI * 0.5) : 1 - (t - 0.45) / 0.55;
    out.pose = {
      ...base,
      lean: base.lean * (1 - recoil) - 0.42 * recoil,
      crouch: base.crouch * (1 - recoil) + 0.06 * recoil,
      armL: base.armL * (1 - recoil) + 2.2 * recoil,
      armR: base.armR * (1 - recoil) + 1.8 * recoil,
      bob: 0,
    };
    out.turnAway = t > 0.4;
    return out;
  }

  switch (kind) {
    case 'balk':
      out.pose = { ...base, lean: -0.2, armL: 1.9, armR: 1.4, bob: 0 };
      out.turnAway = true;
      break;
    case 'watch':
      // Still, arms down, face up. Whatever the act was, it is finished; this is
      // the waiting.
      out.pose = { ...REST, lean: -0.28, armL: 0.18, armR: -0.18, rate: 0.01 };
      out.gazeUp = 1;
      break;
    case 'unease': {
      // Cannot settle: shifting weight, and the head keeps turning.
      const twitch = Math.sin(tick * 0.31) * Math.sin(tick * 0.07);
      out.pose = { ...base, armL: base.armL + twitch * 0.35, armR: base.armR - twitch * 0.2 };
      out.jitter = twitch * 0.05;
      break;
    }
    case 'scorn':
      out.pose = { ...base, lean: -0.12, crouch: 0, armL: 1.55, armR: 0.3, bob: 0 };
      out.point = true;
      break;
  }
  return out;
}
