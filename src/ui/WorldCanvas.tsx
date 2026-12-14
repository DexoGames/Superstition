import { useEffect, useRef, useState } from 'react';
import type { Simulation } from '../sim/sim';
import type { PowerDef } from '../sim/powers';
import { ACTIVITIES } from '../sim/activities';
import { drawSigil, sigilFor } from '../sim/sigil';
import { activitiesIn } from '../sim/terms';
import { siteRadius, structureLabel } from '../sim/structures';
import { ACTIONS } from '../sim/actions';
import { EVENTS, type ActionKind, type ActivityId, type Agent, type Structure, type Vec } from '../sim/types';
import { dist } from '../sim/rng';
import { Icon } from './Icon';
import { WORLD_H, WORLD_W } from '../sim/world';
import { Painter, Renderer, type View } from './gl/Renderer';
import { intentLine, paintGround, paintWorld, riteAct } from './gl/GlWorld';
import { BALK_TICKS } from './Figure';
import { livePulse } from './shown';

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
  onPlace: (structure: Structure | null) => void;
  /** The place open in the inspector, which keeps its name showing. */
  placeId?: string | null;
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

interface Size {
  /** CSS pixels. */
  w: number;
  h: number;
  /** CSS pixels per tile at zoom 1, which fits the whole island. */
  scale: number;
  dpr: number;
}

/** Pixels per tile the camera opens at: close enough to read a pose. */
const VILLAGE_PX = 36;
const MAX_ZOOM = 14;

function villageCentre(sim: Simulation): Vec {
  const living = sim.living;
  if (!living.length) return { x: WORLD_W / 2, y: WORLD_H / 2 };
  return {
    x: living.reduce((a, b) => a + b.pos.x, 0) / living.length,
    y: living.reduce((a, b) => a + b.pos.y, 0) / living.length,
  };
}

function clampCamera(cam: Camera, size: Size): void {
  const halfW = size.w / (2 * size.scale * cam.zoom);
  const halfH = size.h / (2 * size.scale * cam.zoom);
  cam.cx = halfW * 2 >= WORLD_W ? WORLD_W / 2 : clamp(cam.cx, halfW, WORLD_W - halfW);
  cam.cy = halfH * 2 >= WORLD_H ? WORLD_H / 2 : clamp(cam.cy, halfH, WORLD_H - halfH);
}

function screenToWorld(
  p: { x: number; y: number },
  size: Size,
  cam: Camera,
): Vec {
  const s = size.scale * cam.zoom;
  return { x: cam.cx + (p.x - size.w / 2) / s, y: cam.cy + (p.y - size.h / 2) / s };
}

export function WorldCanvas({ sim, power, onInvoke, onSelect, onPlace, placeId, look }: Props) {
  const glRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const pointer = useRef({ x: 0, y: 0, inside: false });
  const [hover, setHover] = useState<{ agent: Agent; x: number; y: number } | null>(null);
  const [size, setSize] = useState<Size>({ w: 960, h: 600, scale: 10, dpr: 1 });
  const framed = useRef(false);

  const state = useRef({ sim, power, placeId });
  state.current = { sim, power, placeId };

  const cam = useRef<Camera>({ zoom: 1, cx: WORLD_W / 2, cy: WORLD_H / 2, follow: null });
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const [, forceRender] = useState(0);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const fit = () => {
      const w = Math.max(200, wrap.clientWidth);
      const h = Math.max(160, wrap.clientHeight);
      const scale = Math.min(w / WORLD_W, h / WORLD_H);
      setSize({ w, h, scale, dpr: window.devicePixelRatio || 1 });
      // Open on the village, close enough to see what each of them is doing.
      if (!framed.current) {
        framed.current = true;
        const centre = villageCentre(state.current.sim);
        cam.current.zoom = clamp(VILLAGE_PX / scale, 1, MAX_ZOOM);
        cam.current.cx = centre.x;
        cam.current.cy = centre.y;
      }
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
    let lastSelected = state.current.sim.selectedId;

    const loop = () => {
      frame = requestAnimationFrame(loop);
      const sim = state.current.sim;

      if (look?.current) {
        cam.current.follow = null;
        cam.current.cx = look.current.x;
        cam.current.cy = look.current.y;
        const want = VILLAGE_PX / size.scale;
        if (cam.current.zoom < want) cam.current.zoom = clamp(want, 1, MAX_ZOOM);
        look.current = null;
      }

      // Whoever was picked, from the map or from a list, the camera goes to.
      if (sim.selectedId !== lastSelected) {
        lastSelected = sim.selectedId;
        if (sim.selectedId) {
          cam.current.follow = sim.selectedId;
          const want = VILLAGE_PX / size.scale;
          if (cam.current.zoom < want) cam.current.zoom = clamp(want, 1, MAX_ZOOM);
        }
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
      // The GL canvas is drawn at device resolution; the overlay is scaled.
      const deviceView: View = {
        ...view,
        scale: s * size.dpr,
        width: Math.round(size.w * size.dpr),
        height: Math.round(size.h * size.dpr),
      };

      // The ground moves at the pace of weather, not of frames.
      if (groundAt < 0 || sim.tick - groundAt > 24) {
        groundAt = sim.tick;
        paintGround(renderer, sim, sim.daylight);
      }

      painter.reset();
      glow.reset();
      paintWorld(painter, glow, sim, { ...cam.current, px: s * size.dpr });

      renderer.begin(deviceView, [0.05, 0.06, 0.07]);
      renderer.drawGround(deviceView);
      renderer.drawShapes(deviceView, painter);
      const gl = renderer.gl;
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      renderer.drawShapes(deviceView, glow);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      const hovered = pointer.current.inside ? placeAt(sim, screenToWorld(pointer.current, size, cam.current)) : null;
      drawOverlay(ctx, sim, size, cam.current, view, state.current.power, pointer.current, [
        hovered?.id ?? null,
        state.current.placeId ?? null,
      ]);

      const p = pointer.current;
      if (p.inside) {
        const world = screenToWorld(p, size, cam.current);
        const agent = sim.agentAt(world, Math.max(0.6, 16 / s));
        setHover(agent ? { agent, x: p.x, y: p.y } : null);
      } else {
        setHover(null);
      }
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [size, look]);

  const headline = livePulse(sim)[0] ?? null;

  const zoomBy = (k: number) => {
    cam.current.zoom = clamp(cam.current.zoom * k, 1, MAX_ZOOM);
    clampCamera(cam.current, size);
    forceRender((n) => n + 1);
  };

  return (
    <div className="canvas-wrap" ref={wrapRef}>
      <div className="stack" style={{ width: size.w, height: size.h }}>
        <canvas
          ref={glRef}
          width={Math.round(size.w * size.dpr)}
          height={Math.round(size.h * size.dpr)}
          style={{ width: size.w, height: size.h }}
        />
        <canvas
          ref={overlayRef}
          width={Math.round(size.w * size.dpr)}
          height={Math.round(size.h * size.dpr)}
          style={{ width: size.w, height: size.h }}
          onWheel={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const at = { x: e.clientX - rect.left, y: e.clientY - rect.top, inside: true };
            const before = screenToWorld(at, size, cam.current);
            cam.current.zoom = clamp(cam.current.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 1, MAX_ZOOM);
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
            const s = size.scale * cam.current.zoom;
            const agent = sim.agentAt(world, Math.max(0.7, 18 / s));
            if (agent) {
              onSelect(agent);
              cam.current.follow = agent.id;
              const want = VILLAGE_PX / size.scale;
              if (cam.current.zoom < want) cam.current.zoom = clamp(want, 1, MAX_ZOOM);
            } else {
              cam.current.follow = null;
              const place = placeAt(sim, world);
              if (place) onPlace(place);
              else {
                onSelect(null);
                onPlace(null);
              }
            }
            forceRender((n) => n + 1);
          }}
          onDoubleClick={() => {
            cam.current.follow = null;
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

      <div className="map-tools">
        <button onClick={() => zoomBy(1 / 1.4)} aria-label="Zoom out">
          <Icon name="minus" size={16} />
        </button>
        <button onClick={() => zoomBy(1.4)} aria-label="Zoom in">
          <Icon name="plus" size={16} />
        </button>
        <button
          className={cam.current.zoom <= 1.02 ? 'on' : ''}
          onClick={() => {
            const overview = cam.current.zoom <= 1.02;
            cam.current.follow = null;
            const centre = villageCentre(sim);
            cam.current.zoom = overview ? clamp(VILLAGE_PX / size.scale, 1, MAX_ZOOM) : 1;
            cam.current.cx = overview ? centre.x : WORLD_W / 2;
            cam.current.cy = overview ? centre.y : WORLD_H / 2;
            forceRender((n) => n + 1);
          }}
          aria-label="Overview"
        >
          <Icon name="overview" size={16} />
          <span>{cam.current.zoom <= 1.02 ? 'Village' : 'Island'}</span>
        </button>
      </div>

      {cam.current.follow && sim.agentsById.get(cam.current.follow)?.alive && (
        <button
          className="following"
          onClick={() => {
            cam.current.follow = null;
            forceRender((n) => n + 1);
          }}
        >
          <Icon name="eye" size={15} />
          {sim.agentsById.get(cam.current.follow)?.name}
          <Icon name="close" size={13} />
        </button>
      )}

      {hover && !power && (
        <div
          className="hover-card"
          style={{ left: Math.min(hover.x + 14, size.w - 260), top: Math.max(8, hover.y - 60) }}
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
  size: Size,
  cam: Camera,
  view: View,
  power: PowerDef | null,
  pointer: { x: number; y: number; inside: boolean },
  shownPlaces: (string | null)[],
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

    // A rite in progress shows the act they are on, bright, because it is held.
    const inRite = riteAct(agent);
    const shown = inRite ?? agent.activity;
    const believed =
      inRite !== null ||
      agent.beliefs.some((b) => b.confidence > 0.3 && activitiesIn(b.subject).includes(shown));
    ctx.font = `${clamp(s * 0.42, 8, 13)}px Georgia, serif`;
    ctx.fillStyle = believed ? '#e6c26a' : 'rgba(215,208,190,0.42)';
    ctx.fillText(ACTIVITIES[shown].glyph, at.x, top);
    if (inRite && agent.rite) drawRiteSteps(ctx, agent.rite.acts, agent.rite.step, agent.rite.then, at.x, top, s);

    // What they would not do: the act they set off for, struck through, hanging
    // over them while they turn round.
    const balk = agent.balked;
    if (balk && sim.tick - balk.tick >= 0 && sim.tick - balk.tick < BALK_TICKS * 2.2) {
      const fade = 1 - (sim.tick - balk.tick) / (BALK_TICKS * 2.2);
      const bx = at.x + s * 0.62;
      const by = top - s * 0.55;
      ctx.font = `${Math.max(8, s * 0.42)}px Georgia, serif`;
      ctx.fillStyle = `rgba(215,208,190,${0.7 * fade})`;
      ctx.fillText(ACTIVITIES[balk.activity].glyph, bx, by);
      ctx.strokeStyle = `rgba(217,138,90,${0.95 * fade})`;
      ctx.lineWidth = Math.max(1.2, s * 0.06);
      ctx.beginPath();
      ctx.moveTo(bx - s * 0.26, by + s * 0.2);
      ctx.lineTo(bx + s * 0.26, by - s * 0.2);
      ctx.stroke();
    }

    const godly = agent.beliefs.find((b) => b.deityId && b.confidence > 0.45);
    if (godly?.deityId) {
      drawSigil(ctx, sigilFor(godly.deityId), at.x + s * 0.55, top - s * 0.1, s * 0.22, '#d9a441');
    }

    if (agent.feel) {
      const look = FEEL_MARK[agent.feel.kind];
      // Unease wavers; everything else holds still.
      const wobble = agent.feel.kind === 'unease' ? Math.sin(sim.tick * 0.4) * s * 0.08 : 0;
      ctx.font = `bold ${clamp(s * 0.6, 9, 17)}px Georgia, serif`;
      ctx.fillStyle = look.colour;
      ctx.fillText(look.mark, at.x - s * 0.55 + wobble, top - s * 0.05);
    }

    if (agent.news) {
      ctx.font = `bold ${Math.max(9, s * 0.55)}px Georgia, serif`;
      ctx.fillStyle = '#d9a441';
      ctx.fillText('!', at.x, top - s * 0.45);
    }

    // What they are doing and how badly they wanted to, once you are close
    // enough to be watching one person rather than a village.
    // Only for the one being watched until the camera is right in among them:
    // a label on every head turns a scene you could read by posture into a page
    // of numbers.
    if (s > 110 || agent.id === cam.follow || agent.id === sim.selectedId) {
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

  // --- names: the sacred places always; a fire, a house or a field only when
  // pointed at or open in the inspector.
  ctx.font = `${clamp(s * 0.36, 10, 14)}px "Iowan Old Style", Georgia, serif`;
  const named: { x: number; y: number; label: string }[] = [];
  for (const structure of sim.structures) {
    const sacred = SACRED.has(structure.kind);
    if (!sacred && !shownPlaces.includes(structure.id)) continue;
    const at = toScreen(structure.pos);
    if (at.x < -80 || at.y < -40 || at.x > size.w + 80 || at.y > size.h + 40) continue;
    const label = structure.name ?? structureLabel(structure);
    const dy = structure.kind === 'forbidden' ? siteRadius(structure) * s + s * 0.5 : s * 1.05;
    // Three cairns side by side are one name, not three on top of each other.
    const y = at.y + dy;
    if (named.some((n) => Math.abs(n.y - y) < 16 && Math.abs(n.x - at.x) < (n.label === label ? 160 : 90))) continue;
    named.push({ x: at.x, y, label });
    ctx.fillStyle = structure.kind === 'forbidden' ? 'rgba(214,150,142,0.62)' : 'rgba(214,205,186,0.5)';
    ctx.fillText(label, at.x, y);
    if (structure.kind === 'cairn' && structure.lineage) {
      drawSigil(ctx, sigilFor(structure.lineage), at.x, at.y - s * 1.1, s * 0.3, '#d9a441');
    }
  }

  drawVoices(ctx, sim, cam, toScreen, size, s);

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

/**
 * The marks a state of mind puts over a head. `!` fear, `✦` an idea arriving,
 * `?` a belief that just failed, `≠` an argument - and the four that make
 * conduct legible: `✕` turned back from something, `⌃` watching the sky, `≀`
 * something usual has not been done today, `‼` rounding on somebody.
 */
/** Places belief built, which keep their names on the map. */
const SACRED: ReadonlySet<Structure['kind']> = new Set<Structure['kind']>(['cairn', 'ward', 'forbidden', 'decoy']);

/**
 * What is being said, two lines at most: whoever you are following, and the
 * one other voice that matters most right now. A second bubble that would sit
 * on the first is lifted clear of it, or left out.
 */
function drawVoices(
  ctx: CanvasRenderingContext2D,
  sim: Simulation,
  cam: Camera,
  toScreen: (p: Vec) => { x: number; y: number },
  size: { w: number; h: number },
  s: number,
): void {
  const onScreen = (a: Agent) => {
    const at = toScreen(a.pos);
    return at.x > 0 && at.y > 0 && at.x < size.w && at.y < size.h;
  };
  const speaking = sim.living.filter((a) => a.says && a.says.until >= sim.tick && onScreen(a));
  if (!speaking.length) return;
  const focus = cam.follow ?? sim.selectedId;
  const pulse = livePulse(sim);
  const weight = (a: Agent) => {
    const rank = pulse.findIndex((p) => p.who.includes(a.id));
    return (rank >= 0 ? 4 - rank * 0.4 : 0) + a.veneration * 2 + (a.news ? 1 : 0) + (a.says!.until - sim.tick) * 0.001;
  };
  const chosen: Agent[] = [];
  const mine = speaking.find((a) => a.id === focus);
  if (mine) chosen.push(mine);
  const other = speaking.filter((a) => a !== mine).sort((a, b) => weight(b) - weight(a))[0];
  if (other) chosen.push(other);

  ctx.font = '12px "Iowan Old Style", Georgia, serif';
  ctx.textAlign = 'left';
  const placed: { x: number; y: number; w: number }[] = [];
  const clash = (x: number, y: number, w: number) =>
    placed.some((p) => Math.abs(p.y - y) < 24 && x < p.x + p.w + 8 && p.x < x + w + 8);
  for (const agent of chosen) {
    const at = toScreen(agent.pos);
    const text = agent.says!.text;
    const w = ctx.measureText(text).width + 14;
    const x = clamp(at.x - w / 2, 6, size.w - w - 6);
    let y = at.y - s * 1.35;
    if (clash(x, y, w)) y -= 26;
    if (clash(x, y, w) || y < 10) continue;
    placed.push({ x, y, w });
    ctx.fillStyle = 'rgba(14,16,20,0.86)';
    ctx.beginPath();
    ctx.roundRect(x, y - 10, w, 20, 6);
    ctx.fill();
    ctx.fillStyle = agent.id === focus ? '#f0e6cf' : '#d2c9b6';
    ctx.fillText(text, x + 7, y + 0.5);
  }
  ctx.textAlign = 'center';
}

const FEEL_MARK: Record<NonNullable<Agent['feel']>['kind'], { mark: string; colour: string }> = {
  fear: { mark: '!', colour: '#e0705f' },
  epiphany: { mark: '✦', colour: '#ffd98a' },
  anger: { mark: '≠', colour: '#c96a5a' },
  doubt: { mark: '?', colour: '#9fb4c4' },
  balk: { mark: '✕', colour: '#d98a5a' },
  watch: { mark: '⌃', colour: '#b8cce0' },
  unease: { mark: '≀', colour: '#c9b98f' },
  scorn: { mark: '‼', colour: '#d0574a' },
};

/** The act a rite leads into, as a glyph, when it is one. */
function thenGlyph(then: ActionKind): string {
  return ACTIVITIES[then as ActivityId]?.glyph ?? ACTIONS[then]?.label.charAt(0) ?? '·';
}

/**
 * A rite as a row of beats under the act being kept: done, doing, still to do,
 * and then what it is the preface to. "♪ ♪ ♪ › ⑃" is a Vesk humming three times
 * before they will pick up the axe, and you can count along.
 */
function drawRiteSteps(
  ctx: CanvasRenderingContext2D,
  acts: ActivityId[],
  step: number,
  then: ActionKind,
  x: number,
  top: number,
  s: number,
): void {
  const r = Math.max(1.4, s * 0.07);
  const gap = Math.max(5, s * 0.24);
  const n = acts.length;
  const width = (n - 1) * gap + gap * 1.6;
  const y = top + s * 0.38;
  let px = x - width / 2;
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    ctx.arc(px, y, i === step ? r * 1.35 : r, 0, Math.PI * 2);
    ctx.fillStyle = i < step ? '#e6c26a' : i === step ? '#ffd98a' : 'rgba(215,208,190,0.28)';
    ctx.fill();
    px += gap;
  }
  ctx.font = `${Math.max(7, s * 0.34)}px Georgia, serif`;
  ctx.fillStyle = 'rgba(215,208,190,0.55)';
  ctx.fillText(`› ${thenGlyph(then)}`, px + gap * 0.1, y);
}

function hexAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, alpha))})`;
}

/** The place under a click, if a Vesk was not. Houses and fields count too. */
function placeAt(sim: Simulation, p: Vec): Structure | null {
  let best: Structure | null = null;
  let bestD = Infinity;
  for (const structure of sim.structures) {
    const reach = structure.kind === 'forbidden' ? siteRadius(structure) : 1.1;
    const d = dist(structure.pos, p);
    if (d < reach && d < bestD) {
      best = structure;
      bestD = d;
    }
  }
  return best;
}
