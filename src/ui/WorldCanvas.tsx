import { useEffect, useRef, useState } from 'react';
import type { Simulation } from '../sim/sim';
import type { PowerDef } from '../sim/powers';
import { ACTIVITIES } from '../sim/activities';
import { drawSigil, sigilFor } from '../sim/sigil';
import { activitiesIn } from '../sim/terms';
import { siteRadius, structureLabel } from '../sim/structures';
import { pulse } from '../sim/pulse';
import { EVENTS, type Agent, type Vec } from '../sim/types';
import { WORLD_H, WORLD_W } from '../sim/world';
import { Painter, Renderer, type View } from './gl/Renderer';
import { intentLine, paintGround, paintWorld } from './gl/GlWorld';

/**
 * The world, in two layers.
 *
 * Underneath, a WebGL2 canvas: the ground as one instanced draw call and
 * everything with a shape - buildings, figures, rings, the lines between people
 * - as one more. Over the top, a transparent 2D canvas carrying only text and
 * glyphs, which is where text belongs in any renderer.
 *
 * The reason for the swap is the ground. At 96 by 60 the island is nearly six
 * thousand tiles, and under Canvas2D that was six thousand `fillRect` calls plus
 * a radial gradient per fire, every frame. That is what actually capped how big
 * the world could be. It is now one call whose colours are only re-uploaded when
 * the ground has changed.
 */

interface Props {
  sim: Simulation;
  power: PowerDef | null;
  onInvoke: (pos: Vec) => void;
  onSelect: (agent: Agent | null) => void;
  /** A place a panel wants looked at. Mutated so pointing the camera is free. */
  look?: { current: Vec | null };
}

export interface Camera {
  zoom: number;
  cx: number;
  cy: number;
  follow: string | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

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

export function WorldCanvas({ sim, power, onInvoke, onSelect, look }: Props) {
  const glRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const pointer = useRef({ x: 0, y: 0, inside: false });
  const [hover, setHover] = useState<{ agent: Agent; x: number; y: number } | null>(null);
  const [size, setSize] = useState({ w: 960, h: 600, scale: 10 });

  const state = useRef({ sim, power });
  state.current = { sim, power };

  const cam = useRef<Camera>({ zoom: 1, cx: WORLD_W / 2, cy: WORLD_H / 2, follow: null });
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const [, forceRender] = useState(0);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const fit = () => {
      const scale = Math.max(
        4,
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
    const glCanvas = glRef.current;
    const overlay = overlayRef.current;
    const ctx = overlay?.getContext('2d');
    if (!glCanvas || !overlay || !ctx) return;

    let renderer: Renderer;
    try {
      renderer = new Renderer(glCanvas, WORLD_W, WORLD_H);
    } catch {
      return; // no WebGL2: the panels still work, the map stays dark
    }
    const painter = new Painter();
    const glow = new Painter(8000);

    let frame = 0;
    let groundAt = -1;

    const loop = () => {
      frame = requestAnimationFrame(loop);
      const sim = state.current.sim;

      if (look?.current) {
        cam.current.follow = null;
        cam.current.cx = look.current.x;
        cam.current.cy = look.current.y;
        if (cam.current.zoom < 2) cam.current.zoom = 2.2;
        look.current = null;
      }

      const followed = cam.current.follow ? sim.agentsById.get(cam.current.follow) : null;
      if (followed?.alive) {
        cam.current.cx += (followed.pos.x - cam.current.cx) * 0.12;
        cam.current.cy += (followed.pos.y - cam.current.cy) * 0.12;
      } else if (cam.current.follow) {
        cam.current.follow = null;
      }
      clampCamera(cam.current, size);

      const s = size.scale * cam.current.zoom;
      const shake = sim.shake > 0.01 ? (sim.shake * 5) / s : 0;
      const view: View = {
        originX: cam.current.cx - size.w / (2 * s) + (shake ? (Math.random() - 0.5) * shake : 0),
        originY: cam.current.cy - size.h / (2 * s) + (shake ? (Math.random() - 0.5) * shake : 0),
        scale: s,
        width: size.w,
        height: size.h,
      };

      // The ground moves at the pace of weather, not of frames.
      if (groundAt < 0 || sim.tick - groundAt > 24) {
        groundAt = sim.tick;
        paintGround(renderer, sim, sim.daylight);
      }

      painter.reset();
      glow.reset();
      paintWorld(painter, glow, sim, cam.current);

      renderer.begin(view, [0.05, 0.06, 0.07]);
      renderer.drawGround(view);
      renderer.drawShapes(view, painter);
      const gl = renderer.gl;
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      renderer.drawShapes(view, glow);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      drawOverlay(ctx, sim, size, cam.current, view, state.current.power, pointer.current);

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

  const headline = pulse(sim)[0] ?? null;

  return (
    <div className="canvas-wrap" ref={wrapRef}>
      <div className="stack" style={{ width: size.w, height: size.h }}>
        <canvas ref={glRef} width={size.w} height={size.h} />
        <canvas
          ref={overlayRef}
          width={size.w}
          height={size.h}
          onWheel={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const at = { x: e.clientX - rect.left, y: e.clientY - rect.top, inside: true };
            const before = screenToWorld(at, size, cam.current);
            cam.current.zoom = clamp(cam.current.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 1, 12);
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
      </div>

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

// ------------------------------------------------------------------ overlay

/**
 * Words and glyphs, and nothing else.
 *
 * Everything with a shape went to the GL layer; what is left is genuinely
 * typography - the icon over a head, a name under a cairn, what somebody is
 * saying. Drawn in screen space, so text stays readable however far you zoom.
 */
function drawOverlay(
  ctx: CanvasRenderingContext2D,
  sim: Simulation,
  size: { w: number; h: number; scale: number },
  cam: Camera,
  view: View,
  power: PowerDef | null,
  pointer: { x: number; y: number; inside: boolean },
): void {
  ctx.clearRect(0, 0, size.w, size.h);
  const s = view.scale;
  const toScreen = (p: Vec) => ({ x: (p.x - view.originX) * s, y: (p.y - view.originY) * s });

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // --- what everyone is doing, over their heads
  for (const agent of sim.agents) {
    if (!agent.alive) continue;
    const at = toScreen(agent.pos);
    if (at.x < -40 || at.y < -40 || at.x > size.w + 40 || at.y > size.h + 40) continue;
    const top = at.y - s * 0.75;

    const believed = agent.beliefs.some(
      (b) => b.confidence > 0.3 && activitiesIn(b.subject).includes(agent.activity),
    );
    ctx.font = `${Math.max(8, s * 0.5)}px Georgia, serif`;
    ctx.fillStyle = believed ? '#e6c26a' : 'rgba(215,208,190,0.62)';
    ctx.fillText(ACTIVITIES[agent.activity].glyph, at.x, top);

    const godly = agent.beliefs.find((b) => b.deityId && b.confidence > 0.45);
    if (godly?.deityId) {
      drawSigil(ctx, sigilFor(godly.deityId), at.x + s * 0.55, top - s * 0.1, s * 0.22, '#d9a441');
    }

    if (agent.feel) {
      const mark =
        agent.feel.kind === 'fear' ? '!'
        : agent.feel.kind === 'epiphany' ? '✦'
        : agent.feel.kind === 'anger' ? '≠'
        : '?';
      ctx.font = `bold ${Math.max(9, s * 0.6)}px Georgia, serif`;
      ctx.fillStyle =
        agent.feel.kind === 'fear' ? '#e0705f'
        : agent.feel.kind === 'epiphany' ? '#ffd98a'
        : agent.feel.kind === 'anger' ? '#c96a5a'
        : '#9fb4c4';
      ctx.fillText(mark, at.x - s * 0.55, top - s * 0.05);
    }

    if (agent.news) {
      ctx.font = `bold ${Math.max(9, s * 0.55)}px Georgia, serif`;
      ctx.fillStyle = '#d9a441';
      ctx.fillText('!', at.x, top - s * 0.45);
    }

    // What they are doing and how badly they wanted to, once you are close
    // enough to be watching one person rather than a village.
    if (cam.zoom > 3 || agent.id === cam.follow || agent.id === sim.selectedId) {
      ctx.font = `${Math.max(8, s * 0.3)}px "Iowan Old Style", Georgia, serif`;
      ctx.fillStyle = 'rgba(224,216,198,0.75)';
      ctx.fillText(intentLine(agent), at.x, at.y + s * 0.95);
    }
  }

  // --- the marks acts leave behind
  for (const mote of sim.motes) {
    const age = (sim.tick - mote.born) / 62;
    if (age > 1) continue;
    const at = toScreen(mote.pos);
    const rise = age * s * 1.1;
    const alpha = (1 - age) * (mote.loud ? 1 : 0.4);
    ctx.fillStyle = hexAlpha(mote.colour, alpha);
    if (mote.loud) {
      ctx.font = `${Math.max(9, s * 0.55)}px Georgia, serif`;
      ctx.fillText(mote.glyph, at.x, at.y - s * 0.9 - rise);
    } else {
      ctx.fillRect(at.x - 1, at.y - s * 0.9 - rise, 2, 2);
    }
  }

  // --- names of the places belief has built
  ctx.font = `${Math.max(8, s * 0.42)}px "Iowan Old Style", Georgia, serif`;
  for (const structure of sim.structures) {
    if (structure.kind === 'house' || structure.kind === 'field') continue;
    const at = toScreen(structure.pos);
    const label = structure.name ?? structureLabel(structure);
    const dy = structure.kind === 'forbidden' ? siteRadius(structure) * s + s * 0.7 : s * 1.15;
    ctx.fillStyle =
      structure.kind === 'forbidden' ? 'rgba(214,150,142,0.75)' : 'rgba(214,205,186,0.6)';
    ctx.fillText(label, at.x, at.y + dy);
    if (structure.kind === 'cairn' && structure.lineage) {
      drawSigil(ctx, sigilFor(structure.lineage), at.x, at.y - s * 1.1, s * 0.34, '#d9a441');
    }
  }

  // --- voices
  ctx.font = '11px "Iowan Old Style", Georgia, serif';
  ctx.textAlign = 'left';
  const placed: { x: number; y: number; w: number }[] = [];
  for (const agent of sim.agents) {
    if (!agent.alive || !agent.says || placed.length >= 4) continue;
    const at = toScreen(agent.pos);
    if (at.x < 0 || at.y < 0 || at.x > size.w || at.y > size.h) continue;
    const text = agent.says.text;
    const w = ctx.measureText(text).width + 10;
    const x = at.x - w / 2;
    const y = at.y - s * 1.5;
    if (placed.some((p) => Math.abs(p.y - y) < 30 && x < p.x + p.w + 10 && p.x < x + w + 10)) continue;
    placed.push({ x, y, w });
    ctx.fillStyle = 'rgba(14,16,20,0.88)';
    ctx.fillRect(x, y - 9, w, 18);
    ctx.fillStyle = '#ddd5c4';
    ctx.fillText(text, x + 5, y);
  }

  // --- where a power would land
  if (power && pointer.inside) {
    ctx.strokeStyle = hexAlpha(EVENTS[power.kind].colour, 0.85);
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(pointer.x, pointer.y, power.radius * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.textAlign = 'left';
}

function hexAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, alpha))})`;
}
