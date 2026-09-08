import { useEffect, useRef, useState } from 'react';
import type { Simulation } from '../sim/sim';
import type { PowerDef } from '../sim/powers';
import { ACTIVITIES } from '../sim/activities';
import { drawSigil, sigilFor } from '../sim/sigil';
import { activitiesIn } from '../sim/terms';
import { siteRadius, structureLabel } from '../sim/structures';
import { isFinished } from '../sim/economy';
import { EVENTS, type Agent, type Vec } from '../sim/types';
import { WORLD_H, WORLD_W } from '../sim/world';
import { drawFigure } from './Figure';
import {
  drawAttention,
  drawIntent,
  drawPressure,
  drawProcessions,
  drawTerritory,
} from './Staging';
import { pulse } from '../sim/pulse';

/** Dry-to-lush endpoints per terrain, so the map reads as a landscape in a mood. */
const PALETTE: Record<string, [number[], number[]]> = {
  water: [[13, 26, 38], [26, 58, 78]],
  sand: [[74, 66, 50], [96, 86, 66]],
  grass: [[62, 58, 40], [58, 84, 44]],
  forest: [[38, 42, 28], [36, 62, 34]],
  rock: [[58, 56, 52], [86, 84, 78]],
};

interface Props {
  sim: Simulation;
  power: PowerDef | null;
  onInvoke: (pos: Vec) => void;
  onSelect: (agent: Agent | null) => void;
  /**
   * A place the side panels want looked at. Mutated rather than passed as state
   * so that pointing the camera somewhere does not re-render the whole app.
   */
  look?: { current: Vec | null };
}

export function WorldCanvas({ sim, power, onInvoke, onSelect, look }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const pointer = useRef({ x: 0, y: 0, inside: false });
  const [hover, setHover] = useState<{ agent: Agent; x: number; y: number } | null>(null);
  const [size, setSize] = useState({ w: 960, h: 600, scale: 20 });

  const state = useRef({ sim, power });
  state.current = { sim, power };

  /**
   * The camera. Zoom is a multiplier on the fitted tile size; the centre is in
   * world coordinates. Following somebody simply keeps the centre on them, which
   * is the only way to actually watch one Vesk get on with their day.
   */
  const cam = useRef({ zoom: 1, cx: WORLD_W / 2, cy: WORLD_H / 2, follow: null as string | null });
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const [, forceRender] = useState(0);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const fit = () => {
      const scale = Math.max(
        8,
        Math.floor(Math.min(wrap.clientWidth / WORLD_W, wrap.clientHeight / WORLD_H)),
      );
      setSize({ w: WORLD_W * scale, h: WORLD_H * scale, scale });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      const sim = state.current.sim;

      // Somewhere a panel has asked us to look.
      if (look?.current) {
        cam.current.follow = null;
        cam.current.cx = look.current.x;
        cam.current.cy = look.current.y;
        if (cam.current.zoom < 2) cam.current.zoom = 2.2;
        look.current = null;
      }

      // Keep the camera on whoever is being followed, easing so it does not jerk.
      const followed = cam.current.follow ? sim.agentsById.get(cam.current.follow) : null;
      if (followed?.alive) {
        cam.current.cx += (followed.pos.x - cam.current.cx) * 0.12;
        cam.current.cy += (followed.pos.y - cam.current.cy) * 0.12;
      } else if (cam.current.follow) {
        cam.current.follow = null;
      }
      clampCamera(cam.current, size);

      draw(ctx, sim, state.current.power, size, pointer.current, cam.current);

      const p = pointer.current;
      if (p.inside) {
        const world = screenToWorld(p, size, cam.current);
        const agent = sim.agentAt(world, 1.1 / cam.current.zoom);
        setHover(agent ? { agent, x: p.x, y: p.y } : null);
      } else {
        setHover(null);
      }
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [size, look]);

  // The loudest thing happening, said in words, above the map.
  const headline = pulse(sim)[0] ?? null;

  return (
    <div className="canvas-wrap" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        width={size.w}
        height={size.h}
        onWheel={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const at = { x: e.clientX - rect.left, y: e.clientY - rect.top, inside: true };
          const before = screenToWorld(at, size, cam.current);
          const next = clamp(cam.current.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 1, 6);
          cam.current.zoom = next;
          // Zoom toward the cursor, so the point under the mouse stays put.
          const after = screenToWorld(at, size, cam.current);
          cam.current.cx += before.x - after.x;
          cam.current.cy += before.y - after.y;
          clampCamera(cam.current, size);
          forceRender((n) => n + 1);
        }}
        onMouseDown={(e) => {
          if (power) return;
          const rect = e.currentTarget.getBoundingClientRect();
          drag.current = {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
            cx: cam.current.cx,
            cy: cam.current.cy,
          };
        }}
        onMouseUp={() => {
          drag.current = null;
        }}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          pointer.current = { x, y, inside: true };

          const d = drag.current;
          if (d && (Math.abs(x - d.x) > 3 || Math.abs(y - d.y) > 3)) {
            const s = size.scale * cam.current.zoom;
            cam.current.cx = d.cx - (x - d.x) / s;
            cam.current.cy = d.cy - (y - d.y) / s;
            cam.current.follow = null;
            clampCamera(cam.current, size);
          }
        }}
        onMouseLeave={() => {
          pointer.current.inside = false;
          drag.current = null;
        }}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const at = { x: e.clientX - rect.left, y: e.clientY - rect.top, inside: true };
          const d = drag.current;
          drag.current = null;
          // A drag is not a click.
          if (d && (Math.abs(at.x - d.x) > 3 || Math.abs(at.y - d.y) > 3)) return;

          const world = screenToWorld(at, size, cam.current);
          if (power) {
            onInvoke(world);
            return;
          }
          const agent = sim.agentAt(world, 1.2 / cam.current.zoom);
          onSelect(agent);
          cam.current.follow = agent?.id ?? null;
          if (agent && cam.current.zoom < 2.4) cam.current.zoom = 2.8;
          forceRender((n) => n + 1);
        }}
        onDoubleClick={() => {
          cam.current.follow = null;
          cam.current.zoom = 1;
          cam.current.cx = WORLD_W / 2;
          cam.current.cy = WORLD_H / 2;
          forceRender((n) => n + 1);
        }}
      />

      {headline && headline.weight > 0.62 && (
        <div
          className={`rite-banner ${headline.kind}`}
          onClick={() => {
            if (headline.pos && look) look.current = headline.pos;
          }}
        >
          {headline.text}
        </div>
      )}

      <div className="camera-hint">
        {cam.current.follow
          ? `following ${sim.agentsById.get(cam.current.follow)?.name ?? ''} · double-click to let go`
          : cam.current.zoom > 1.05
            ? 'drag to pan · double-click to pull back'
            : 'scroll to zoom · click somebody to follow them'}
      </div>

      {hover && !power && (
        <div
          className="hover-card"
          style={{ left: Math.min(hover.x + 14, size.w - 250), top: Math.max(8, hover.y - 52) }}
        >
          <em>{hover.agent.name}</em> · {ACTIVITIES[hover.agent.activity].label}
          {hover.agent.religionId
            ? ` · ${sim.religions.get(hover.agent.religionId)?.name ?? ''}`
            : ''}
          <br />
          {hover.agent.beliefs.length
            ? sim.beliefLine(
                hover.agent.beliefs.reduce((a, b) => (a.confidence > b.confidence ? a : b)),
              )
            : 'Believes nothing in particular.'}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- drawing

export interface Camera {
  zoom: number;
  cx: number;
  cy: number;
  follow: string | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Keep the view inside the world, so you cannot pan off into blank space. */
function clampCamera(cam: Camera, size: { w: number; h: number; scale: number }): void {
  const halfW = size.w / (2 * size.scale * cam.zoom);
  const halfH = size.h / (2 * size.scale * cam.zoom);
  cam.cx = halfW * 2 >= WORLD_W ? WORLD_W / 2 : clamp(cam.cx, halfW, WORLD_W - halfW);
  cam.cy = halfH * 2 >= WORLD_H ? WORLD_H / 2 : clamp(cam.cy, halfH, WORLD_H - halfH);
}

function screenToWorld(
  p: { x: number; y: number },
  size: { w: number; h: number; scale: number },
  cam: Camera,
): Vec {
  const s = size.scale * cam.zoom;
  return { x: cam.cx + (p.x - size.w / 2) / s, y: cam.cy + (p.y - size.h / 2) / s };
}

function draw(
  ctx: CanvasRenderingContext2D,
  sim: Simulation,
  power: PowerDef | null,
  size: { w: number; h: number; scale: number },
  pointer: { x: number; y: number; inside: boolean },
  cam: Camera,
): void {
  const s = size.scale * cam.zoom;
  const { world } = sim;
  const light = sim.daylight;

  ctx.save();
  // Everything below draws in world units scaled by s; the camera is just a
  // translation, so nothing else has to know about it.
  ctx.translate(size.w / 2 - cam.cx * s, size.h / 2 - cam.cy * s);
  if (sim.shake > 0.01) {
    const k = sim.shake * 5;
    ctx.translate((Math.random() - 0.5) * k, (Math.random() - 0.5) * k);
  }
  ctx.fillStyle = '#0d0f12';
  ctx.fillRect(cam.cx * s - size.w, cam.cy * s - size.h, size.w * 2, size.h * 2);

  // --- terrain
  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      const tile = world.tiles[world.idx(x, y)];
      ctx.fillStyle = tileColour(tile.terrain, tile.food, tile.moisture, tile.height, grainAt(x, y));
      ctx.fillRect(x * s, y * s, s + 1, s + 1);
      if (tile.scorch > 0.05) {
        ctx.fillStyle = `rgba(24,18,14,${tile.scorch * 0.8})`;
        ctx.fillRect(x * s, y * s, s + 1, s + 1);
      }
    }
  }

  // --- trees, thinned out where they have been cut
  ctx.fillStyle = 'rgba(14,22,12,0.5)';
  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      const tile = world.tiles[world.idx(x, y)];
      if (tile.terrain !== 'forest') continue;
      const g = grainAt(x * 3.1, y * 7.7);
      if (g > 0.55 * (0.3 + tile.timber)) continue;
      const cx = x * s + s * (0.3 + g);
      const cy = y * s + s * (0.3 + grainAt(x * 5.3, y * 2.9) * 0.4);
      const h = s * (0.26 + g * 0.2);
      ctx.beginPath();
      ctx.moveTo(cx, cy - h);
      ctx.lineTo(cx + h * 0.62, cy + h * 0.55);
      ctx.lineTo(cx - h * 0.62, cy + h * 0.55);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Whose ground this is, under everything that stands on it.
  drawTerritory(ctx, sim, s);

  drawStructures(ctx, sim, s);

  for (const event of sim.activeEvents) drawEvent(ctx, sim, event, s);

  if (sim.riteFlash) {
    const t = (sim.riteFlash.until - sim.tick) / 90;
    ctx.strokeStyle = hexAlpha(sim.riteFlash.colour, Math.max(0, t) * 0.9);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sim.riteFlash.pos.x * s, sim.riteFlash.pos.y * s, s * (2 + (1 - t) * 4), 0, Math.PI * 2);
    ctx.stroke();
  }

  // Everything the village is doing as a village, rather than as a scatter of
  // individuals: who is walking where together, and who is being closed in on.
  drawProcessions(ctx, sim, s);
  drawGroups(ctx, sim, s);
  drawLinks(ctx, sim, s);
  drawPressure(ctx, sim, s);
  drawIntent(ctx, sim, s, cam.zoom, cam.follow);

  // --- people
  for (const agent of sim.agents) {
    if (!agent.alive) continue;
    const cx = agent.pos.x * s;
    const cy = agent.pos.y * s;
    const religion = agent.religionId ? sim.religions.get(agent.religionId) : null;
    drawFigure(ctx, agent, cx, cy, s, sim.tick, moodColour(agent.mood, agent.health), religion?.colour ?? null);
    if (sim.selectedId === agent.id) {
      ctx.strokeStyle = '#d9a441';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.55, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (agent.strayingSince !== null) {
      // Somebody who has lost the thread; visible from across the map.
      ctx.strokeStyle = 'rgba(200,90,80,0.6)';
      ctx.setLineDash([2, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.75, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  drawMotes(ctx, sim, s);

  // --- night, and the light people make against it
  drawWeather(ctx, sim, s);
  drawLight(ctx, sim, light, s);

  if (cam.follow) {
    const followed = sim.agentsById.get(cam.follow);
    if (followed?.alive) {
      const fx = followed.pos.x * s;
      const fy = followed.pos.y * s;
      const grd = ctx.createRadialGradient(fx, fy, 0, fx, fy, s * 3.2);
      grd.addColorStop(0, 'rgba(255,236,200,0.16)');
      grd.addColorStop(1, 'rgba(255,236,200,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(fx, fy, s * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawHeads(ctx, sim, s);
  drawLabels(ctx, sim, s);
  drawAttention(ctx, sim, s, loudest(sim));
  drawSpeech(ctx, sim, s);

  ctx.restore();

  if (power && pointer.inside) {
    ctx.strokeStyle = hexAlpha(EVENTS[power.kind].colour, 0.85);
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(pointer.x, pointer.y, power.radius * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** Where the most significant thing on the map is, if there is one. */
function loudest(sim: Simulation): Vec | null {
  const top = pulse(sim)[0];
  return top && top.weight > 0.6 ? top.pos : null;
}

// ------------------------------------------------------------- structures

function drawStructures(ctx: CanvasRenderingContext2D, sim: Simulation, s: number): void {
  for (const structure of sim.structures) {
    const religion = structure.religionId ? sim.religions.get(structure.religionId) : null;
    const cx = structure.pos.x * s;
    const cy = structure.pos.y * s;

    switch (structure.kind) {
      case 'field': {
        // Furrows that green up and then go gold.
        const ripeness = structure.stock;
        const r = s * 1.35;
        ctx.fillStyle = `rgb(${Math.round(72 + ripeness * 90)},${Math.round(66 + ripeness * 54)},${Math.round(40 + ripeness * 6)})`;
        ctx.fillRect(cx - r, cy - r * 0.75, r * 2, r * 1.5);
        ctx.strokeStyle = 'rgba(30,26,18,0.4)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 5; i++) {
          const fy = cy - r * 0.75 + (i + 0.5) * ((r * 1.5) / 5);
          ctx.beginPath();
          ctx.moveTo(cx - r, fy);
          ctx.lineTo(cx + r, fy);
          ctx.stroke();
        }
        if (ripeness >= 1) {
          ctx.fillStyle = 'rgba(226,196,96,0.85)';
          for (let i = 0; i < 8; i++) {
            const gx = cx - r + grainAt(i * 3.7, structure.pos.x) * r * 2;
            const gy = cy - r * 0.7 + grainAt(i * 1.9, structure.pos.y) * r * 1.4;
            ctx.fillRect(gx, gy - s * 0.16, 1.5, s * 0.16);
          }
        }
        break;
      }

      case 'house': {
        const done = isFinished(structure);
        const w = s * 1.3;
        const h = s * 0.95;
        ctx.fillStyle = done ? '#5b4a36' : '#463b2c';
        ctx.fillRect(cx - w / 2, cy - h * 0.35, w, h * 0.6);
        ctx.fillStyle = done ? '#7a5f42' : '#4f4433';
        ctx.beginPath();
        ctx.moveTo(cx - w * 0.6, cy - h * 0.35);
        ctx.lineTo(cx, cy - h * 0.95);
        ctx.lineTo(cx + w * 0.6, cy - h * 0.35);
        ctx.closePath();
        ctx.fill();
        if (!done) {
          ctx.strokeStyle = 'rgba(200,180,140,0.4)';
          ctx.setLineDash([3, 3]);
          ctx.strokeRect(cx - w / 2, cy - h * 0.95, w, h * 1.2);
          ctx.setLineDash([]);
        } else {
          ctx.fillStyle = '#2a2118';
          ctx.fillRect(cx - w * 0.12, cy - h * 0.05, w * 0.24, h * 0.3);
        }
        break;
      }

      case 'fire': {
        const lit = structure.stock > 0;
        ctx.fillStyle = '#4a3a28';
        ctx.fillRect(cx - s * 0.3, cy + s * 0.1, s * 0.6, s * 0.14);
        if (lit) {
          const flick = 0.75 + Math.sin(sim.tick * 0.4 + structure.pos.x) * 0.25;
          ctx.fillStyle = `rgba(230,150,60,${0.85 * flick})`;
          ctx.beginPath();
          ctx.moveTo(cx, cy - s * (0.45 * flick));
          ctx.lineTo(cx + s * 0.22, cy + s * 0.12);
          ctx.lineTo(cx - s * 0.22, cy + s * 0.12);
          ctx.closePath();
          ctx.fill();
        }
        break;
      }

      case 'forbidden': {
        const r = siteRadius(structure) * s;
        ctx.strokeStyle = 'rgba(150,80,72,0.5)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(60,26,26,0.16)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(170,110,100,0.75)';
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          ctx.beginPath();
          ctx.moveTo(px, py + s * 0.28);
          ctx.lineTo(px, py - s * 0.28);
          ctx.stroke();
        }
        break;
      }

      default: {
        const colour =
          structure.kind === 'ward' ? '#b4574a'
          : structure.kind === 'decoy' ? '#c9b98f'
          : religion?.colour ?? '#8a8578';

        ctx.strokeStyle = hexAlpha(colour, 0.26);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, s * 1.7, 0, Math.PI * 2);
        ctx.stroke();

        if (structure.kind === 'cairn') {
          const stones = Math.max(2, Math.round(structure.size * 2));
          for (let i = 0; i < stones; i++) {
            const w = s * (0.55 - i * 0.06);
            ctx.fillStyle = i === stones - 1 ? colour : '#6d675c';
            ctx.fillRect(cx - w / 2, cy + s * 0.35 - (i + 1) * s * 0.22, w, s * 0.2);
          }
          // The mark of whatever idea this cairn is for.
          if (structure.lineage) {
            drawSigil(ctx, sigilFor(structure.lineage), cx, cy - s * 1.1, s * 0.34, colour);
          }
        } else if (structure.kind === 'ward') {
          const h = s * (0.5 + structure.size * 0.22);
          ctx.strokeStyle = colour;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx, cy + s * 0.3);
          ctx.lineTo(cx, cy - h);
          ctx.moveTo(cx - s * 0.28, cy - h * 0.6);
          ctx.lineTo(cx + s * 0.28, cy - h * 0.6);
          ctx.stroke();
        } else {
          const h = s * (0.55 + structure.size * 0.2);
          ctx.strokeStyle = colour;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx, cy + s * 0.35);
          ctx.lineTo(cx, cy - h * 0.55);
          ctx.moveTo(cx - s * 0.36, cy - h * 0.2);
          ctx.lineTo(cx + s * 0.36, cy - h * 0.2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx, cy - h * 0.78, s * 0.2, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
  }
}

/** Unobtrusive names, so the map reads as a place rather than a scatter of marks. */
function drawLabels(ctx: CanvasRenderingContext2D, sim: Simulation, s: number): void {
  ctx.font = `${Math.max(8, s * 0.42)}px "Iowan Old Style", Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const structure of sim.structures) {
    if (structure.kind === 'house' || structure.kind === 'field') continue;
    const label = structure.name ?? structureLabel(structure);
    const cx = structure.pos.x * s;
    const cy =
      structure.pos.y * s + (structure.kind === 'forbidden' ? siteRadius(structure) * s + s * 0.7 : s * 1.15);
    ctx.fillStyle =
      structure.kind === 'forbidden' ? 'rgba(214,150,142,0.75)' : 'rgba(214,205,186,0.6)';
    ctx.fillText(label, cx, cy);
  }
  ctx.textAlign = 'left';
}

// ------------------------------------------------------------------ light

/**
 * Night, and the light people make against it. Houses and fires burn holes in
 * the dark, which is most of what makes a village look like a village.
 */
function drawLight(
  ctx: CanvasRenderingContext2D,
  sim: Simulation,
  light: number,
  s: number,
): void {
  const dark = 1 - light;
  if (dark < 0.03) return;

  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const shade = Math.round(255 * (1 - dark * 0.6));
  ctx.fillStyle = `rgb(${Math.round(shade * 0.82)},${Math.round(shade * 0.86)},${Math.min(255, Math.round(shade * 1.08))})`;
  ctx.fillRect(-WORLD_W * s, -WORLD_H * s, WORLD_W * s * 3, WORLD_H * s * 3);
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const structure of sim.structures) {
    let radius = 0;
    let strength = 0;
    if (structure.kind === 'fire' && structure.stock > 0) {
      radius = s * 5 * Math.min(1, 0.5 + structure.stock / 3);
      strength = 0.5;
    } else if (structure.kind === 'house' && isFinished(structure)) {
      radius = s * 2.4;
      strength = 0.22;
    }
    if (!radius) continue;

    const cx = structure.pos.x * s;
    const cy = structure.pos.y * s;
    const flick = structure.kind === 'fire' ? 0.85 + Math.sin(sim.tick * 0.35 + cx) * 0.15 : 1;
    const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grd.addColorStop(0, `rgba(255,186,96,${strength * dark * flick})`);
    grd.addColorStop(1, 'rgba(255,186,96,0)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------------------------ heads

/** What everybody is doing and feeling, above their heads. */
function drawHeads(ctx: CanvasRenderingContext2D, sim: Simulation, s: number): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const agent of sim.agents) {
    if (!agent.alive) continue;
    const cx = agent.pos.x * s;
    const top = agent.pos.y * s - s * 0.75;

    // The activity icon, always on, so the whole village reads at a glance.
    const belief = agent.beliefs.some(
      (b) => b.confidence > 0.3 && activitiesIn(b.subject).includes(agent.activity),
    );
    ctx.font = `${Math.max(8, s * 0.5)}px Georgia, serif`;
    ctx.fillStyle = belief ? '#e6c26a' : 'rgba(215,208,190,0.62)';
    ctx.fillText(ACTIVITIES[agent.activity].glyph, cx, top);

    // Whichever god is loudest in their head right now.
    const godly = agent.beliefs.find((b) => b.deityId && b.confidence > 0.45);
    if (godly?.deityId) {
      drawSigil(ctx, sigilFor(godly.deityId), cx + s * 0.55, top - s * 0.1, s * 0.22, '#d9a441');
    }

    if (agent.feel) {
      const mark =
        agent.feel.kind === 'fear' ? '!'
        : agent.feel.kind === 'epiphany' ? '✦'
        : agent.feel.kind === 'anger' ? '≠'
        : '?';
      const colour =
        agent.feel.kind === 'fear' ? '#e0705f'
        : agent.feel.kind === 'epiphany' ? '#ffd98a'
        : agent.feel.kind === 'anger' ? '#c96a5a'
        : '#9fb4c4';
      ctx.font = `bold ${Math.max(9, s * 0.6)}px Georgia, serif`;
      ctx.fillStyle = colour;
      ctx.fillText(mark, cx - s * 0.55, top - s * 0.05);
    }

    if (agent.news) {
      ctx.font = `bold ${Math.max(9, s * 0.55)}px Georgia, serif`;
      ctx.fillStyle = '#d9a441';
      ctx.fillText('!', cx, top - s * 0.45);
    }

    if (agent.veneration > 0.3) {
      ctx.strokeStyle = `rgba(217,164,65,${0.35 + agent.veneration * 0.5})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, agent.pos.y * s - s * 0.32, s * 0.4, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.stroke();
    }
  }
  ctx.textAlign = 'left';
}

function drawMotes(ctx: CanvasRenderingContext2D, sim: Simulation, s: number): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const mote of sim.motes) {
    const age = (sim.tick - mote.born) / 26;
    if (age > 1) continue;
    const rise = age * s * 1.1;
    const alpha = (1 - age) * (mote.loud ? 1 : 0.4);
    if (mote.loud) {
      ctx.fillStyle = hexAlpha(mote.colour, alpha);
      ctx.font = `${Math.max(9, s * 0.55)}px Georgia, serif`;
      ctx.fillText(mote.glyph, mote.pos.x * s, mote.pos.y * s - s * 0.9 - rise);
    } else {
      ctx.fillStyle = hexAlpha(mote.colour, alpha * 0.9);
      ctx.fillRect(mote.pos.x * s - 1, mote.pos.y * s - s * 0.9 - rise, 2, 2);
    }
  }
  ctx.textAlign = 'left';
}

function drawGroups(ctx: CanvasRenderingContext2D, sim: Simulation, s: number): void {
  for (const group of sim.groupActs) {
    const age = (sim.tick - group.born) / 36;
    if (age > 1) continue;
    const alpha = (1 - age) * 0.75;
    const cx = group.centre.x * s;
    const cy = group.centre.y * s;
    ctx.strokeStyle = `rgba(217,164,65,${alpha * 0.7})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, s * (1.2 + age * 1.6), 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(217,164,65,${alpha * 0.4})`;
    for (const member of group.members) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(member.x * s, member.y * s);
      ctx.stroke();
    }
  }
}

function drawLinks(ctx: CanvasRenderingContext2D, sim: Simulation, s: number): void {
  for (const link of sim.links) {
    const age = (sim.tick - link.born) / 30;
    if (age > 1) continue;
    // Weight comes from how loud the exchange actually was, not from what kind
    // of exchange it is called - a muttered disagreement and a stand-up row are
    // the same kind of line at different thicknesses.
    ctx.strokeStyle = hexAlpha(link.colour, (1 - age) * (0.45 + link.heat * 0.55));
    ctx.lineWidth = 0.8 + link.heat * 2.4;
    ctx.setLineDash(link.kind === 'convert' ? [] : [3, 3]);
    ctx.beginPath();
    ctx.moveTo(link.from.x * s, link.from.y * s);
    ctx.lineTo(link.to.x * s, link.to.y * s);
    ctx.stroke();
    ctx.setLineDash([]);

    if (link.kind === 'quarrel') {
      const mx = ((link.from.x + link.to.x) / 2) * s;
      const my = ((link.from.y + link.to.y) / 2) * s;
      ctx.fillStyle = hexAlpha(link.colour, (1 - age) * 0.9);
      ctx.font = `bold ${Math.max(9, s * 0.55)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText('≠', mx, my);
      ctx.textAlign = 'left';
    }
  }
}

function drawSpeech(
  ctx: CanvasRenderingContext2D,
  sim: Simulation,
  s: number,
): void {
  ctx.font = '11px "Iowan Old Style", Georgia, serif';
  ctx.textBaseline = 'middle';
  const placed: { x: number; y: number; w: number }[] = [];

  for (const agent of sim.agents) {
    if (!agent.alive || !agent.says || placed.length >= 4) continue;
    const text = agent.says.text;
    const w = ctx.measureText(text).width + 10;
    const x = agent.pos.x * s - w / 2;
    const y = agent.pos.y * s - s * 1.5;
    // Generous, because a wall of overlapping speech is worse than fewer voices.
    if (placed.some((p) => Math.abs(p.y - y) < 30 && x < p.x + p.w + 10 && p.x < x + w + 10)) continue;
    placed.push({ x, y, w });

    ctx.fillStyle = 'rgba(14,16,20,0.88)';
    ctx.fillRect(x, y - 9, w, 18);
    ctx.fillStyle = '#ddd5c4';
    ctx.fillText(text, x + 5, y);
  }
}

// ----------------------------------------------------------------- events

function drawEvent(
  ctx: CanvasRenderingContext2D,
  sim: Simulation,
  event: Simulation['activeEvents'][number],
  s: number,
): void {
  const age = (sim.tick - event.born) / 70;
  if (age > 1) return;
  const fade = 1 - age;
  const cx = event.pos.x * s;
  const cy = event.pos.y * s;
  const colour = EVENTS[event.kind].colour;

  switch (event.kind) {
    case 'lightning': {
      if (age < 0.1) {
        ctx.fillStyle = `rgba(255,252,230,${(0.1 - age) * 3})`;
        ctx.fillRect(cx - ctx.canvas.width, cy - ctx.canvas.height, ctx.canvas.width * 2, ctx.canvas.height * 2);
        ctx.strokeStyle = '#fffbe0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, 0);
        let y = 0;
        while (y < cy) {
          y += cy / 6;
          ctx.lineTo(cx + (Math.random() - 0.5) * s * 2.5, y);
        }
        ctx.stroke();
      }
      ring(ctx, cx, cy, s * 2 * (0.4 + age), colour, fade * 0.9);
      return;
    }
    case 'sunbeam': {
      const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, event.radius * s);
      grd.addColorStop(0, `rgba(255,228,160,${fade * 0.55})`);
      grd.addColorStop(1, 'rgba(255,228,160,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(cx, cy, event.radius * s, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    case 'rainbow': {
      const bands = ['#e06a6a', '#e0a24a', '#e0d24a', '#6fbf6f', '#5c92d6', '#9a6fd0'];
      ctx.lineWidth = Math.max(2, s * 0.16);
      bands.forEach((band, i) => {
        ctx.strokeStyle = hexAlpha(band, fade * 0.8);
        ctx.beginPath();
        ctx.arc(cx, cy + event.radius * s * 0.5, event.radius * s * (0.9 - i * 0.07), Math.PI, 0);
        ctx.stroke();
      });
      return;
    }
    case 'quake': {
      for (let i = 0; i < 3; i++) {
        ring(ctx, cx, cy, event.radius * s * (age + i * 0.28), colour, fade * 0.6);
      }
      return;
    }
    case 'death': {
      ring(ctx, cx, cy, s * (1 + age * 3), '#c2a3c2', fade * 0.8);
      return;
    }
    default: {
      ctx.fillStyle = hexAlpha(colour, fade * 0.16);
      ctx.beginPath();
      ctx.arc(cx, cy, event.radius * s, 0, Math.PI * 2);
      ctx.fill();
      ring(ctx, cx, cy, event.radius * s * (0.3 + age * 0.8), colour, fade * 0.7);
    }
  }
}

function ring(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  colour: string,
  alpha: number,
): void {
  ctx.strokeStyle = hexAlpha(colour, alpha);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1, r), 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * The sky, drawn where it actually is. Cloud throws a soft shadow that slides
 * across the ground, and rain falls only under the cells carrying it, so you can
 * watch a shower cross the fields and miss the seep entirely.
 */
function drawWeather(ctx: CanvasRenderingContext2D, sim: Simulation, s: number): void {
  const { temp, cells } = sim.weather;

  for (const cell of cells) {
    if (cell.strength <= 0.01) continue;
    const cx = cell.pos.x * s;
    const cy = cell.pos.y * s;
    const r = cell.radius * s;

    const shade = 0.16 + cell.wet * 0.3;
    const grd = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
    grd.addColorStop(0, `rgba(24,30,40,${shade * cell.strength})`);
    grd.addColorStop(1, 'rgba(24,30,40,0)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    if (cell.wet < 0.45) continue;
    const drops = Math.floor(cell.wet * cell.strength * cell.radius * 9);
    ctx.strokeStyle = `rgba(150,185,215,${0.1 + cell.wet * cell.strength * 0.3})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < drops; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * r * 0.85;
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 2, y + 7);
    }
    ctx.stroke();
  }

  // The season colours the whole world; weather is only ever somewhere.
  if (temp < -0.2 || temp > 0.35) {
    ctx.fillStyle =
      temp < -0.2
        ? `rgba(120,160,200,${Math.min(0.16, -temp * 0.16)})`
        : `rgba(200,140,70,${Math.min(0.13, (temp - 0.35) * 0.2)})`;
    ctx.fillRect(-WORLD_W * s, -WORLD_H * s, WORLD_W * s * 3, WORLD_H * s * 3);
  }
}

// ------------------------------------------------------------------ colour

function tileColour(
  terrain: string,
  food: number,
  moisture: number,
  height: number,
  grain: number,
): string {
  const [dry, lush] = PALETTE[terrain] ?? PALETTE.rock;
  const t =
    terrain === 'water'
      ? Math.min(1, Math.max(0, (height - 0.05) * 3))
      : terrain === 'grass' || terrain === 'forest'
        ? food * 0.75 + moisture * 0.25
        : height;

  const g = (grain - 0.5) * 10;
  return `rgb(${clamp255(dry[0] + (lush[0] - dry[0]) * t + g)},${clamp255(
    dry[1] + (lush[1] - dry[1]) * t + g,
  )},${clamp255(dry[2] + (lush[2] - dry[2]) * t + g)})`;
}

/** Stable per-tile pseudo-random, so the grain does not crawl between frames. */
function grainAt(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

function moodColour(mood: number, health: number): string {
  if (health < 0.35) return '#8c7d72';
  if (mood > 0.25) return '#e4d6a8';
  if (mood < -0.25) return '#a58f96';
  return '#cfc4ae';
}

function hexAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, alpha))})`;
}
