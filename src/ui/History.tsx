import { useEffect, useRef } from 'react';
import type { Simulation } from '../sim/sim';

const WIDTH = 368;
const HEIGHT = 96;

/**
 * How the village's ideas rose and fell. The interesting line is not the
 * population - it is whether one idea pulled ahead of the others, and when.
 */
export function History({ sim }: { sim: Simulation }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = WIDTH * dpr;
    canvas.height = HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = '#12141a';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const samples = sim.stats;
    if (samples.length < 2) {
      ctx.fillStyle = '#6f685c';
      ctx.font = '12px Georgia, serif';
      ctx.fillText('Not enough has happened yet.', 12, HEIGHT / 2);
      return;
    }

    const peak = Math.max(4, ...samples.map((s) => s.population));
    const x = (i: number) => (i / (samples.length - 1)) * WIDTH;
    const y = (value: number) => HEIGHT - 4 - (value / peak) * (HEIGHT - 12);

    const line = (pick: (i: number) => number, colour: string, width: number, dashed = false) => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.setLineDash(dashed ? [3, 3] : []);
      ctx.beginPath();
      samples.forEach((_, i) => {
        const py = y(pick(i));
        if (i === 0) ctx.moveTo(x(i), py);
        else ctx.lineTo(x(i), py);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    };

    line((i) => samples[i].population, '#4d5a68', 1.5);
    line((i) => samples[i].believers, '#d9a441', 1.5);

    // The three ideas that are biggest right now, traced backwards through time.
    const current = samples[samples.length - 1].lineages;
    const top = Object.entries(current)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([lineage]) => lineage);
    const colours = ['#7ba3c4', '#8fbf7a', '#c08497'];
    top.forEach((lineage, n) => {
      line((i) => samples[i].lineages[lineage] ?? 0, colours[n], 1.2, true);
    });
  }, [sim, sim.version]);

  const census = sim.beliefCensus().slice(0, 3);

  return (
    <>
      <canvas ref={ref} style={{ width: WIDTH, height: HEIGHT, borderRadius: 3, maxWidth: '100%' }} />
      <div className="note" style={{ marginTop: 6 }}>
        <span style={{ color: '#4d5a68' }}>——</span> people ·{' '}
        <span style={{ color: '#d9a441' }}>——</span> people who believe something
        {census.map((row, i) => (
          <span key={row.lineage}>
            {' · '}
            <span style={{ color: ['#7ba3c4', '#8fbf7a', '#c08497'][i] }}>- -</span>{' '}
            {row.text.replace(/\.$/, '')}
          </span>
        ))}
      </div>
    </>
  );
}
