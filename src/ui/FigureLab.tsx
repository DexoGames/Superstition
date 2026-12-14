import { useEffect, useRef, useState } from 'react';
import type { ActivityId } from '../sim/types';
import { canvasSink, drawVesk, VESK_STYLE, type Posable, type VeskStyle } from './vesk';

/**
 * The figure lab, at ?lab in development. Every pose the game needs, in each of
 * the three styles, at the size they are seen in play and at a size to judge
 * them by. Not part of the game.
 */

interface Cell {
  label: string;
  act: ActivityId;
  walking?: boolean;
  feel?: 'watch' | 'unease' | 'scorn';
  balk?: boolean;
  wood?: boolean;
  /** Hold the act's cycle at this point instead of running it. */
  hold?: number;
}

const CELLS: Cell[] = [
  { label: 'idle', act: 'silence' },
  { label: 'walk', act: 'silence', walking: true },
  { label: 'chop', act: 'chop' },
  { label: 'stalk', act: 'hunt', hold: 0.4 },
  { label: 'throw', act: 'hunt' },
  { label: 'fish', act: 'fish' },
  { label: 'kneel', act: 'kneel' },
  { label: 'hum', act: 'hum' },
  { label: 'timber', act: 'silence', walking: true, wood: true },
  { label: 'sleep', act: 'rest' },
  { label: 'balk', act: 'hunt', balk: true, walking: true },
  { label: 'watch sky', act: 'silence', feel: 'watch' },
  { label: 'unease', act: 'silence', feel: 'unease' },
  { label: 'scorn', act: 'talk', feel: 'scorn' },
  { label: 'rite step', act: 'clap' },
];

const STYLES: { id: VeskStyle; name: string }[] = [
  { id: 'crisp', name: 'Crisp silhouette' },
  { id: 'pixel', name: 'Procedural pixel' },
  { id: 'painted', name: 'Painted plates' },
];

const IDS = ['a-vel', 'b-ora', 'c-tisk', 'd-maun', 'e-hesk', 'f-ilo', 'g-rusk', 'h-avi', 'i-kesh', 'j-pell'];

const CELL_W = 88;
const GAME_PX = 28;
const CLOSE_PX = 76;
const GRASS = '#36452c';
const GRASS_2 = '#3d4d31';

function posable(id: string, cell: Cell, tick: number): Posable {
  return {
    id,
    walking: Boolean(cell.walking),
    stride: cell.walking ? tick * 0.022 : 0,
    facing: 0,
    health: 1,
    wood: cell.wood ? 1 : 0,
    feel: cell.feel ? { kind: cell.feel, until: tick + 1000 } : null,
    balked: cell.balk ? { activity: 'hunt', tick: tick - (tick % 110) } : null,
  };
}

function tickFor(cell: Cell, tick: number): number {
  if (cell.hold === undefined) return tick;
  // Pick a tick that puts the hunt cycle at `hold` (rate 0.035).
  return Math.round(cell.hold / 0.035);
}

function paintRow(canvas: HTMLCanvasElement, style: VeskStyle, tick: number) {
  const dpr = window.devicePixelRatio || 1;
  const w = CELLS.length * CELL_W;
  const h = 210;
  if (canvas.width !== w * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  CELLS.forEach((cell, i) => {
    const x0 = i * CELL_W;
    ctx.fillStyle = i % 2 ? GRASS : GRASS_2;
    ctx.fillRect(x0, 0, CELL_W, h);
    const t = tickFor(cell, tick);
    const who = posable(IDS[i % IDS.length], cell, t);
    // Close, to judge the drawing.
    ctx.save();
    drawVesk(canvasSink(ctx, CLOSE_PX, -(x0 + CELL_W / 2) / CLOSE_PX, -118 / CLOSE_PX), who, cell.act, t, {
      style,
      x: 0,
      y: 0,
      px: CLOSE_PX * dpr,
      face: 1,
    });
    ctx.restore();
    // At play size, to judge whether it reads.
    drawVesk(canvasSink(ctx, GAME_PX, -(x0 + CELL_W / 2) / GAME_PX, -180 / GAME_PX), who, cell.act, t, {
      style,
      x: 0,
      y: 0,
      px: GAME_PX * dpr,
      face: 1,
    });
  });
}

function paintCrowd(canvas: HTMLCanvasElement, style: VeskStyle, tick: number) {
  const dpr = window.devicePixelRatio || 1;
  const w = 520;
  const h = 70;
  if (canvas.width !== w * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = GRASS;
  ctx.fillRect(0, 0, w, h);
  IDS.forEach((id, i) => {
    const sink = canvasSink(ctx, 40, -(26 + i * 50) / 40, -54 / 40);
    drawVesk(sink, posable(id, { label: '', act: 'silence' }, tick), 'silence', tick, {
      style,
      x: 0,
      y: 0,
      px: 40 * dpr,
      face: i % 2 ? -1 : 1,
    });
  });
}

export default function FigureLab() {
  const rows = useRef<(HTMLCanvasElement | null)[]>([]);
  const crowds = useRef<(HTMLCanvasElement | null)[]>([]);
  const [running, setRunning] = useState(true);

  useEffect(() => {
    let frame = 0;
    let tick = 0;
    const loop = () => {
      if (running) tick += 0.5;
      STYLES.forEach((s, i) => {
        const row = rows.current[i];
        const crowd = crowds.current[i];
        if (row) paintRow(row, s.id, tick);
        if (crowd) paintCrowd(crowd, s.id, tick);
      });
      frame = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(frame);
  }, [running]);

  return (
    <div className="lab">
      <header>
        <h1>Vesk figure study</h1>
        <button className="chip" onClick={() => setRunning((r) => !r)}>
          {running ? 'Pause' : 'Play'}
        </button>
        <span className="faint">In play: {VESK_STYLE}</span>
      </header>
      <div className="lab-labels" style={{ width: CELLS.length * CELL_W }}>
        {CELLS.map((c) => (
          <span key={c.label} style={{ width: CELL_W }}>
            {c.label}
          </span>
        ))}
      </div>
      {STYLES.map((s, i) => (
        <section key={s.id} className={s.id === VESK_STYLE ? 'on' : ''}>
          <h2>
            {s.name}
            <code>{s.id}</code>
          </h2>
          <canvas ref={(el) => (rows.current[i] = el)} />
          <canvas ref={(el) => (crowds.current[i] = el)} className="crowd" />
        </section>
      ))}
    </div>
  );
}
