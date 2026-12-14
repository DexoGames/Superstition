import { useEffect, useRef } from 'react';
import type { Agent } from '../sim/types';
import { canvasSink, drawVesk } from './vesk';
import { riteAct } from './gl/GlWorld';

/**
 * A Vesk as they look on the map, drawn by the same code, posed by what they
 * are doing at this tick. The roster and the inspector use it, so the figure you
 * click on is the figure you read about.
 */
export function Portrait({ agent, tick, size = 40 }: { agent: Agent; tick: number; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const w = size;
  const h = Math.round(size * 0.78);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== w * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    // About a unit from tail to snout; feet a little above the bottom edge so a
    // reared pose still fits.
    const scale = w / 1.12;
    const act = riteAct(agent) ?? agent.activity;
    drawVesk(canvasSink(ctx, scale, -0.54, -(h * 0.8) / scale), { ...agent, walking: false }, act, tick, {
      x: 0,
      y: 0,
      px: scale * dpr,
      face: 1,
    });
  });

  return <canvas ref={ref} className="portrait" style={{ width: w, height: h }} />;
}
