/**
 * Procedural marks for gods and ideas.
 *
 * Every deity and every belief lineage gets a small figure built deterministically
 * from its id, so the same idea always carries the same mark. This is what makes
 * silent speech possible: two people on opposite sides of the map with the same
 * mark over their heads are talking about the same god, and you can see it
 * without reading a word.
 */

export interface Sigil {
  /** Which strokes to draw, from the primitive set below. */
  strokes: number[];
  /** Rotation applied to each stroke, in eighths of a turn. */
  turns: number[];
  /** How many marks in the ring, for the strokes that use one. */
  count: number;
}

const STROKE_KINDS = 7;

function hash(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic from the id, and stable for the life of the run. */
export function sigilFor(id: string): Sigil {
  let h = hash(id);
  const next = () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 4294967296;
  };

  const count = 2 + Math.floor(next() * 3);
  const strokes: number[] = [];
  const turns: number[] = [];
  for (let i = 0; i < count; i++) {
    strokes.push(Math.floor(next() * STROKE_KINDS));
    turns.push(Math.floor(next() * 8));
  }
  return { strokes, turns, count: 3 + Math.floor(next() * 4) };
}

/**
 * Draw the mark centred on (x, y) at the given radius. Used both on the canvas
 * and, via an offscreen canvas, in the panels.
 */
export function drawSigil(
  ctx: CanvasRenderingContext2D,
  sigil: Sigil,
  x: number,
  y: number,
  r: number,
  colour: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = Math.max(1, r * 0.16);
  ctx.lineCap = 'round';

  for (let i = 0; i < sigil.strokes.length; i++) {
    ctx.save();
    ctx.rotate((sigil.turns[i] * Math.PI) / 4);
    stroke(ctx, sigil.strokes[i], r, sigil.count);
    ctx.restore();
  }

  ctx.restore();
}

function stroke(ctx: CanvasRenderingContext2D, kind: number, r: number, count: number): void {
  ctx.beginPath();
  switch (kind) {
    case 0: // bar
      ctx.moveTo(-r * 0.8, 0);
      ctx.lineTo(r * 0.8, 0);
      ctx.stroke();
      return;
    case 1: // arc
      ctx.arc(0, 0, r * 0.75, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      return;
    case 2: // chevron
      ctx.moveTo(-r * 0.6, r * 0.4);
      ctx.lineTo(0, -r * 0.5);
      ctx.lineTo(r * 0.6, r * 0.4);
      ctx.stroke();
      return;
    case 3: // ring of dots
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        ctx.moveTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7);
        ctx.arc(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, r * 0.13, 0, Math.PI * 2);
      }
      ctx.fill();
      return;
    case 4: // circle
      ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      return;
    case 5: // crescent
      ctx.arc(0, 0, r * 0.7, Math.PI * 0.35, Math.PI * 1.65);
      ctx.stroke();
      return;
    default: // fork
      ctx.moveTo(0, r * 0.8);
      ctx.lineTo(0, -r * 0.2);
      ctx.moveTo(0, -r * 0.2);
      ctx.lineTo(-r * 0.5, -r * 0.75);
      ctx.moveTo(0, -r * 0.2);
      ctx.lineTo(r * 0.5, -r * 0.75);
      ctx.stroke();
      return;
  }
}

/** The same mark as an SVG path set, for the panels. */
export function sigilPaths(sigil: Sigil, r: number): { d: string; fill: boolean }[] {
  const out: { d: string; fill: boolean }[] = [];
  for (let i = 0; i < sigil.strokes.length; i++) {
    const turn = (sigil.turns[i] * Math.PI) / 4;
    const rot = (x: number, y: number) =>
      `${(x * Math.cos(turn) - y * Math.sin(turn)).toFixed(2)} ${(x * Math.sin(turn) + y * Math.cos(turn)).toFixed(2)}`;

    switch (sigil.strokes[i]) {
      case 0:
        out.push({ d: `M ${rot(-r * 0.8, 0)} L ${rot(r * 0.8, 0)}`, fill: false });
        break;
      case 2:
        out.push({
          d: `M ${rot(-r * 0.6, r * 0.4)} L ${rot(0, -r * 0.5)} L ${rot(r * 0.6, r * 0.4)}`,
          fill: false,
        });
        break;
      case 3: {
        let d = '';
        for (let n = 0; n < sigil.count; n++) {
          const a = (n / sigil.count) * Math.PI * 2;
          const cx = Math.cos(a) * r * 0.7;
          const cy = Math.sin(a) * r * 0.7;
          d += `M ${rot(cx + r * 0.13, cy)} A ${r * 0.13} ${r * 0.13} 0 1 0 ${rot(cx - r * 0.13, cy)} A ${r * 0.13} ${r * 0.13} 0 1 0 ${rot(cx + r * 0.13, cy)} `;
        }
        out.push({ d, fill: true });
        break;
      }
      case 4:
        out.push({
          d: `M ${rot(r * 0.55, 0)} A ${r * 0.55} ${r * 0.55} 0 1 0 ${rot(-r * 0.55, 0)} A ${r * 0.55} ${r * 0.55} 0 1 0 ${rot(r * 0.55, 0)}`,
          fill: false,
        });
        break;
      case 6:
        out.push({
          d: `M ${rot(0, r * 0.8)} L ${rot(0, -r * 0.2)} M ${rot(0, -r * 0.2)} L ${rot(-r * 0.5, -r * 0.75)} M ${rot(0, -r * 0.2)} L ${rot(r * 0.5, -r * 0.75)}`,
          fill: false,
        });
        break;
      default: {
        // arc and crescent, sampled into a polyline so the SVG stays simple
        const from = sigil.strokes[i] === 1 ? Math.PI * 0.15 : Math.PI * 0.35;
        const to = sigil.strokes[i] === 1 ? Math.PI * 0.85 : Math.PI * 1.65;
        const rad = sigil.strokes[i] === 1 ? r * 0.75 : r * 0.7;
        let d = '';
        for (let n = 0; n <= 10; n++) {
          const a = from + ((to - from) * n) / 10;
          d += `${n === 0 ? 'M' : 'L'} ${rot(Math.cos(a) * rad, Math.sin(a) * rad)} `;
        }
        out.push({ d, fill: false });
      }
    }
  }
  return out;
}
