import { ACTIONS } from '../../sim/actions';
import { dist } from '../../sim/rng';
import { siteRadius } from '../../sim/structures';
import { isFinished } from '../../sim/economy';
import { gameStirring } from '../../sim/hunting';
import { moonAt } from '../../sim/time';
import { EVENTS, type ActivityId, type Agent, type Vec } from '../../sim/types';
import { WORLD_H, WORLD_W } from '../../sim/world';
import { drawVesk, painterSink } from '../vesk';
import { livePulse } from '../shown';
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
  /**
   * The moon lights the ground, a little. A full-moon night is visibly paler and
   * bluer than a dark-moon night, which is what lets a calendar superstition be
   * about something anybody watching can see.
   */
  const fullness = 1 - Math.abs(moonAt(sim.tick) - 0.5) * 2;
  const moonlight = (1 - light) * fullness * 0.1;
  const ambient = 0.32 + light * 0.68 + moonlight;
  // Low sun: the edges of the day run warm, so dawn and dusk read as their own
  // parts of the day rather than as a dimmer switch.
  const low = light > 0.04 && light < 0.62 ? Math.sin(((light - 0.04) / 0.58) * Math.PI) * 0.1 : 0;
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

      r = r * (1 + low * 1.2);
      gr = gr * (1 + low * 0.35);
      b = b * (1 - low * 0.6) + moonlight * 120;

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
  cam: { zoom: number; follow: string | null; px?: number },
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

  paintWildlife(painter, sim);
  paintTerritory(painter, sim);
  paintStructures(painter, sim);
  for (const event of sim.activeEvents) paintEvent(painter, sim, event);
  paintGatherings(painter, sim);
  paintLinks(painter, sim);
  paintPressure(painter, sim);

  for (const agent of sim.agents) {
    if (!agent.alive) continue;
    paintFigure(painter, sim, agent, cam.px ?? 30);
  }

  paintWeather(painter, sim);

  // --- what people make against the dark, drawn additively
  if (dark > 0.03) {
    for (const structure of sim.structures) {
      let radius = 0;
      let strength = 0;
      if (structure.kind === 'fire' && structure.stock > 0) {
        radius = 3.6 * Math.min(1, 0.5 + structure.stock / 3);
        strength = 0.42;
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
          glow.disc(followed.pos.x, followed.pos.y, 2.2 * (ring / 3), [1, 0.93, 0.78, 0.05], 14);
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
    // A faint wash, never a stain: it should tint the ground, not hide the
    // people standing on it.
    const strength = 0.012 + (members.length / Math.max(6, sim.living.length)) * 0.035;
    const c = rgba(religion.colour, strength);
    painter.disc(centre.x, centre.y, spread, c, 22);
    painter.disc(religion.holySite.x, religion.holySite.y, Math.min(3, spread * 0.4), c, 18);
  }
}

// --------------------------------------------------------------- structures

function paintStructures(painter: Painter, sim: Simulation): void {
  const ringed: Vec[] = [];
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
        // Belief-built places cluster; one boundary ring for a cluster is enough.
        if (!ringed.some((p) => dist(p, structure.pos) < 2.6)) {
          ringed.push(structure.pos);
          painter.ring(cx, cy, 1.7, 0.05, rgba(colour, 0.16), 22);
        }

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

/**
 * Gatherings and processions, at most one ring per place, and only while the
 * thing is actually happening. Everything here is faint on purpose: the Vesk
 * doing it are the picture, the ring only says they are doing it together.
 */
function paintGatherings(painter: Painter, sim: Simulation): void {
  const drawn: Vec[] = [];
  const taken = (p: Vec) => drawn.some((q) => dist(q, p) < 4);

  // Group acts: still going if two or more are at it, here, now.
  const recent = [...sim.groupActs].sort((a, b) => b.born - a.born);
  for (const group of recent) {
    if (taken(group.centre)) continue;
    let doing = 0;
    for (const a of sim.living) {
      if (a.activity === group.activity && dist(a.pos, group.centre) < 3.2) doing++;
    }
    if (doing < 2) continue;
    drawn.push(group.centre);
    painter.ring(group.centre.x, group.centre.y, 1.4, 0.045, [0.85, 0.64, 0.25, 0.22], 26);
  }

  // Processions: three or more walking to the same place.
  const walks: { at: Vec; walkers: Agent[] }[] = [];
  for (const agent of sim.living) {
    if (!agent.target) continue;
    const found = walks.find((g) => dist(g.at, agent.target!) < 3);
    if (found) found.walkers.push(agent);
    else walks.push({ at: { ...agent.target }, walkers: [agent] });
  }
  for (const walk of walks) {
    if (walk.walkers.length < 3) continue;
    const colour = sim.religions.get(walk.walkers[0].religionId ?? '')?.colour ?? '#c9b98f';
    const line = rgba(colour, 0.12);
    for (const walker of walk.walkers) {
      painter.line(walker.pos.x, walker.pos.y, walk.at.x, walk.at.y, 0.04, line);
    }
    if (taken(walk.at)) continue;
    drawn.push(walk.at);
    painter.ring(walk.at.x, walk.at.y, 1.1, 0.045, rgba(colour, 0.24), 24);
  }
}

function paintLinks(painter: Painter, sim: Simulation): void {
  for (const link of sim.links) {
    const age = (sim.tick - link.born) / 72;
    if (age > 1) continue;
    const dx = link.to.x - link.from.x;
    const dy = link.to.y - link.from.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;

    if (link.kind === 'scold') {
      // Short and hard: a thrust most of the way across with a head on it, and
      // gone quickly. Being told off is not a conversation.
      if (age > 0.6) continue;
      const fade = 1 - age / 0.6;
      const reach = Math.min(len * 0.78, len - 0.35);
      const tx = link.from.x + ux * reach;
      const ty = link.from.y + uy * reach;
      const c: [number, number, number, number] = [0.84, 0.34, 0.27, 0.9 * fade];
      painter.line(link.from.x, link.from.y, tx, ty, 0.11 + link.heat * 0.06, c);
      const back = 0.32;
      const wide = 0.18;
      painter.tri(
        tx + ux * 0.18, ty + uy * 0.18,
        tx - ux * back + -uy * wide, ty - uy * back + ux * wide,
        tx - ux * back + uy * wide, ty - uy * back - ux * wide,
        c,
      );
      continue;
    }

    if (link.kind === 'copy') {
      // Faint and broken, model to imitator: nothing was said, one of them was
      // watching the other.
      const c = rgba('#d8c99a', (1 - age) * 0.42);
      const dash = 0.28;
      for (let d = 0.2; d < len - 0.2; d += dash * 2) {
        const e = Math.min(len - 0.2, d + dash);
        painter.line(
          link.from.x + ux * d, link.from.y + uy * d,
          link.from.x + ux * e, link.from.y + uy * e,
          0.045, c,
        );
      }
      continue;
    }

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
    painter.ring(agent.pos.x, agent.pos.y, r, 0.04 + p * 0.05,
      [0.78, 0.31, 0.26, 0.1 + p * 0.3], 26);
  }
}

function paintAttention(painter: Painter, sim: Simulation): void {
  const top = livePulse(sim)[0];
  if (!top?.pos || top.weight < 0.6) return;
  const t = (sim.tick % 216) / 216;
  painter.ring(top.pos.x, top.pos.y, 1.5 + t * 3, 0.05, [0.85, 0.64, 0.25, (1 - t) * 0.28], 26);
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

// ----------------------------------------------------------------- wildlife

/**
 * Game and fish, barely there.
 *
 * Not a herd to count - a hint of where the living is, so a hunter walking out
 * is visibly walking *towards* something, and ground hunted bare visibly goes
 * quiet. Game is drawn as a few small bodies that show more at dawn and dusk,
 * when it is actually moving; fish as rings breaking the surface of the
 * shallows. Both are hashed per tile, so they stay put rather than flickering,
 * and both thin out exactly as the stock does.
 */
function paintWildlife(painter: Painter, sim: Simulation): void {
  const { world } = sim;
  const stirring = gameStirring(sim.tick);
  const seen = Math.min(1, sim.daylight * 1.4) * (stirring - 0.45);
  const body = rgba('#6e5a3e', 0.55 * Math.max(0, seen));
  const ripple = rgba('#d4e4ec', 0.22);
  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      const tile = world.tiles[world.idx(x, y)];
      const g = grainAt(x * 9.7 + 3.3, y * 4.1 + 1.7);
      if (tile.terrain === 'water') {
        if (tile.fish < 0.3 || g > tile.fish * 0.05) continue;
        // Each ring has its own beat, so the shallows shimmer rather than pulse.
        const beat = ((sim.tick * 0.012 + g * 37) % 1 + 1) % 1;
        if (beat > 0.6) continue;
        painter.ring(x + 0.5, y + 0.5, 0.08 + beat * 0.35, 0.03, [ripple[0], ripple[1], ripple[2], ripple[3] * (1 - beat / 0.6)], 10);
        continue;
      }
      if (seen <= 0 || tile.game < 0.35 || g > tile.game * 0.035) continue;
      // A little drift through the day, so they are grazing, not planted.
      const wander = grainAt(x * 2.3, y * 6.1) * Math.PI * 2 + sim.tick * 0.0015;
      const cx = x + 0.5 + Math.cos(wander) * 0.3;
      const cy = y + 0.5 + Math.sin(wander) * 0.2;
      painter.disc(cx, cy, 0.09, body, 6);
      painter.disc(cx + 0.1 * Math.sign(Math.cos(wander) || 1), cy - 0.05, 0.05, body, 5);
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
function paintFigure(painter: Painter, sim: Simulation, agent: Agent, px: number): void {
  const religion = agent.religionId ? sim.religions.get(agent.religionId) : null;
  // A rite in progress is posed by the step they are on, whatever the last
  // recorded act was, so "clap, clap, clap, then out after game" reads as
  // clapping until the clapping is done.
  const act = riteAct(agent) ?? agent.activity;
  const selected = sim.selectedId === agent.id;
  if (selected) {
    painter.disc(agent.pos.x, agent.pos.y + FOOT, 0.62, rgba('#d9a441', 0.16), 20);
    painter.ring(agent.pos.x, agent.pos.y + FOOT, 0.62, 0.06, rgba('#d9a441', 0.9), 24);
  }
  if (religion) haloRing(painter, agent, religion.colour);
  if (agent.strayingSince !== null) {
    painter.ring(agent.pos.x, agent.pos.y + FOOT, 0.75, 0.05, [0.78, 0.35, 0.31, 0.6], 18);
  }

  drawVesk(
    painterSink(painter),
    { ...agent, walking: agent.target !== null },
    act,
    sim.tick,
    { x: agent.pos.x, y: agent.pos.y + FOOT, size: FIGURE_SIZE, px, light: 0.55 + sim.daylight * 0.45 },
  );

  // Eyes on the sky: a faint broken line up from the head, so a field of Vesk
  // all waiting on the same answer is visible from across the map.
  if (agent.feel?.kind === 'watch' && sim.tick <= agent.feel.until) {
    for (let i = 0; i < 4; i++) {
      const y0 = agent.pos.y - 0.9 - i * 0.28;
      painter.line(agent.pos.x, y0, agent.pos.x, y0 - 0.14, 0.035, [0.72, 0.8, 0.88, 0.32 * (1 - i / 4)]);
    }
  }
}

/** Figures stand a little below the tile centre, so their feet are on it. */
const FOOT = 0.32;
/** A Vesk is drawn a bit larger than a tile, so a pose reads at village zoom. */
const FIGURE_SIZE = 1.35;

/** The act a rite in progress is on, if there is one. */
export function riteAct(agent: Agent): ActivityId | null {
  const rite = agent.rite;
  if (!rite || rite.step >= rite.acts.length) return null;
  return rite.acts[Math.max(0, rite.step)] ?? null;
}

function haloRing(painter: Painter, agent: Agent, colour: string): void {
  const c = rgba(colour, 0.16 + agent.devotion * 0.3);
  const cy = agent.pos.y + FOOT + 0.02;
  let px = agent.pos.x + 0.5;
  let py = cy;
  for (let i = 1; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const x = agent.pos.x + Math.cos(a) * 0.5;
    const y = cy + Math.sin(a) * 0.16;
    painter.line(px, py, x, y, 0.05, c);
    px = x;
    py = y;
  }
}

/** How much of the action label to show, for the overlay to use. */
export function intentLine(agent: Agent): string {
  // Scores stay in the inspector's "why" view; the map shows only what they are doing.
  return ACTIONS[agent.action].label;
}
