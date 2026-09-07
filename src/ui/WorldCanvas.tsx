import { useEffect, useRef, useState } from 'react';
import type { Simulation } from '../sim/sim';
import type { PowerDef } from '../sim/powers';
import { EVENTS, type Agent, type Vec } from '../sim/types';
import { WORLD_H, WORLD_W } from '../sim/world';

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
}

export function WorldCanvas({ sim, power, onInvoke, onSelect }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number; inside: boolean }>({ x: 0, y: 0, inside: false });
  const [hover, setHover] = useState<{ agent: Agent; x: number; y: number } | null>(null);
  const [size, setSize] = useState({ w: 960, h: 600, scale: 20 });

  // Latest props for the animation loop, which is set up once.
  const state = useRef({ sim, power, onSelect });
  state.current = { sim, power, onSelect };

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
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      draw(ctx, state.current.sim, state.current.power, size, pointer.current);

      // Hover read-out lives here so it tracks agents as they move.
      const p = pointer.current;
      if (p.inside) {
        const world = { x: p.x / size.scale, y: p.y / size.scale };
        const agent = state.current.sim.agentAt(world, 1.1);
        setHover(agent ? { agent, x: p.x, y: p.y } : null);
      } else {
        setHover(null);
      }
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [size]);

  const toWorld = (event: React.MouseEvent): Vec => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / size.scale,
      y: (event.clientY - rect.top) / size.scale,
    };
  };

  const rite = [...sim.religions.values()].find((r) => r.riteState === 'gathering');

  return (
    <div className="canvas-wrap" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        width={size.w}
        height={size.h}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          pointer.current = {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
            inside: true,
          };
        }}
        onMouseLeave={() => {
          pointer.current.inside = false;
        }}
        onClick={(e) => {
          const world = toWorld(e);
          if (power) {
            onInvoke(world);
            return;
          }
          onSelect(sim.agentAt(world, 1.2));
        }}
      />

      {rite && (
        <div className="rite-banner">
          {rite.name} are gathering at the high place
        </div>
      )}

      {hover && !power && (
        <div
          className="hover-card"
          style={{
            left: Math.min(hover.x + 14, size.w - 250),
            top: Math.max(8, hover.y - 46),
          }}
        >
          <em>{hover.agent.name}</em>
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

function draw(
  ctx: CanvasRenderingContext2D,
  sim: Simulation,
  power: PowerDef | null,
  size: { w: number; h: number; scale: number },
  pointer: { x: number; y: number; inside: boolean },
): void {
  const s = size.scale;
  const { world } = sim;

  ctx.save();
  if (sim.shake > 0.01) {
    const k = sim.shake * 5;
    ctx.translate((Math.random() - 0.5) * k, (Math.random() - 0.5) * k);
  }

  // --- terrain
  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      const tile = world.tiles[world.idx(x, y)];
      ctx.fillStyle = tileColour(
        tile.terrain,
        tile.food,
        tile.moisture,
        tile.height,
        grainAt(x, y),
      );
      ctx.fillRect(x * s, y * s, s + 1, s + 1);
      if (tile.scorch > 0.05) {
        ctx.fillStyle = `rgba(24,18,14,${tile.scorch * 0.8})`;
        ctx.fillRect(x * s, y * s, s + 1, s + 1);
      }
    }
  }

  // --- tree texture, sparse enough to read as woodland rather than wallpaper
  ctx.fillStyle = 'rgba(14,22,12,0.5)';
  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      const tile = world.tiles[world.idx(x, y)];
      if (tile.terrain !== 'forest') continue;
      const g = grainAt(x * 3.1, y * 7.7);
      if (g > 0.55) continue;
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

  // --- places that exist because of something people believe
  for (const structure of sim.structures) {
    const religion = structure.religionId ? sim.religions.get(structure.religionId) : null;
    const cx = structure.pos.x * s;
    const cy = structure.pos.y * s;
    const size = structure.size;

    if (structure.kind === 'forbidden') {
      // Closed ground: a dashed boundary and a ring of stakes. Nobody crosses it.
      const r = (2 + size * 1.4) * s;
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
      continue;
    }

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
      const stones = Math.max(2, Math.round(size * 2));
      for (let i = 0; i < stones; i++) {
        const w = s * (0.55 - i * 0.06);
        ctx.fillStyle = i === stones - 1 ? colour : '#6d675c';
        ctx.fillRect(cx - w / 2, cy + s * 0.35 - (i + 1) * s * 0.22, w, s * 0.2);
      }
    } else if (structure.kind === 'ward') {
      // A post with a crossbar, driven in where the thing struck.
      const h = s * (0.5 + size * 0.22);
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy + s * 0.3);
      ctx.lineTo(cx, cy - h);
      ctx.moveTo(cx - s * 0.28, cy - h * 0.6);
      ctx.lineTo(cx + s * 0.28, cy - h * 0.6);
      ctx.stroke();
    } else {
      // A crude figure, standing out on its own with its arms out.
      const h = s * (0.55 + size * 0.2);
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

  // --- events
  for (const event of sim.activeEvents) {
    drawEvent(ctx, sim, event, s);
  }

  if (sim.riteFlash) {
    const t = (sim.riteFlash.until - sim.tick) / 90;
    ctx.strokeStyle = hexAlpha(sim.riteFlash.colour, Math.max(0, t) * 0.9);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sim.riteFlash.pos.x * s, sim.riteFlash.pos.y * s, s * (2 + (1 - t) * 4), 0, Math.PI * 2);
    ctx.stroke();
  }

  // --- a group doing the same thing at the same time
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

  // --- an idea passing from one person to another
  for (const link of sim.links) {
    const age = (sim.tick - link.born) / 30;
    if (age > 1) continue;
    ctx.strokeStyle = hexAlpha(link.colour, (1 - age) * 0.85);
    ctx.lineWidth = link.kind === 'news' ? 1.6 : 1.1;
    ctx.setLineDash(link.kind === 'news' ? [3, 3] : []);
    ctx.beginPath();
    ctx.moveTo(link.from.x * s, link.from.y * s);
    ctx.lineTo(link.to.x * s, link.to.y * s);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // --- people
  for (const agent of sim.agents) {
    if (!agent.alive) continue;
    const cx = agent.pos.x * s;
    const cy = agent.pos.y * s;
    const r = Math.max(3.2, s * 0.23);
    const religion = agent.religionId ? sim.religions.get(agent.religionId) : null;

    if (religion) {
      ctx.strokeStyle = hexAlpha(religion.colour, 0.5 + agent.devotion * 0.5);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 2.4, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = moodColour(agent.mood, agent.health);
    ctx.strokeStyle = 'rgba(10,10,12,0.85)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // A tick showing which way they are facing, so the village looks alive.
    ctx.strokeStyle = 'rgba(12,12,14,0.7)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(agent.facing) * r, cy + Math.sin(agent.facing) * r);
    ctx.stroke();

    if (agent.veneration > 0.3) {
      // Somebody the village has started performing things in front of.
      ctx.strokeStyle = `rgba(217,164,65,${0.35 + agent.veneration * 0.5})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 5.5, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.stroke();
    }

    if (agent.news) {
      ctx.fillStyle = '#d9a441';
      ctx.font = `bold ${Math.max(9, s * 0.55)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText('!', cx, cy - r - 3);
      ctx.textAlign = 'left';
    }

    if (sim.selectedId === agent.id) {
      ctx.strokeStyle = '#d9a441';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // --- what people are doing, one glyph at a time
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const mote of sim.motes) {
    const age = (sim.tick - mote.born) / 26;
    if (age > 1) continue;
    const rise = age * s * 1.1;
    const alpha = (1 - age) * (mote.loud ? 1 : 0.45);
    if (mote.loud) {
      ctx.fillStyle = hexAlpha(mote.colour, alpha);
      ctx.font = `${Math.max(9, s * 0.6)}px Georgia, serif`;
      ctx.fillText(mote.glyph, mote.pos.x * s, mote.pos.y * s - s * 0.5 - rise);
    } else {
      ctx.fillStyle = hexAlpha(mote.colour, alpha * 0.9);
      ctx.fillRect(mote.pos.x * s - 1, mote.pos.y * s - s * 0.5 - rise, 2, 2);
    }
  }
  ctx.textAlign = 'left';

  // --- weather veil
  drawWeather(ctx, sim, size);

  // --- speech
  ctx.font = '11px "Iowan Old Style", Georgia, serif';
  ctx.textBaseline = 'middle';
  // Bubbles are the main narrative texture, so keep them readable: skip any that
  // would land on top of one already drawn.
  const placed: { x: number; y: number; w: number }[] = [];
  for (const agent of sim.agents) {
    if (!agent.alive || !agent.says || placed.length >= 7) continue;
    const text = agent.says.text;
    const w = ctx.measureText(text).width + 10;
    let x = agent.pos.x * s - w / 2;
    const y = agent.pos.y * s - s * 0.9;
    x = Math.max(2, Math.min(x, size.w - w - 2));

    const clash = placed.some(
      (p) => Math.abs(p.y - y) < 20 && x < p.x + p.w + 6 && p.x < x + w + 6,
    );
    if (clash) continue;
    placed.push({ x, y, w });

    ctx.fillStyle = 'rgba(14,16,20,0.88)';
    ctx.fillRect(x, y - 9, w, 18);
    ctx.fillStyle = '#ddd5c4';
    ctx.fillText(text, x + 5, y);
  }

  ctx.restore();

  // --- targeting reticle
  if (power && pointer.inside) {
    ctx.strokeStyle = hexAlpha(EVENTS[power.kind].colour, 0.85);
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(pointer.x, pointer.y, power.radius * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(pointer.x, pointer.y, 3, 0, Math.PI * 2);
    ctx.stroke();
  }
}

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
        ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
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

function drawWeather(
  ctx: CanvasRenderingContext2D,
  sim: Simulation,
  size: { w: number; h: number; scale: number },
): void {
  const { cloud, rain, temp } = sim.weather;

  if (cloud > 0.1) {
    ctx.fillStyle = `rgba(30,36,46,${cloud * 0.34})`;
    ctx.fillRect(0, 0, size.w, size.h);
  }
  if (temp < -0.2) {
    ctx.fillStyle = `rgba(120,160,200,${Math.min(0.16, -temp * 0.16)})`;
    ctx.fillRect(0, 0, size.w, size.h);
  } else if (temp > 0.35) {
    ctx.fillStyle = `rgba(200,140,70,${Math.min(0.13, (temp - 0.35) * 0.2)})`;
    ctx.fillRect(0, 0, size.w, size.h);
  }

  if (rain > 0.08) {
    const drops = Math.floor(rain * 260);
    ctx.strokeStyle = `rgba(150,185,215,${0.14 + rain * 0.22})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < drops; i++) {
      const x = Math.random() * size.w;
      const y = Math.random() * size.h;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 2, y + 7);
    }
    ctx.stroke();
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
