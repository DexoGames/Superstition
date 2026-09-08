import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Simulation } from './sim/sim';
import { MAX_FAVOUR, type PowerDef } from './sim/powers';
import { seasonName } from './sim/weather';
import type { LlmLayer } from './sim/llm';
import { WorldCanvas } from './ui/WorldCanvas';
import { WeatherControls } from './ui/WeatherControls';
import { PantheonPanel } from './ui/PantheonPanel';
import { AgentInspector } from './ui/AgentInspector';
import { Chronicle, formatTick } from './ui/Chronicle';
import { SignsPanel } from './ui/SignsPanel';
import { SagaPanel } from './ui/SagaPanel';
import { NowPanel } from './ui/NowPanel';
import { CovenantPanel } from './ui/CovenantPanel';
import { progressOf } from './sim/game';

/**
 * Ticks per second at each speed. One times is forty seconds to a day, which is
 * slow enough to watch one Vesk get through a morning; the two steps below it
 * are for following somebody. The ladder is in ticks and the day is 480 of them,
 * so these are the only numbers that decide how fast the world reads.
 */
const SPEEDS = [0, 3, 6, 12, 36, 120, 480];
const SPEED_LABEL = ['❙❙', '¼×', '½×', '1×', '3×', '10×', '40×'];

type Tab = 'now' | 'covenant' | 'faiths' | 'soul' | 'saga' | 'chronicle' | 'signs';

export default function App() {
  const sim = useMemo(() => new Simulation(), []);
  const llmRef = useRef<LlmLayer | null>(null);
  if (!llmRef.current) llmRef.current = sim.attachLlm();

  const version = useSyncExternalStore(sim.subscribe, sim.getVersion);
  const [speed, setSpeed] = useState(3);
  const [power, setPower] = useState<PowerDef | null>(null);
  const [tab, setTab] = useState<Tab>('now');
  // A one-slot channel for "look at this", so pointing the camera somewhere from
  // a panel does not re-render the world.
  const look = useRef<{ x: number; y: number } | null>(null);

  // Simulation clock, decoupled from rendering. The canvas draws whenever the
  // browser paints; the sim advances by wall time regardless.
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    let last = performance.now();
    let carry = 0;

    // Driven by a timer rather than by animation frames: the village should not
    // stop living because the window is not currently being painted.
    const id = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.5, (now - last) / 1000);
      last = now;
      const rate = SPEEDS[speedRef.current];
      if (rate === 0) return;
      carry += dt * rate;
      const ticks = Math.floor(carry);
      carry -= ticks;
      if (ticks > 0) sim.advance(Math.min(ticks, 600));
    }, 50);

    return () => clearInterval(id);
  }, [sim]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        setSpeed((s) => (s === 0 ? 3 : 0));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const believers = sim.living.filter((a) => a.beliefs.length > 0).length;

  return (
    <div className="app" data-version={version}>
      <div className="stage">
        <div className="status">
          <div className="title">Superstition</div>

          <div className="stat">
            <b>{formatTick(sim.tick)}</b>
            <span>
              {seasonName(sim.weather.season)} · {sim.night ? 'night' : 'day'}
            </span>
          </div>
          <div className="stat">
            <b>{sim.living.length}</b>
            <span>alive</span>
          </div>
          <div className="stat">
            <b>
              {believers}/{sim.living.length}
            </b>
            <span>believe something</span>
          </div>
          <div className="stat">
            <b>
              {sim.structures.filter((s) => s.kind === 'house').length}·
              {sim.structures.filter((s) => s.kind === 'field').length}
            </b>
            <span>houses · fields</span>
          </div>
          <div className="stat">
            <b>
              {Math.floor(sim.store.grain)}·{Math.floor(sim.store.wood)}
            </b>
            <span>grain · wood</span>
          </div>
          <div className="stat">
            <b>{sim.deities.size}</b>
            <span>gods</span>
          </div>
          <div className="stat">
            <b>{sim.religions.size}</b>
            <span>sects</span>
          </div>
          <div className="stat">
            <b>{Math.floor(sim.favour)}</b>
            <span>favour of {MAX_FAVOUR}</span>
          </div>

          {sim.game.mode === 'covenant' && sim.game.covenant && (
            <div className="stat">
              <b>{Math.round(progressOf(sim, sim.game.covenant).fraction * 100)}%</b>
              <span>commandment</span>
            </div>
          )}

          {sim.inCrisis && (
            <div className="stat crisis">
              <b>Crisis</b>
              <span>doctrine is loose</span>
            </div>
          )}

          <div className="spacer" />

          <div className="speeds">
            {SPEED_LABEL.map((label, i) => (
              <button key={label} className={speed === i ? 'on' : ''} onClick={() => setSpeed(i)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <WorldCanvas
          sim={sim}
          look={look}
          power={power}
          onInvoke={(pos) => {
            if (!power) return;
            if (sim.invoke(power.id, pos)) {
              sim.bump();
              if (sim.favour < power.cost) setPower(null);
            }
          }}
          onSelect={(agent) => {
            sim.selectedId = agent?.id ?? null;
            if (agent) setTab('soul');
            sim.bump();
          }}
        />

        <WeatherControls favour={sim.favour} selected={power} onSelect={setPower} />
      </div>

      <div className="side">
        <div className="tabs">
          {(
            [
              ['now', 'Now'],
              ['covenant', 'You'],
              ['faiths', 'Faiths'],
              ['soul', 'Soul'],
              ['saga', 'Saga'],
              ['chronicle', 'Chronicle'],
              ['signs', 'Signs'],
            ] as const
          ).map(([key, label]) => (
            <button key={key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </div>

        {tab === 'now' && (
          <NowPanel
            sim={sim}
            onLook={(pos) => {
              look.current = pos;
            }}
            onSelect={(id) => {
              sim.selectedId = id;
              setTab('soul');
              sim.bump();
            }}
          />
        )}
        {tab === 'covenant' && (
          <CovenantPanel
            sim={sim}
            onMode={(mode) => {
              sim.game.mode = mode;
              sim.bump();
            }}
          />
        )}
        {tab === 'faiths' && (
          <PantheonPanel
            sim={sim}
            onSelect={(id) => {
              sim.selectedId = id;
              setTab('soul');
              sim.bump();
            }}
          />
        )}
        {tab === 'soul' && <AgentInspector sim={sim} agent={sim.selected} />}
        {tab === 'saga' && (
          <SagaPanel
            sim={sim}
            onSelect={(id) => {
              sim.selectedId = id;
              setTab('soul');
              sim.bump();
            }}
          />
        )}
        {tab === 'chronicle' && <Chronicle sim={sim} />}
        {tab === 'signs' && <SignsPanel sim={sim} llm={llmRef.current} />}
      </div>
    </div>
  );
}
