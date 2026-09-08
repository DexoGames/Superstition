import { ACTIONS } from '../../sim/actions';
import { dist } from '../../sim/rng';
import { siteRadius } from '../../sim/structures';
import { isFinished } from '../../sim/economy';
import { pulse } from '../../sim/pulse';
import { EVENTS, type Agent, type Vec } from '../../sim/types';
import { WORLD_H, WORLD_W } from '../../sim/world';
import { poseFor } from '../Figure';
import type { Simulation } from '../../sim/sim';
import { Painter, rgba, type Renderer } from './Renderer';

/**
 * The world, drawn in triangles.
 *
 * A straight port of what the 2D path drew, in the same order, with the same
 * shapes - the difference is only what they are handed to. Nothing here is an
 * image and nothing is cached geometry: a figure is still worked out from a
 * pose every frame, which is the whole point of drawing them procedurally.
 */

/** Dry-to-lush endpoints per terrain, as 0..255 triples. */
const PALETTE: Record<string, [number[], number[]]> = {
  water: [[13, 26, 38], [26, 58, 78]],
  sand: [[74, 66, 50], [96, 86, 66]],
  grass: [[62, 58, 40], [58, 84, 44]],
  forest: [[38, 42, 28], [36, 62, 34]],
  rock: [[58, 56, 52], [86, 84, 78]],
};

/** Stable per-tile pseudo-random, so the grain does not crawl between frames. */
function grainAt(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * Push the whole ground into the tint buffer.
 *
 * Called on a slow cadence rather than every frame: terrain changes at the pace
 * of weather and fire, and six thousand colour computations is not something to
 * do sixty times a second for no reason.
 */
export function paintGround(renderer: Renderer, sim: Simulation, light: number): void {
  const { world } = sim;
  const ambient = 0.32 + light * 0.68;
  const cold = sim.weather.temp < -0.2 ? Math.min(0.16, -sim.weather.temp * 0.16) : 0;
  const hot = sim.weather.temp > 0.35 ? Math.min(0.13, (sim.weather.temp - 0.35) * 0.2) : 0;

  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      const i = world.idx(x, y);
      const tile = world.tiles[i];
      const [dry, lush] = PALETTE[tile.terrain] ?? PALETTE.rock;
      const t =
        tile.terrain === 'water'
          ? Math.min(1, Math.max(0, (tile.height - 0.05) * 3))
          : tile.terrain === 'grass' || tile.terrain === 'forest'
            ? tile.food * 0.75 + tile.moisture * 0.25
            : tile.height;

      const g = (grainAt(x, y) - 0.5) * 10;
      let r = dry[0] + (lush[0] - dry[0]) * t + g;
      let gr = dry[1] + (lush[1] - dry[1]) * t + g;
      let b = dry[2] + (lush[2] - dry[2]) * t + g;

      if (tile.scorch > 0.05) {
        const k = tile.scorch * 0.8;
        r = r * (1 - k) + 24 * k;
        gr = gr * (1 - k) + 18 * k;
        b = b * (1 - k) + 14 * k;
      }

      // Season, folded into the ground rather than laid over the whole frame.
      r = r * (1 - cold) + 120 * cold;
      gr = gr * (1 - cold) + 160 * cold;
      b = b * (1 - cold) + 200 * cold;
      r = r * (1 - hot) + 200 * hot;
      gr = gr * (1 - hot) + 140 * hot;
      b = b * (1 - hot) + 70 * hot;

      renderer.setTint(i, (r / 255) * ambient, (gr / 255) * ambient, (b / 255) * ambient);
    }
  }
  renderer.uploadTints();
}

/** Everything that is not the ground and not words. */
export function paintWorld(
  painter: Painter,
  glow: Painter,
  sim: Simulation,
  cam: { zoom: number; follow: string | null },
): void {
  const { world } = sim;
  const light = sim.daylight;
  const dark = 1 - light;

  // --- trees, thinned where they have been cut
  const canopy = rgba('#0e160c', 0.5);
  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      const tile = world.tiles[world.idx(x, y)];
      if (tile.terrain !== 'forest') continue;
      const g = grainAt(x * 3.1, y * 7.7);
      if (g > 0.55 * (0.3 + tile.timber)) continue;
      const cx = x + 0.3 + g;
      const cy = y + 0.3 + grainAt(x * 5.3, y * 2.9) * 0.4;
      const h = 0.26 + g * 0.2;
      painter.tri(cx, cy - h, cx + h * 0.62, cy + h * 0.55, cx - h * 0.62, cy + h * 0.55, canopy);
    }
  }

  paintTerritory(painter, sim);
  paintStructures(painter, sim);
  for (const event of sim.activeEvents) paintEvent(painter, sim, event);
  paintProcessions(painter, sim);
  paintGroups(painter, sim);
  paintLinks(painter, sim);
  paintPressure(painter, sim);

  for (const agent of sim.agents) {
    if (!agent.alive) continue;
    paintFigure(painter, sim, agent);
  }

  paintWeather(painter, sim);

  // --- what people make against the dark, drawn additively
  if (dark > 0.03) {
    for (const structure of sim.structures) {
      let radius = 0;
      let strength = 0;
      if (structure.kind === 'fire' && structure.stock > 0) {
        radius = 5 * Math.min(1, 0.5 + structure.stock / 3);
        strength = 0.5;
      } else if (structure.kind === 'house' && isFinished(structure)) {
        radius = 2.4;
        strength = 0.2;
      }
      if (!radius) continue;
      const flick =
        structure.kind === 'fire' ? 0.85 + Math.sin(sim.tick * 0.35 + structure.pos.x) * 0.15 : 1;
      // A few nested discs stand in for a radial gradient, which is not a thing
      // a triangle knows how to be.
      for (let ring = 3; ring >= 1; ring--) {
        const a = strength * dark * flick * (0.16 / ring);
        glow.disc(structure.pos.x, structure.pos.y, radius * (ring / 3), [1, 0.73, 0.38, a], 14);
      }
    }
    if (cam.follow) {
      const followed = sim.agentsById.get(cam.follow);
      if (followed?.alive) {
        for (let ring = 3; ring >= 1; ring--) {
          glow.disc(followed.pos.x, followed.pos.y, 3.2 * (ring / 3), [1, 0.93, 0.78, 0.05], 14);
        }
      }
    }
  }

  paintAttention(painter, sim);
}

// ---------------------------------------------------------------- territory

function paintTerritory(painter: Painter, sim: Simulation): void {
  for (const religion of sim.religions.values()) {
    const members = religion.adherents
      .map((id) => sim.agentsById.get(id))
      .filter((a): a is Agent => Boolean(a?.alive));
    if (members.length < 2) continue;
    const centre = members.reduce(
      (acc, m) => ({ x: acc.x + m.pos.x / members.length, y: acc.y + m.pos.y / members.length }),
      { x: 0, y: 0 },
    );
    const spread = members.reduce((acc, m) => acc + dist(m.pos, centre), 0) / members.length + 3;
    const strength = 0.03 + (members.length / Math.max(6, sim.living.length)) * 0.1;
    const c = rgba(religion.colour, strength);
    for (const focus of [centre, religion.holySite]) {
      painter.disc(focus.x, focus.y, spread * (focus === centre ? 1.1 : 0.6), c, 18);
    }
  }
}

// --------------------------------------------------------------- structures

function paintStructures(painter: Painter, sim: Simulation): void {
  for (const structure of sim.structures) {
    const religion = structure.religionId ? sim.religions.get(structure.religionId) : null;
    const { x: cx, y: cy } = structure.pos;

    switch (structure.kind) {
      case 'field': {
        const ripe = structure.stock;
        const r = 1.35;
        const c: [number, number, number, number] = [
          (72 + ripe * 90) / 255,
          (66 + ripe * 54) / 255,
          (40 + ripe * 6) / 255,
          1,
        ];
        painter.rect(cx - r, cy - r * 0.75, r * 2, r * 1.5, c);
        const furrow = rgba('#1e1a12', 0.4);
        for (let i = 0; i < 5; i++) {
          const fy = cy - r * 0.75 + (i + 0.5) * ((r * 1.5) / 5);
          painter.line(cx - r, fy, cx + r, fy, 0.06, furrow);
        }
        break;
      }

      case 'house': {
        const done = isFinished(structure);
        const w = 1.3;
        const h = 0.95;
        painter.rect(cx - w / 2, cy - h * 0.35, w, h * 0.6, rgba(done ? '#5b4a36' : '#463b2c'));
        painter.tri(
          cx - w * 0.6, cy - h * 0.35, cx, cy - h * 0.95, cx + w * 0.6, cy - h * 0.35,
          rgba(done ? '#7a5f42' : '#4f4433'),
        );
        if (done) painter.rect(cx - w * 0.12, cy - h * 0.05, w * 0.24, h * 0.3, rgba('#2a2118'));
        break;
      }

      case 'fire': {
        painter.rect(cx - 0.3, cy + 0.1, 0.6, 0.14, rgba('#4a3a28'));
        if (structure.stock > 0) {
          const flick = 0.75 + Math.sin(sim.tick * 0.4 + cx) * 0.25;
          painter.tri(
            cx, cy - 0.45 * flick, cx + 0.22, cy + 0.12, cx - 0.22, cy + 0.12,
            [0.9, 0.59, 0.24, 0.85 * flick],
          );
        }
        break;
      }

      case 'forbidden': {
        const r = siteRadius(structure);
        painter.disc(cx, cy, r, [0.24, 0.1, 0.1, 0.16], 20);
        painter.ring(cx, cy, r, 0.1, rgba('#965048', 0.5), 22);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          painter.line(px, py + 0.28, px, py - 0.28, 0.09, rgba('#aa6e64', 0.75));
        }
        break;
      }

      default: {
        const colour =
          structure.kind === 'ward' ? '#b4574a'
          : structure.kind === 'decoy' ? '#c9b98f'
          : religion?.colour ?? '#8a8578';
        painter.ring(cx, cy, 1.7, 0.06, rgba(colour, 0.26), 20);

        if (structure.kind === 'cairn') {
          const stones = Math.max(2, Math.round(structure.size * 2));
          for (let i = 0; i < stones; i++) {
            const w = 0.55 - i * 0.06;
            painter.rect(
              cx - w / 2, cy + 0.35 - (i + 1) * 0.22, w, 0.2,
              rgba(i === stones - 1 ? colour : '#6d675c'),
            );
          }
        } else if (structure.kind === 'ward') {
          const h = 0.5 + structure.size * 0.22;
          painter.line(cx, cy + 0.3, cx, cy - h, 0.12, rgba(colour));
          painter.line(cx - 0.28, cy - h * 0.6, cx + 0.28, cy - h * 0.6, 0.12, rgba(colour));
        } else {
          const h = 0.55 + structure.size * 0.2;
          painter.line(cx, cy + 0.35, cx, cy - h * 0.55, 0.12, rgba(colour));
          painter.line(cx - 0.36, cy - h * 0.2, cx + 0.36, cy - h * 0.2, 0.12, rgba(colour));
          painter.ring(cx, cy - h * 0.78, 0.2, 0.09, rgba(colour), 12);
        }
      }
    }
  }
}

// ------------------------------------------------------------------- events

function paintEvent(painter: Painter, sim: Simulation, event: Simulation['activeEvents'][number]): void {
  const age = (sim.tick - event.born) / 168;
  if (age > 1) return;
  const fade = 1 - age;
  const { x: cx, y: cy } = event.pos;
  const colour = EVENTS[event.kind].colour;

  switch (event.kind) {
    case 'lightning': {
      if (age < 0.1) {
        painter.line(cx, 0, cx, cy, 0.22, rgba('#fffbe0', 0.9));
      }
      painter.ring(cx, cy, 2 * (0.4 + age), 0.12, rgba(colour, fade * 0.9), 24);
      return;
    }
    case 'rainbow': {
      const bands = ['#e06a6a', '#e0a24a', '#e0d24a', '#6fbf6f', '#5c92d6', '#9a6fd0'];
      bands.forEach((band, i) => {
        painter.ring(cx, cy + event.radius * 0.5, event.radius * (0.9 - i * 0.07), 0.16,
          rgba(band, fade * 0.55), 26);
      });
      return;
    }
    case 'quake': {
      for (let i = 0; i < 3; i++) {
        painter.ring(cx, cy, event.radius * (age + i * 0.28), 0.1, rgba(colour, fade * 0.6), 24);
      }
      return;
    }
    case 'death': {
      painter.ring(cx, cy, 1 + age * 3, 0.12, rgba('#c2a3c2', fade * 0.8), 20);
      return;
    }
    default: {
      painter.disc(cx, cy, event.radius, rgba(colour, fade * 0.16), 22);
      painter.ring(cx, cy, event.radius * (0.3 + age * 0.8), 0.1, rgba(colour, fade * 0.7), 24);
    }
  }
}

// ------------------------------------------------------------- what is going on

function paintProcessions(painter: Painter, sim: Simulation): void {
  const groups: { at: Vec; walkers: Agent[] }[] = [];
  for (const agent of sim.living) {
    if (!agent.target) continue;
    const found = groups.find((g) => dist(g.at, agent.target!) < 3);
    if (found) found.walkers.push(agent);
    else groups.push({ at: { ...agent.target }, walkers: [agent] });
  }
  for (const group of groups) {
    if (group.walkers.length < 3) continue;
    const alpha = Math.min(0.4, 0.1 + group.walkers.length * 0.035);
    const colour = sim.religions.get(group.walkers[0].religionId ?? '')?.colour ?? '#c9b98f';
    const c = rgba(colour, alpha);
    for (const walker of group.walkers) {
      painter.line(walker.pos.x, walker.pos.y, group.at.x, group.at.y, 0.05, c);
    }
    const breath = 0.6 + Math.sin(sim.tick * 0.06) * 0.4;
    painter.ring(group.at.x, group.at.y, 0.9 + breath * 0.5, 0.08, rgba(colour, alpha * 1.4), 22);
  }
}

function paintGroups(painter: Painter, sim: Simulation): void {
  for (const group of sim.groupActs) {
    const age = (sim.tick - group.born) / 86;
    if (age > 1) continue;
    const alpha = (1 - age) * 0.75;
    painter.ring(group.centre.x, group.centre.y, 1.2 + age * 1.6, 0.07,
      [0.85, 0.64, 0.25, alpha * 0.7], 22);
    for (const member of group.members) {
      painter.line(group.centre.x, group.centre.y, member.x, member.y, 0.05,
        [0.85, 0.64, 0.25, alpha * 0.4]);
    }
  }
}

function paintLinks(painter: Painter, sim: Simulation): void {
  for (const link of sim.links) {
    const age = (sim.tick - link.born) / 72;
    if (age > 1) continue;
    painter.line(
      link.from.x, link.from.y, link.to.x, link.to.y,
      0.05 + link.heat * 0.14,
      rgba(link.colour, (1 - age) * (0.45 + link.heat * 0.55)),
    );
  }
}

function paintPressure(painter: Painter, sim: Simulation): void {
  for (const agent of sim.living) {
    if (agent.pressure < 0.12) continue;
    const p = Math.min(1, agent.pressure);
    for (const other of sim.living) {
      if (other.id === agent.id) continue;
      const grudge = other.grudges[agent.id] ?? 0;
      if (grudge < 0.35) continue;
      const away = dist(other.pos, agent.pos);
      if (away > 6.5) continue;
      const t = 0.55 + p * 0.3;
      painter.line(
        other.pos.x, other.pos.y,
        other.pos.x + (agent.pos.x - other.pos.x) * t,
        other.pos.y + (agent.pos.y - other.pos.y) * t,
        0.05 + grudge * 0.06,
        [0.69, 0.27, 0.23, Math.min(0.5, grudge * p * 0.7)],
      );
    }
    const r = (3.4 - p * 2.2) * (1 + Math.sin(sim.tick * 0.08) * 0.04);
    painter.ring(agent.pos.x, agent.pos.y, r, 0.05 + p * 0.09,
      [0.78, 0.31, 0.26, 0.16 + p * 0.5], 26);
  }
}

function paintAttention(painter: Painter, sim: Simulation): void {
  const top = pulse(sim)[0];
  if (!top?.pos || top.weight < 0.6) return;
  const t = (sim.tick % 216) / 216;
  painter.ring(top.pos.x, top.pos.y, 1.5 + t * 4, 0.07, [0.85, 0.64, 0.25, (1 - t) * 0.45], 26);
}

// ------------------------------------------------------------------ weather

function paintWeather(painter: Painter, sim: Simulation): void {
  for (const cell of sim.weather.cells) {
    if (cell.strength <= 0.01) continue;
    const shade = (0.16 + cell.wet * 0.3) * cell.strength;
    for (let ring = 3; ring >= 1; ring--) {
      painter.disc(cell.pos.x, cell.pos.y, cell.radius * (ring / 3),
        [0.09, 0.12, 0.16, shade * 0.34], 18);
    }
  }
}

// ------------------------------------------------------------------ figures

/**
 * One Vesk, in triangles.
 *
 * The same skeleton the 2D path drew - spine, two legs, two arms, a head - posed
 * by `poseFor` and walked by `stride`. Ported rather than rewritten, because the
 * pose table is the part worth keeping.
 */
function paintFigure(painter: Painter, sim: Simulation, agent: Agent): void {
  const religion = agent.religionId ? sim.religions.get(agent.religionId) : null;
  const skin = moodColour(agent.mood, agent.health);
  const walking = agent.target !== null;
  const base = poseFor(agent.activity, 0);
  const phase = ((sim.tick * base.rate) % 1 + 1) % 1;
  const pose = poseFor(agent.activity, phase);
  const gait = ((agent.stride / 0.62) % 1 + 1) % 1;
  const swingL = Math.sin(gait * Math.PI * 2);

  const h = 0.62;
  const lw = 0.075;
  const flip = Math.cos(agent.facing) < 0 ? -1 : 1;
  const ox = agent.pos.x;
  const oy = agent.pos.y + h * 0.42;
  const at = (x: number, y: number): [number, number] => [ox + x * flip, oy + y];

  if (pose.prone) {
    const [ax, ay] = at(-h * 0.32, 0);
    const [bx, by] = at(h * 0.28, 0);
    painter.line(ax, ay, bx, by, lw, skin);
    const [hx, hy] = at(h * 0.4, -h * 0.06);
    painter.disc(hx, hy, h * 0.15, skin, 8);
    if (religion) haloRing(painter, agent, religion.colour);
    return;
  }

  const bounce = walking ? Math.abs(Math.cos(gait * Math.PI * 2)) * h * 0.035 : 0;
  const drop = h * (pose.crouch * 0.5 - pose.bob) - bounce;
  const hip = drop;
  const shoulder = drop - h * (0.42 - pose.crouch * 0.2);
  const headY = shoulder - h * 0.16;
  const legSpread = walking ? swingL * h * 0.2 : h * 0.07;

  const l0 = at(0, hip);
  const l1 = at(-legSpread, hip + h * 0.35 - (walking ? Math.max(0, -swingL) * h * 0.1 : 0));
  const l2 = at(legSpread, hip + h * 0.35 - (walking ? Math.max(0, swingL) * h * 0.1 : 0));
  painter.line(l0[0], l0[1], l1[0], l1[1], lw, skin);
  painter.line(l0[0], l0[1], l2[0], l2[1], lw, skin);

  const s0 = at(0, shoulder);
  painter.line(l0[0], l0[1], s0[0], s0[1], lw, skin);

  const arm = h * 0.34;
  const swing = walking ? swingL * 0.45 : 0;
  const aL = pose.armL - swing;
  const aR = pose.armR + swing;
  const hL = at(Math.sin(aL) * arm, shoulder + Math.cos(aL) * arm);
  const hR = at(Math.sin(aR) * arm, shoulder + Math.cos(aR) * arm);
  painter.line(s0[0], s0[1], hL[0], hL[1], lw, skin);
  painter.line(s0[0], s0[1], hR[0], hR[1], lw, skin);

  const head = at(0, headY);
  painter.disc(head[0], head[1], h * 0.15, skin, 8);

  const tool = TOOLS[agent.activity];
  if (tool) {
    const tip = at(Math.sin(aL) * (arm + h * 0.22), shoulder + Math.cos(aL) * (arm + h * 0.22));
    painter.line(hL[0], hL[1], tip[0], tip[1], lw * 0.9, rgba(tool));
  }

  if (agent.wood > 0.5) {
    const a = at(-h * 0.18, shoulder - h * 0.06);
    const b = at(h * 0.3, shoulder - h * 0.16);
    painter.line(a[0], a[1], b[0], b[1], lw * 1.4, rgba('#6b5636'));
  }

  if (agent.strayingSince !== null) {
    painter.ring(agent.pos.x, agent.pos.y, 0.75, 0.05, [0.78, 0.35, 0.31, 0.6], 18);
  }
  if (sim.selectedId === agent.id) {
    painter.ring(agent.pos.x, agent.pos.y, 0.55, 0.07, rgba('#d9a441'), 20);
  }
  if (religion) haloRing(painter, agent, religion.colour);
}

const TOOLS: Partial<Record<string, string>> = {
  chop: '#8a6a3a', build: '#8a6a3a', harvest: '#9a8a4a', tend: '#7a7a4a',
  sow: '#7a7a4a', firewood: '#6b5636', forage: '#6f7a56',
};

function haloRing(painter: Painter, agent: Agent, colour: string): void {
  const c = rgba(colour, 0.35 + agent.devotion * 0.5);
  const cy = agent.pos.y + 0.3;
  let px = agent.pos.x + 0.28;
  let py = cy;
  for (let i = 1; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const x = agent.pos.x + Math.cos(a) * 0.28;
    const y = cy + Math.sin(a) * 0.11;
    painter.line(px, py, x, y, 0.05, c);
    px = x;
    py = y;
  }
}

function moodColour(mood: number, health: number): [number, number, number, number] {
  if (health < 0.35) return rgba('#8c7d72');
  if (mood > 0.25) return rgba('#e4d6a8');
  if (mood < -0.25) return rgba('#a58f96');
  return rgba('#cfc4ae');
}

/** How much of the action label to show, for the overlay to use. */
export function intentLine(agent: Agent): string {
  const best = agent.deliberation[0];
  return best
    ? `${ACTIONS[agent.action].label} · ${best.score >= 8 ? best.score.toFixed(0) : best.score.toFixed(2)}`
    : ACTIONS[agent.action].label;
}
