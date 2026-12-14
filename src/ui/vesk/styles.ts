import type { Limb, P, Plate, Rig } from './rig';
import { lighten, seen, withAlpha, type Identity, type RGBA, type Seeing } from './identity';
import type { Sink } from './sink';

/**
 * Three ways of dressing the same rig.
 *
 *   crisp    - flat two-tone fills inside one dark silhouette outline. Reads at
 *              any zoom, because the outline is a constant width on screen.
 *   pixel    - the crisp drawing rasterised onto a coarse grid and laid down
 *              cell by cell, nearest-neighbour. Procedural pixel art: no sheet.
 *   painted  - no outline; layered plates, top light, a rim of sky along the
 *              back, soft shadow.
 *
 * All three take the same rig, identity and placement, so swapping one for
 * another is a single constant (`VESK_STYLE` in Figure.ts).
 */
export type VeskStyle = 'crisp' | 'pixel' | 'painted';

export interface Placement {
  /** World position of the figure's origin (ground, under the body). */
  x: number;
  y: number;
  /** -1 faces left. */
  flip: number;
  /** World units per rig unit. 1 in the game. */
  size: number;
  /** Screen pixels per world unit, so lines can hold a constant screen width. */
  px: number;
  seeing: Seeing;
}

type Shape =
  | { k: 'poly'; pts: number[]; c: RGBA }
  | { k: 'line'; x0: number; y0: number; x1: number; y1: number; w: number; c: RGBA }
  | { k: 'disc'; x: number; y: number; r: number; c: RGBA };

const OUTLINE = '#15110d';
const WOOD = '#8a6a3a';
const IRON = '#b9b4a6';

// ------------------------------------------------------------- geometry

function ellipse(c: P, a: number, b: number, d: P, n: P, steps = 16, from = 0, to = Math.PI * 2): P[] {
  const out: P[] = [];
  const span = to - from;
  const closed = Math.abs(span - Math.PI * 2) < 1e-6;
  const count = closed ? steps : steps + 1;
  for (let i = 0; i < count; i++) {
    const t = from + (span * i) / steps;
    const ca = Math.cos(t) * a;
    const sb = Math.sin(t) * b;
    out.push({ x: c.x + d.x * ca + n.x * sb, y: c.y + d.y * ca + n.y * sb });
  }
  return out;
}

/**
 * A plate: a scute that rises to a point and leans back along the spine, so a
 * row of them overlaps like roof tiles. `k` scales it about its base.
 */
function plateArc(plate: Plate, d: P, n: P, k = 1, lift = 0, steps = 8): P[] {
  const up = { x: -n.x, y: -n.y };
  const out: P[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const along = (t - 0.5) * plate.w * k;
    const rise = plate.h * k * Math.pow(Math.sin(Math.PI * t), 0.75) + lift;
    const lean = -rise * 0.5;
    out.push({ x: plate.c.x + d.x * (along + lean) + up.x * rise, y: plate.c.y + d.y * (along + lean) + up.y * rise });
  }
  return out;
}

// ------------------------------------------------------------- the drawing

/**
 * The figure as a list of shapes in world space, back to front. `solid` marks
 * what belongs to the silhouette (and so gets outlined); the rest is decal.
 */
function compose(rig: Rig, who: Identity, at: Placement, painted: boolean): { solid: Shape[]; decal: Shape[] }[] {
  const s = at.seeing;
  const pal = who.palette;
  const W = (x: number, y: number): [number, number] => [at.x + x * at.flip * at.size, at.y + y * at.size];
  const poly = (pts: P[], c: RGBA): Shape => ({ k: 'poly', pts: pts.flatMap((p) => W(p.x, p.y)), c });
  const line = (a: P, b: P, w: number, c: RGBA): Shape => {
    const [x0, y0] = W(a.x, a.y);
    const [x1, y1] = W(b.x, b.y);
    return { k: 'line', x0, y0, x1, y1, w: w * at.size, c };
  };
  const disc = (p: P, r: number, c: RGBA): Shape => {
    const [x, y] = W(p.x, p.y);
    return { k: 'disc', x, y, r: r * at.size, c };
  };

  const hide = seen(pal.hide, s);
  const hideDark = seen(pal.hideDark, s);
  const plate = seen(pal.plate, s);
  const plateDark = seen(pal.plateDark, s);
  const belly = seen(pal.belly, s);
  const limbW = 0.07;

  const limb = (l: Limb, c: RGBA, w = limbW): Shape[] => [line(l.root, l.joint, w, c), line(l.joint, l.end, w * 0.85, c)];

  const layers: { solid: Shape[]; decal: Shape[] }[] = [];
  const layer = (solid: Shape[], decal: Shape[] = []) => layers.push({ solid, decal });

  // Far side first: it is in shadow.
  layer([...rig.legsFar.flatMap((l) => limb(l, hideDark)), ...limb(rig.armFar, hideDark, limbW * 0.9)]);

  const tailBase = rig.tail.root;
  const tn = rig.n;
  layer([
    poly(
      [
        { x: tailBase.x + tn.x * rig.tail.w * 0.5, y: tailBase.y + tn.y * rig.tail.w * 0.5 },
        rig.tail.tip,
        { x: tailBase.x - tn.x * rig.tail.w * 0.5, y: tailBase.y - tn.y * rig.tail.w * 0.5 },
      ],
      hideDark,
    ),
  ]);

  // The body, with a pale belly under it.
  const bodyPts = ellipse(rig.body.c, rig.body.a, rig.body.b, rig.d, rig.n);
  const bellyPts = ellipse(
    { x: rig.body.c.x + rig.n.x * rig.body.b * 0.38, y: rig.body.c.y + rig.n.y * rig.body.b * 0.38 },
    rig.body.a * 0.8,
    rig.body.b * 0.55,
    rig.d,
    rig.n,
    10,
    0,
    Math.PI,
  );
  layer([poly(bodyPts, hide)], [poly(bellyPts, painted ? withAlpha(belly, 0.75) : belly)]);

  layer(rig.legsNear.flatMap((l) => limb(l, hide)));

  // Plates, rear to front, each overlapping the one behind it.
  rig.plates.forEach((p, i) => {
    const banded = who.mark === 'band' && i === who.bandAt;
    const base = banded ? hideDark : plateDark;
    const face = banded ? lighten(hideDark, 0.15) : plate;
    const decal: Shape[] = [poly(plateArc(p, rig.d, rig.n, 0.8, p.h * 0.12), face)];
    if (who.mark === 'tips') decal.push(...arcLine(plateArc(p, rig.d, rig.n, 0.92, 0, 6).slice(2, 5), 0.016, belly));
    if (who.mark === 'spots') {
      const top = plateArc(p, rig.d, rig.n, 0.55, p.h * 0.1, 4)[2];
      decal.push(disc(top, 0.014, belly));
    }
    if (painted) {
      const rim = lighten(plate, 0.45 + s.light * 0.15);
      decal.push(...arcLine(plateArc(p, rig.d, rig.n, 0.97, 0, 8).slice(2, 6), 0.014, withAlpha(rim, 0.85)));
    }
    layer([poly(plateArc(p, rig.d, rig.n), base)], decal);
  });

  // Head, snout, eye; the throat plate under the jaw, lit when it is sounding.
  const h = rig.head;
  const side = { x: -h.dir.y, y: h.dir.x };
  const snout = poly(
    [
      { x: h.c.x + side.x * h.r * 0.8, y: h.c.y + side.y * h.r * 0.8 },
      h.snout,
      { x: h.c.x - side.x * h.r * 0.75, y: h.c.y - side.y * h.r * 0.75 },
    ],
    hide,
  );
  const crest = poly(
    ellipse({ x: h.c.x - h.dir.x * 0.02 - side.x * h.r * 0.55, y: h.c.y - h.dir.y * 0.02 - side.y * h.r * 0.55 }, h.r * 0.75, h.r * 0.42, h.dir, side, 8, Math.PI, 0),
    plateDark,
  );
  const throatColour: RGBA = rig.hum > 0 ? mixGlow(belly, rig.hum) : belly;
  const headDecal: Shape[] = [
    disc(rig.throat.c, rig.throat.r, throatColour),
    disc(rig.eye, 0.017, seen('#120e0a', { light: 1, vivid: 1 })),
  ];
  if (painted || at.px * at.size > 40) {
    headDecal.push(disc({ x: rig.eye.x + 0.006, y: rig.eye.y - 0.006 }, 0.006, withAlpha([1, 1, 1, 1], 0.7)));
  }
  layer([disc(h.c, h.r, hide), snout, crest], headDecal);
  if (rig.hum > 0) layer([], [disc(rig.throat.c, rig.throat.r * (2.2 + rig.hum * 1.4), withAlpha(GLOW, 0.22 * rig.hum))]);

  layer(limb(rig.armNear, hide, limbW * 0.9));

  if (rig.tool) {
    const t = rig.tool;
    const solid: Shape[] = [line(t.a, t.b, t.kind === 'rod' ? 0.022 : 0.03, seen(WOOD, s))];
    const decal: Shape[] = [];
    const ux = (t.b.x - t.a.x) / (Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) || 1);
    const uy = (t.b.y - t.a.y) / (Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) || 1);
    if (t.kind === 'axe' || t.kind === 'mallet') {
      const head = { x: t.b.x - ux * 0.03, y: t.b.y - uy * 0.03 };
      solid.push(line({ x: head.x - uy * 0.05, y: head.y + ux * 0.05 }, { x: head.x + uy * 0.03, y: head.y - ux * 0.03 }, 0.05, seen(t.kind === 'axe' ? IRON : WOOD, s)));
    } else if (t.kind === 'spear') {
      const tip = { x: t.b.x + ux * 0.07, y: t.b.y + uy * 0.07 };
      solid.push(poly([{ x: t.b.x - uy * 0.022, y: t.b.y + ux * 0.022 }, tip, { x: t.b.x + uy * 0.022, y: t.b.y - ux * 0.022 }], seen(IRON, s)));
    } else if (t.kind === 'rod') {
      decal.push(line(t.b, { x: t.b.x + 0.05, y: 0.02 }, 0.008, withAlpha(seen('#d6dde2', s), 0.7)));
    }
    layer(solid, decal);
  }

  if (rig.load) {
    const top = rig.plates[2].c;
    const up = { x: -rig.n.x * 0.12, y: -rig.n.y * 0.12 };
    const log = seen('#6b5636', s);
    const a = { x: top.x + up.x - rig.d.x * 0.2, y: top.y + up.y - rig.d.y * 0.2 };
    const b = { x: top.x + up.x + rig.d.x * 0.2, y: top.y + up.y + rig.d.y * 0.2 };
    layer([line(a, b, 0.055, log), line({ x: a.x + up.x * 0.45, y: a.y + up.y * 0.45 }, { x: b.x + up.x * 0.45, y: b.y + up.y * 0.45 }, 0.05, lighten(log, 0.1))]);
  }

  return layers;

  function arcLine(pts: P[], w: number, c: RGBA): Shape[] {
    const out: Shape[] = [];
    for (let i = 1; i < pts.length; i++) out.push(line(pts[i - 1], pts[i], w, c));
    return out;
  }
}

const GLOW: RGBA = [1, 0.86, 0.55, 1];

function mixGlow(c: RGBA, k: number): RGBA {
  return [c[0] + (GLOW[0] - c[0]) * k, c[1] + (GLOW[1] - c[1]) * k, c[2] + (GLOW[2] - c[2]) * k, 1];
}

// ------------------------------------------------------------- outline

function grow(shape: Shape, by: number, c: RGBA): Shape {
  switch (shape.k) {
    case 'line':
      return { ...shape, w: shape.w + by * 2, c };
    case 'disc':
      return { ...shape, r: shape.r + by, c };
    default: {
      const pts = shape.pts;
      let cx = 0;
      let cy = 0;
      const count = pts.length / 2;
      for (let i = 0; i < pts.length; i += 2) {
        cx += pts[i];
        cy += pts[i + 1];
      }
      cx /= count;
      cy /= count;
      const out: number[] = [];
      for (let i = 0; i < pts.length; i += 2) {
        const dx = pts[i] - cx;
        const dy = pts[i + 1] - cy;
        const len = Math.hypot(dx, dy) || 1;
        out.push(pts[i] + (dx / len) * by, pts[i + 1] + (dy / len) * by);
      }
      return { k: 'poly', pts: out, c };
    }
  }
}

function emit(sink: Sink, shape: Shape): void {
  if (shape.k === 'poly') sink.poly(shape.pts, shape.c);
  else if (shape.k === 'line') sink.line(shape.x0, shape.y0, shape.x1, shape.y1, shape.w, shape.c);
  else sink.disc(shape.x, shape.y, shape.r, shape.c);
}

function shadow(sink: Sink, rig: Rig, at: Placement, soft: boolean): void {
  const cx = at.x + rig.shadow.c.x * at.flip * at.size;
  const cy = at.y + rig.shadow.c.y * at.size;
  const steps = soft ? 3 : 1;
  for (let i = 0; i < steps; i++) {
    const k = 1 - i * 0.22;
    const pts = ellipse({ x: cx, y: cy }, rig.shadow.rx * at.size * k, rig.shadow.ry * at.size * k, { x: 1, y: 0 }, { x: 0, y: 1 }, 14);
    sink.poly(pts.flatMap((p) => [p.x, p.y]), [0, 0, 0, soft ? 0.11 : 0.26]);
  }
}

// ------------------------------------------------------------- the styles

export function paintVesk(sink: Sink, rig: Rig, who: Identity, at: Placement, style: VeskStyle): void {
  if (style === 'painted') return paintPainted(sink, rig, who, at);
  const layers = compose(rig, who, at, false);
  // An outline about one and a half screen pixels wide, whatever the zoom.
  const ow = Math.min(0.045, Math.max(0.012, 1.5 / at.px));
  const ink = seen(OUTLINE, { light: 1, vivid: 1 });

  if (style === 'pixel') return paintPixels(sink, rig, layers, at, ink);

  shadow(sink, rig, at, false);
  for (const l of layers) for (const shape of l.solid) emit(sink, grow(shape, ow, ink));
  for (const l of layers) {
    for (const shape of l.solid) emit(sink, shape);
    for (const shape of l.decal) emit(sink, shape);
  }
}

function paintPainted(sink: Sink, rig: Rig, who: Identity, at: Placement): void {
  shadow(sink, rig, at, true);
  const layers = compose(rig, who, at, true);
  for (const l of layers) {
    for (const shape of l.solid) {
      emit(sink, shape);
      // Top light: a smaller, paler copy nudged up toward the sky.
      if (shape.k === 'poly' && shape.pts.length >= 10) {
        const lit = grow(shape, -0.012 * at.size, withAlpha(lighten(shape.c, 0.12), 0.55));
        if (lit.k === 'poly') emit(sink, { ...lit, pts: lit.pts.map((v, i) => (i % 2 ? v - 0.008 * at.size : v)) });
      }
    }
    for (const shape of l.decal) emit(sink, shape);
  }
}

/** The crisp drawing, rasterised to a coarse world grid and laid down cell by cell. */
function paintPixels(sink: Sink, rig: Rig, layers: { solid: Shape[]; decal: Shape[] }[], at: Placement, ink: RGBA): void {
  const cell = (1 / 13) * at.size;
  const shapes: Shape[] = [];
  for (const l of layers) for (const shape of l.solid) shapes.push(grow(shape, cell * 0.9, ink));
  for (const l of layers) {
    shapes.push(...l.solid);
    shapes.push(...l.decal.filter((d) => d.k !== 'disc' || d.r > cell * 0.25));
  }

  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const extend = (x: number, y: number, pad: number) => {
    x0 = Math.min(x0, x - pad);
    y0 = Math.min(y0, y - pad);
    x1 = Math.max(x1, x + pad);
    y1 = Math.max(y1, y + pad);
  };
  for (const sh of shapes) {
    if (sh.k === 'poly') for (let i = 0; i < sh.pts.length; i += 2) extend(sh.pts[i], sh.pts[i + 1], 0);
    else if (sh.k === 'line') {
      extend(sh.x0, sh.y0, sh.w);
      extend(sh.x1, sh.y1, sh.w);
    } else extend(sh.x, sh.y, sh.r);
  }

  // Ground shadow as a row of dark cells, so it sits in the same grid.
  const gy = Math.floor((at.y + rig.shadow.c.y * at.size) / cell) * cell;
  const sx0 = Math.floor((at.x + (rig.shadow.c.x - rig.shadow.rx) * at.flip * at.size) / cell);
  const sx1 = Math.floor((at.x + (rig.shadow.c.x + rig.shadow.rx) * at.flip * at.size) / cell);
  const [lo, hi] = sx0 < sx1 ? [sx0, sx1] : [sx1, sx0];
  sink.rect((lo + 1) * cell, gy, (hi - lo - 1) * cell, cell, [0, 0, 0, 0.3]);

  const cx0 = Math.floor(x0 / cell);
  const cy0 = Math.floor(y0 / cell);
  const cx1 = Math.ceil(x1 / cell);
  const cy1 = Math.ceil(y1 / cell);
  for (let cy = cy0; cy < cy1; cy++) {
    const py = (cy + 0.5) * cell;
    let run: RGBA | null = null;
    let runFrom = 0;
    for (let cx = cx0; cx <= cx1; cx++) {
      const c = cx < cx1 ? colourAt(shapes, (cx + 0.5) * cell, py) : null;
      if (run && c !== run) {
        sink.rect(runFrom * cell, cy * cell, (cx - runFrom) * cell, cell, run);
        run = null;
      }
      if (c && !run) {
        run = c;
        runFrom = cx;
      }
    }
  }
}

function colourAt(shapes: Shape[], x: number, y: number): RGBA | null {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i];
    if (s.c[3] < 0.3) continue;
    if (s.k === 'disc') {
      if ((x - s.x) ** 2 + (y - s.y) ** 2 <= s.r * s.r) return s.c;
    } else if (s.k === 'line') {
      const dx = s.x1 - s.x0;
      const dy = s.y1 - s.y0;
      const len2 = dx * dx + dy * dy || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - s.x0) * dx + (y - s.y0) * dy) / len2));
      const ex = s.x0 + dx * t - x;
      const ey = s.y0 + dy * t - y;
      if (ex * ex + ey * ey <= (s.w * 0.5) ** 2) return s.c;
    } else if (inConvex(s.pts, x, y)) return s.c;
  }
  return null;
}

function inConvex(pts: number[], x: number, y: number): boolean {
  let sign = 0;
  const n = pts.length;
  for (let i = 0; i < n; i += 2) {
    const ax = pts[i];
    const ay = pts[i + 1];
    const bx = pts[(i + 2) % n];
    const by = pts[(i + 3) % n];
    const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (Math.abs(cross) < 1e-12) continue;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}
