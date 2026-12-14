import type { Pose, Bearing } from '../Figure';

/**
 * A Vesk's body, worked out from a pose.
 *
 * The README's animal, not a person: low and long, six-limbed, plated along the
 * back, humming through a plate in the throat. Four legs carry it; the front two
 * limbs are hands, which walk with the rest until there is something to do with
 * them. A rig is pure geometry in the figure's own frame - x forward, y down,
 * the ground at y = 0, one unit a tile - and says nothing about colour or style.
 * The styles in styles.ts dress it.
 */

export interface P {
  x: number;
  y: number;
}

export interface Limb {
  root: P;
  joint: P;
  end: P;
}

export interface Plate {
  c: P;
  w: number;
  h: number;
}

export interface Rig {
  prone: boolean;
  /** Body axis, unit vector from hip to chest, and the downward normal to it. */
  d: P;
  n: P;
  hip: P;
  chest: P;
  /** Body ellipse: centre and half-axes along `d` and `n`. */
  body: { c: P; a: number; b: number };
  plates: Plate[];
  tail: { root: P; tip: P; w: number };
  head: { c: P; r: number; dir: P; snout: P };
  eye: P;
  throat: { c: P; r: number };
  /** 0..1, how strongly the throat plate is sounding. */
  hum: number;
  legsFar: Limb[];
  legsNear: Limb[];
  armFar: Limb;
  armNear: Limb;
  tool: { kind: ToolKind; a: P; b: P } | null;
  /** Timber across the back. */
  load: boolean;
  shadow: { c: P; rx: number; ry: number };
}

export type ToolKind = 'axe' | 'spear' | 'rod' | 'stick' | 'mallet';

export interface RigInput {
  pose: Pose;
  bearing: Bearing;
  walking: boolean;
  /** 0..1 through a stride, from ground covered. */
  gait: number;
  /** 0..1 through the act's own cycle, for anything that pulses. */
  phase: number;
  humming: boolean;
  tool: ToolKind | null;
  load: boolean;
}

const v = (x: number, y: number): P => ({ x, y });
const add = (a: P, b: P, k = 1): P => v(a.x + b.x * k, a.y + b.y * k);
const lerp = (a: P, b: P, t: number): P => v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** Hip to chest. The whole animal is about a tile from tail to snout. */
const SPAN = 0.44;
const THICK = 0.18;
const LEG = [0.12, 0.115] as const;
const ARM = [0.13, 0.12] as const;

/**
 * Two-bone reach: where the joint goes for a limb from `root` to `goal`.
 * `bend` picks which side the joint pushes out to, +1 forward, -1 back.
 */
function reach(root: P, goal: P, lengths: readonly [number, number], bend: number): Limb {
  const total = lengths[0] + lengths[1];
  let dx = goal.x - root.x;
  let dy = goal.y - root.y;
  let d = Math.hypot(dx, dy) || 1e-6;
  if (d > total * 0.98) {
    dx = (dx / d) * total * 0.98;
    dy = (dy / d) * total * 0.98;
    d = total * 0.98;
  }
  const end = v(root.x + dx, root.y + dy);
  const a = lengths[0];
  const along = (a * a - lengths[1] * lengths[1] + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(0, a * a - along * along));
  const ux = dx / d;
  const uy = dy / d;
  // The two perpendiculars; take the one on the requested side, and when the
  // limb is nearly vertical let "up" decide, so knees stand above the line.
  let px = -uy;
  let py = ux;
  if (px * bend < 0 || (Math.abs(px) < 0.2 && py > 0)) {
    px = -px;
    py = -py;
  }
  return { root, joint: v(root.x + ux * along + px * out, root.y + uy * along + py * out), end };
}

export function buildRig(input: RigInput): Rig {
  const { pose, bearing, walking, gait, humming } = input;

  if (pose.prone) return proneRig(input);

  // How far the chest is reared up above the hip. Leaning forward drops the
  // chest toward the ground; leaning back sits them up on their hind legs, which
  // is the posture of watching the sky.
  const rear = clamp(0.1 - pose.lean * 0.95 + bearing.gazeUp * 0.45, -0.5, 1.05);
  const stride = gait * Math.PI * 2;
  const bounce = walking ? Math.abs(Math.cos(stride)) * 0.018 : 0;
  const hipHeight = 0.2 * (1 - pose.crouch * 0.5) + pose.bob * 0.4 + bounce;

  const hip = v(-0.2, -hipHeight);
  const d = v(Math.cos(rear), -Math.sin(rear));
  const n = v(Math.sin(rear), Math.cos(rear));
  const chest = add(hip, d, SPAN);
  const centre = lerp(hip, chest, 0.5);

  const plates: Plate[] = [];
  const count = 4;
  for (let i = 0; i < count; i++) {
    const t = 0.02 + (i / (count - 1)) * 0.86;
    const base = add(lerp(hip, chest, t), n, -THICK * 0.36);
    plates.push({ c: base, w: 0.2 - t * 0.05, h: 0.085 + Math.sin(Math.PI * (0.2 + t * 0.6)) * 0.06 });
  }

  // Head on a short neck, pitched by how the body is pitched and by where they
  // are looking.
  const pitch = rear * 0.55 + 0.12 + bearing.gazeUp * 0.85 - Math.max(0, pose.lean - 0.3) * 0.6;
  const dir = v(Math.cos(pitch), -Math.sin(pitch));
  const headC = add(add(chest, d, 0.06), dir, 0.09);
  const down = v(Math.sin(pitch), Math.cos(pitch));
  const snout = add(add(headC, dir, 0.13), down, 0.03);
  const eye = add(add(headC, dir, 0.03), down, -0.028);
  const throatC = add(add(headC, down, 0.062), dir, -0.005);

  // Legs: hind pair at the hip, middle pair under the belly. Diagonal pairs move
  // together, as anything with this many legs walks.
  const underside = (t: number) => add(lerp(hip, chest, t), n, THICK * 0.42);
  const foot = (root: P, rest: number, offset: number): P => {
    if (!walking) return v(root.x + rest, 0);
    const s = Math.sin(stride + offset);
    const lift = Math.max(0, Math.cos(stride + offset)) * 0.05;
    return v(root.x + rest + s * 0.075, -lift);
  };
  const hindRoot = underside(0.08);
  const midRoot = underside(0.56);
  const legsNear = [
    reach(hindRoot, foot(hindRoot, -0.06, 0), LEG, 1),
    reach(midRoot, foot(midRoot, 0.0, Math.PI), LEG, -1),
  ];
  const legsFar = [
    reach(add(hindRoot, v(0.035, -0.012)), foot(hindRoot, -0.01, Math.PI), LEG, 1),
    reach(add(midRoot, v(0.035, -0.012)), foot(midRoot, 0.05, 0), LEG, -1),
  ];

  // Hands. At rest, and on the move, they are a third pair of feet; given
  // something to do they come up off the ground at the pose's angles.
  const shoulder = add(underside(0.93), d, 0.01);
  const swing = walking ? Math.sin(stride) * 0.45 : 0;
  const arm = (angle: number, offset: number, far: boolean): Limb => {
    const root = far ? add(shoulder, v(0.03, -0.012)) : shoulder;
    const resting = Math.abs(angle) < 0.45;
    if (resting && root.y > -0.31) {
      return reach(root, foot(root, 0.07 + (far ? 0.03 : 0), offset), ARM, -1);
    }
    const a = angle - (far ? -swing : swing);
    const goal = v(root.x + Math.sin(a) * 0.29, root.y + Math.cos(a) * 0.29);
    return reach(root, goal, ARM, -1);
  };
  const armNear = arm(pose.armL, Math.PI * 0.5, false);
  const armFar = arm(pose.armR, Math.PI * 1.5, true);

  return {
    prone: false,
    d,
    n,
    hip,
    chest,
    body: { c: centre, a: SPAN * 0.5 + 0.075, b: THICK * 0.5 },
    plates,
    tail: { root: add(hip, d, -0.05), tip: add(add(hip, d, -0.24), n, 0.07 + Math.max(0, rear) * 0.12), w: 0.065 },
    head: { c: headC, r: 0.09, dir, snout },
    eye,
    throat: { c: throatC, r: 0.034 },
    hum: humming ? 0.55 + 0.45 * Math.sin(input.phase * Math.PI * 2) : 0,
    legsFar,
    legsNear,
    armFar,
    armNear,
    tool: input.tool ? toolFor(input.tool, armNear) : null,
    load: input.load,
    shadow: { c: v(centre.x + 0.04, 0.01), rx: 0.36, ry: 0.065 },
  };
}

/** Asleep: belly on the ground, limbs folded under, head down on the forefeet. */
function proneRig(input: RigInput): Rig {
  const breathe = Math.sin(input.phase * Math.PI * 2) * 0.006;
  const hip = v(-0.2, -0.09 - breathe);
  const d = v(1, 0);
  const n = v(0, 1);
  const chest = add(hip, d, SPAN);
  const plates: Plate[] = [];
  for (let i = 0; i < 5; i++) {
    const t = 0.04 + (i / 4) * 0.9;
    plates.push({ c: add(lerp(hip, chest, t), n, -THICK * 0.3), w: 0.17 - t * 0.04, h: 0.075 + Math.sin(Math.PI * (0.15 + t * 0.7)) * 0.05 });
  }
  const dir = v(Math.cos(-0.25), Math.sin(0.25));
  const headC = v(chest.x + 0.1, -0.06);
  const tuck = (x: number): Limb => ({ root: v(x, -0.04), joint: v(x + 0.05, -0.02), end: v(x + 0.1, 0) });
  return {
    prone: true,
    d,
    n,
    hip,
    chest,
    body: { c: lerp(hip, chest, 0.5), a: SPAN * 0.5 + 0.075, b: THICK * 0.48 },
    plates,
    tail: { root: add(hip, d, -0.05), tip: v(hip.x - 0.2, -0.01), w: 0.06 },
    head: { c: headC, r: 0.078, dir, snout: v(headC.x + 0.11, -0.025) },
    eye: v(headC.x + 0.025, -0.075),
    throat: { c: v(headC.x, -0.02), r: 0.03 },
    hum: 0,
    legsFar: [tuck(-0.2), tuck(0.02)],
    legsNear: [tuck(-0.16), tuck(0.06)],
    armFar: tuck(0.2),
    armNear: tuck(0.24),
    tool: null,
    load: false,
    shadow: { c: v(0.05, 0.01), rx: 0.4, ry: 0.06 },
  };
}

/** What is in the near hand, laid along the forearm. */
function toolFor(kind: ToolKind, arm: Limb): { kind: ToolKind; a: P; b: P } {
  const ux = arm.end.x - arm.joint.x;
  const uy = arm.end.y - arm.joint.y;
  const len = Math.hypot(ux, uy) || 1;
  const u = v(ux / len, uy / len);
  const reachOf: Record<ToolKind, [number, number]> = {
    axe: [0.06, 0.24],
    mallet: [0.05, 0.2],
    spear: [0.16, 0.36],
    rod: [0.05, 0.38],
    stick: [0.04, 0.18],
  };
  const [back, fore] = reachOf[kind];
  return { kind, a: add(arm.end, u, -back), b: add(arm.end, u, fore) };
}
