import type { Painter } from '../gl/Renderer';
import type { RGBA } from './identity';

/**
 * Where a Vesk is drawn to. The game hands figures to the GL painter; the lab
 * and the roster portraits hand the same figures to a 2D canvas. One drawing,
 * two surfaces, so a portrait is never a different picture from the map.
 */
export interface Sink {
  /** A convex polygon, as a flat x,y list. */
  poly(pts: number[], c: RGBA): void;
  /** A thick segment with round ends. */
  line(x0: number, y0: number, x1: number, y1: number, w: number, c: RGBA): void;
  disc(x: number, y: number, r: number, c: RGBA): void;
  rect(x: number, y: number, w: number, h: number, c: RGBA): void;
}

export function painterSink(p: Painter): Sink {
  return {
    poly(pts, c) {
      for (let i = 2; i + 3 < pts.length; i += 2) {
        p.tri(pts[0], pts[1], pts[i], pts[i + 1], pts[i + 2], pts[i + 3], c);
      }
    },
    line(x0, y0, x1, y1, w, c) {
      p.line(x0, y0, x1, y1, w, c);
      // Round the ends where they would otherwise show as square corners.
      if (w > 0.03) {
        p.disc(x0, y0, w * 0.5, c, 6);
        p.disc(x1, y1, w * 0.5, c, 6);
      }
    },
    disc(x, y, r, c) {
      p.disc(x, y, r, c, r > 0.05 ? 12 : 7);
    },
    rect(x, y, w, h, c) {
      p.rect(x, y, w, h, c);
    },
  };
}

const css = (c: RGBA) =>
  `rgba(${Math.round(Math.min(1, c[0]) * 255)},${Math.round(Math.min(1, c[1]) * 255)},${Math.round(Math.min(1, c[2]) * 255)},${c[3]})`;

/** World units to canvas pixels: px = (x - ox) * scale. */
export function canvasSink(ctx: CanvasRenderingContext2D, scale: number, ox: number, oy: number): Sink {
  const X = (x: number) => (x - ox) * scale;
  const Y = (y: number) => (y - oy) * scale;
  return {
    poly(pts, c) {
      ctx.beginPath();
      ctx.moveTo(X(pts[0]), Y(pts[1]));
      for (let i = 2; i < pts.length; i += 2) ctx.lineTo(X(pts[i]), Y(pts[i + 1]));
      ctx.closePath();
      ctx.fillStyle = css(c);
      ctx.fill();
    },
    line(x0, y0, x1, y1, w, c) {
      ctx.beginPath();
      ctx.moveTo(X(x0), Y(y0));
      ctx.lineTo(X(x1), Y(y1));
      ctx.lineWidth = w * scale;
      ctx.lineCap = 'round';
      ctx.strokeStyle = css(c);
      ctx.stroke();
    },
    disc(x, y, r, c) {
      ctx.beginPath();
      ctx.arc(X(x), Y(y), r * scale, 0, Math.PI * 2);
      ctx.fillStyle = css(c);
      ctx.fill();
    },
    rect(x, y, w, h, c) {
      ctx.fillStyle = css(c);
      // A hair of overlap so pixel cells never show seams.
      ctx.fillRect(Math.floor(X(x)), Math.floor(Y(y)), Math.ceil(w * scale) + 1, Math.ceil(h * scale) + 1);
    },
  };
}
