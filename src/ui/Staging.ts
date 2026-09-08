import { ACTIONS } from '../sim/actions';
import { dist } from '../sim/rng';
import type { Simulation } from '../sim/sim';
import type { Agent, Vec } from '../sim/types';

/**
 * Staging: drawing the things the village is doing, rather than the things it is
 * made of.
 *
 * The canvas already drew every Vesk, every building and every cloud, and you
 * could watch it for ten minutes without seeing that anything was happening.
 * Everything here is about the layer above the objects - where people are
 * converging, who is being closed in on, which ground belongs to whom, what
 * somebody is walking towards and why.
 *
 * All of it is read-only. Nothing in this file can change a run.
 */

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// -------------------------------------------------------------------- ground

/**
 * Whose ground this is.
 *
 * Not drawn from anything anybody decided - it is simply where the members of
 * each faith actually spend their time, smeared out. When a village splits, you
 * watch two soft stains pull apart on the map before either of them has a name
 * for what has happened.
 */
export function drawTerritory(ctx: CanvasRenderingContext2D, sim: Simulation, s: number): void {
  if (sim.religions.size === 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (const religion of sim.religions.values()) {
    const members = religion.adherents
      .map((id) => sim.agentsById.get(id))
      .filter((a): a is Agent => Boolean(a?.alive));
    if (members.length < 2) continue;

    const centre = members.reduce(
      (acc, m) => ({ x: acc.x + m.pos.x / members.length, y: acc.y + m.pos.y / members.length }),
      { x: 0, y: 0 },
    );
    // How spread out they are decides how far the stain reaches, so a scattered
    // faith reads as a scattered faith.
    const spread =
      members.reduce((acc, m) => acc + dist(m.pos, centre), 0) / members.length + 3;

    const strength = clamp01(0.05 + members.length / Math.max(6, sim.living.length) * 0.16);
    for (const focus of [centre, religion.holySite]) {
      const r = spread * s * (focus === centre ? 1.25 : 0.7);
      const grd = ctx.createRadialGradient(focus.x * s, focus.y * s, 0, focus.x * s, focus.y * s, r);
      grd.addColorStop(0, hexAlpha(religion.colour, strength));
      grd.addColorStop(1, hexAlpha(religion.colour, 0));
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(focus.x * s, focus.y * s, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- converging

interface Convergence {
  at: Vec;
  walkers: Agent[];
}

/** Everybody walking to roughly the same place. */
export function convergences(sim: Simulation): Convergence[] {
  const out: Convergence[] = [];
  for (const agent of sim.living) {
    if (!agent.target) continue;
    const found = out.find((c) => dist(c.at, agent.target!) < 3);
    if (found) {
      found.walkers.push(agent);
      found.at = {
        x: (found.at.x * (found.walkers.length - 1) + agent.target.x) / found.walkers.length,
        y: (found.at.y * (found.walkers.length - 1) + agent.target.y) / found.walkers.length,
      };
    } else {
      out.push({ at: { ...agent.target }, walkers: [agent] });
    }
  }
  return out.filter((c) => c.walkers.length >= 3);
}

/**
 * A procession.
 *
 * Three or more heading for the same spot is the most legible thing that happens
 * in this simulation and it was previously invisible: you saw a scatter of
 * figures wandering, when what was actually going on was a congregation walking
 * to a hill.
 */
export function drawProcessions(ctx: CanvasRenderingContext2D, sim: Simulation, s: number): void {
  for (const group of convergences(sim)) {
    const n = group.walkers.length;
    const alpha = Math.min(0.4, 0.1 + n * 0.035);
    const colour =
      sim.religions.get(group.walkers[0].religionId ?? '')?.colour ?? '#c9b98f';

    ctx.strokeStyle = hexAlpha(colour, alpha);
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 5]);
    for (const walker of group.walkers) {
      ctx.beginPath();
      ctx.moveTo(walker.pos.x * s, walker.pos.y * s);
      ctx.lineTo(group.at.x * s, group.at.y * s);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // The destination itself, breathing.
    const pulse = 0.6 + Math.sin(sim.tick * 0.06) * 0.4;
    ctx.strokeStyle = hexAlpha(colour, alpha * 1.4);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(group.at.x * s, group.at.y * s, s * (0.9 + pulse * 0.5), 0, Math.PI * 2);
    ctx.stroke();
  }
}

// ------------------------------------------------------------------ pressure

/**
 * A village closing in on somebody.
 *
 * `pressure` is a real quantity in the simulation - the sum of what everybody
 * near this person is contributing against them, decaying every tick - and it is
 * what the far tail of turns into a killing. Drawing it means the worst thing
 * that happens here has a visible approach rather than arriving out of nowhere.
 */
export function drawPressure(ctx: CanvasRenderingContext2D, sim: Simulation, s: number): void {
  for (const agent of sim.living) {
    if (agent.pressure < 0.12) continue;
    const p = clamp01(agent.pressure);
    const cx = agent.pos.x * s;
    const cy = agent.pos.y * s;

    // Whoever is contributing, drawn leaning in.
    for (const other of sim.living) {
      if (other.id === agent.id) continue;
      const grudge = other.grudges[agent.id] ?? 0;
      if (grudge < 0.35) continue;
      const away = dist(other.pos, agent.pos);
      if (away > 6.5) continue;
      ctx.strokeStyle = `rgba(176,68,58,${Math.min(0.5, grudge * p * 0.7)})`;
      ctx.lineWidth = 0.8 + grudge;
      ctx.beginPath();
      ctx.moveTo(other.pos.x * s, other.pos.y * s);
      const t = 0.55 + p * 0.3;
      ctx.lineTo(other.pos.x * s + (cx - other.pos.x * s) * t, other.pos.y * s + (cy - other.pos.y * s) * t);
      ctx.stroke();
    }

    // A ring that tightens as it gets worse.
    const r = s * (3.4 - p * 2.2) * (1 + Math.sin(sim.tick * 0.08) * 0.04);
    ctx.strokeStyle = `rgba(200,80,66,${0.16 + p * 0.5})`;
    ctx.lineWidth = 1 + p * 1.6;
    ctx.setLineDash([3, 4 + (1 - p) * 8]);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

// -------------------------------------------------------------------- intent

/**
 * What somebody is doing and where they are going, for the Vesk near the
 * cursor. Only drawn when zoomed in far enough to read it, so the wide view
 * stays a landscape.
 */
export function drawIntent(
  ctx: CanvasRenderingContext2D,
  sim: Simulation,
  s: number,
  zoom: number,
  focusId: string | null,
): void {
  if (zoom < 2) return;
  ctx.font = `${Math.max(8, s * 0.34)}px "Iowan Old Style", Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const agent of sim.living) {
    const own = agent.id === focusId || agent.id === sim.selectedId;
    if (!own && zoom < 3.2) continue;

    if (agent.target) {
      ctx.strokeStyle = own ? 'rgba(217,164,65,0.5)' : 'rgba(190,185,170,0.16)';
      ctx.lineWidth = 1;
      ctx.setLineDash([1, 4]);
      ctx.beginPath();
      ctx.moveTo(agent.pos.x * s, agent.pos.y * s);
      ctx.lineTo(agent.target.x * s, agent.target.y * s);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (!own) continue;
    const best = agent.deliberation[0];
    const line = best
      ? `${ACTIONS[agent.action].label} · ${best.score >= 8 ? best.score.toFixed(0) : best.score.toFixed(2)}`
      : ACTIONS[agent.action].label;
    ctx.fillStyle = 'rgba(224,216,198,0.8)';
    ctx.fillText(line, agent.pos.x * s, agent.pos.y * s + s * 0.95);
  }
  ctx.textAlign = 'left';
}

// -------------------------------------------------------------- what is loud

/** A soft ring wherever the most significant thing on the map is happening. */
export function drawAttention(
  ctx: CanvasRenderingContext2D,
  sim: Simulation,
  s: number,
  at: Vec | null,
): void {
  if (!at) return;
  const t = (sim.tick % 90) / 90;
  ctx.strokeStyle = `rgba(217,164,65,${(1 - t) * 0.45})`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(at.x * s, at.y * s, s * (1.5 + t * 4), 0, Math.PI * 2);
  ctx.stroke();
}

export function hexAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp01(alpha)})`;
}
