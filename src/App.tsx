import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Simulation } from './sim/sim';
import type { PowerDef } from './sim/powers';
import type { LlmLayer } from './sim/llm';
import type { Vec } from './sim/types';
import { progressOf } from './sim/game';
import { WorldCanvas } from './ui/WorldCanvas';
import { PowerDock } from './ui/PowerDock';
import { PantheonPanel } from './ui/PantheonPanel';
import { AgentInspector, PlaceInspector } from './ui/AgentInspector';
import { Chronicle } from './ui/Chronicle';
import { SignsPanel } from './ui/SignsPanel';
import { SagaPanel } from './ui/SagaPanel';
import { CovenantPanel } from './ui/CovenantPanel';
import { Segments, VillageView } from './ui/Village';
import { Icon, type IconName } from './ui/Icon';
import { Sky } from './ui/Sky';
import { Sigil } from './ui/Sigil';

/**
 * Ticks per second at each speed. One times is forty seconds to a day, slow
 * enough to watch one Vesk get through a morning; half speed is for following
 * somebody. The day is 480 ticks, so these numbers decide how fast it reads.
 */
const SPEEDS = [0, 6, 12, 36, 120, 480];
const SPEED_LABEL = ['', '½×', '1×', '3×', '10×', '40×'];
const NORMAL = 2;

type Rail = 'village' | 'beliefs' | 'journal';
const RAIL: { id: Rail; label: string; icon: IconName }[] = [
  { id: 'village', label: 'Village', icon: 'village' },
  { id: 'beliefs', label: 'Beliefs', icon: 'beliefs' },
  { id: 'journal', label: 'Journal', icon: 'journal' },
];

const narrow = () => window.matchMedia('(max-width: 760px)').matches;

export default function App() {
  const sim = useMemo(() => new Simulation(), []);
  const llmRef = useRef<LlmLayer | null>(null);
  if (!llmRef.current) llmRef.current = sim.attachLlm();

  const version = useSyncExternalStore(sim.subscribe, sim.getVersion);
  const [speed, setSpeed] = useState(NORMAL);
  const [power, setPower] = useState<PowerDef | null>(null);
  // Which rail view is open; null folds the side panel away and gives the map
  // the room. On a phone it starts folded.
  const [rail, setRail] = useState<Rail | null>(() => (narrow() ? null : 'village'));
  const [beliefsView, setBeliefsView] = useState<'faiths' | 'signs' | 'you'>('faiths');
  const [journalView, setJournalView] = useState<'chronicle' | 'saga'>('chronicle');
  const [placeId, setPlaceId] = useState<string | null>(null);
  // A one-slot channel for "look at this", so pointing the camera from a panel
  // does not re-render the world.
  const look = useRef<Vec | null>(null);

  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    let last = performance.now();
    let carry = 0;
    // A timer rather than animation frames: the village should not stop living
    // because the window is not being painted.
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

  const lastSpeed = useRef(NORMAL);
  const togglePause = () =>
    setSpeed((s) => {
      if (s !== 0) {
        lastSpeed.current = s;
        return 0;
      }
      return lastSpeed.current;
    });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        togglePause();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const select = (id: string | null) => {
    sim.selectedId = id;
    if (id) setPlaceId(null);
    sim.bump();
  };
  const selectPlace = (id: string | null) => {
    setPlaceId(id);
    if (id) sim.selectedId = null;
    sim.bump();
  };
  const lookAt = (pos: Vec) => {
    look.current = pos;
  };

  const selected = sim.selected;
  const place = placeId ? sim.structures.find((s) => s.id === placeId) ?? null : null;
  const inspecting = Boolean(selected || place);
  const sideOpen = inspecting || rail !== null;
  const believers = sim.living.filter((a) => a.beliefs.length > 0).length;

  return (
    <div className={`app${sideOpen ? ' side-open' : ''}`} data-version={version}>
      <header className="top">
        <div className="brand">
          <Sigil id="superstition" size={22} />
          <span>Superstition</span>
        </div>
        <div className="stats">
          <Stat icon="people" value={sim.living.length} label="People" />
          <Stat icon="grain" value={Math.floor(sim.store.grain)} label="Grain" />
          <Stat icon="meat" value={Math.floor(sim.store.meat ?? 0)} label="Meat" />
          <Stat icon="wood" value={Math.floor(sim.store.wood)} label="Wood" />
        </div>
        <div className="grow" />
        <Sky tick={sim.tick} daylight={sim.daylight} season={sim.weather.season} />
        <div className="clock">
          <button className="play" onClick={togglePause} aria-label={speed === 0 ? 'Play' : 'Pause'} title="Space">
            <Icon name={speed === 0 ? 'play' : 'pause'} size={16} />
          </button>
          <div className="ladder">
            {SPEED_LABEL.map((label, i) =>
              i === 0 ? null : (
                <button key={label} className={speed === i ? 'on' : ''} onClick={() => setSpeed(i)}>
                  {label}
                </button>
              ),
            )}
          </div>
        </div>
      </header>

      <nav className="rail">
        {RAIL.map((r) => (
          <button
            key={r.id}
            className={rail === r.id && !inspecting ? 'on' : ''}
            onClick={() => {
              if (inspecting) {
                select(null);
                selectPlace(null);
                setRail(r.id);
              } else setRail(rail === r.id ? null : r.id);
            }}
          >
            <Icon name={r.icon} size={20} />
            <span>{r.label}</span>
          </button>
        ))}
      </nav>

      <main className="stage">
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
          onSelect={(agent) => select(agent?.id ?? null)}
          onPlace={(structure) => selectPlace(structure?.id ?? null)}
          placeId={placeId}
        />
        <PowerDock favour={sim.favour} selected={power} onSelect={setPower} />
      </main>

      {sideOpen && (
        <aside className="side">
          {selected ? (
            <AgentInspector sim={sim} agent={selected} onClose={() => select(null)} onSelect={select} />
          ) : place ? (
            <PlaceInspector sim={sim} place={place} onClose={() => selectPlace(null)} onSelect={select} />
          ) : rail === 'village' ? (
            <VillageView sim={sim} onSelect={select} onPlace={selectPlace} onLook={lookAt} onClose={() => setRail(null)} />
          ) : rail === 'beliefs' ? (
            <div className="view">
              <header className="view-head">
                <h2>Beliefs</h2>
                <span className="faint">
                  {believers} of {sim.living.length} believe, {sim.deities.size} gods, {sim.religions.size} sects
                </span>
                {sim.inCrisis && <span className="tag warn">Crisis</span>}
                <button className="ghost close" onClick={() => setRail(null)} aria-label="Close">
                  <Icon name="close" />
                </button>
              </header>
              <Segments
                value={beliefsView}
                onChange={setBeliefsView}
                options={[
                  ['faiths', 'Faiths'],
                  ['signs', 'Signs'],
                  [
                    'you',
                    sim.game.mode === 'covenant' && sim.game.covenant
                      ? `You ${Math.round(progressOf(sim, sim.game.covenant).fraction * 100)}%`
                      : 'You',
                  ],
                ]}
              />
              <div className="view-body">
                {beliefsView === 'faiths' && <PantheonPanel sim={sim} onSelect={select} />}
                {beliefsView === 'signs' && <SignsPanel sim={sim} llm={llmRef.current} />}
                {beliefsView === 'you' && (
                  <CovenantPanel
                    sim={sim}
                    onMode={(mode) => {
                      sim.game.mode = mode;
                      sim.bump();
                    }}
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="view">
              <header className="view-head">
                <h2>Journal</h2>
                <button className="ghost close" onClick={() => setRail(null)} aria-label="Close">
                  <Icon name="close" />
                </button>
              </header>
              <Segments
                value={journalView}
                onChange={setJournalView}
                options={[
                  ['chronicle', 'Chronicle'],
                  ['saga', 'Saga'],
                ]}
              />
              <div className="view-body">
                {journalView === 'chronicle' && <Chronicle sim={sim} />}
                {journalView === 'saga' && <SagaPanel sim={sim} onSelect={select} />}
              </div>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}

function Stat({ icon, value, label }: { icon: IconName; value: number; label: string }) {
  return (
    <div className="stat" title={label}>
      <Icon name={icon} size={17} />
      <b>{value}</b>
    </div>
  );
}
