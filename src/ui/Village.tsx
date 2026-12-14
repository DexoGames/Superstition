import { useState } from 'react';
import { ACTIVITIES } from '../sim/activities';
import { structureDescription, structureLabel } from '../sim/structures';
import type { Simulation } from '../sim/sim';
import type { Structure, Vec } from '../sim/types';
import { NowPanel } from './NowPanel';
import { Portrait } from './Portrait';
import { Sigil } from './Sigil';
import { Icon } from './Icon';
import { riteAct } from './gl/GlWorld';

/** Secondary views under one rail item, as a segmented row. */
export function Segments<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <nav className="seg">
      {options.map(([id, label]) => (
        <button key={id} className={value === id ? 'on' : ''} onClick={() => onChange(id)}>
          {label}
        </button>
      ))}
    </nav>
  );
}

type View = 'now' | 'people' | 'places';

export function VillageView({
  sim,
  onSelect,
  onPlace,
  onLook,
  onClose,
}: {
  sim: Simulation;
  onSelect: (id: string) => void;
  onPlace: (id: string) => void;
  onLook: (pos: Vec) => void;
  onClose: () => void;
}) {
  const [view, setView] = useState<View>('now');
  const houses = sim.structures.filter((s) => s.kind === 'house').length;
  const fields = sim.structures.filter((s) => s.kind === 'field').length;

  return (
    <div className="view">
      <header className="view-head">
        <h2>Village</h2>
        <span className="faint">
          {houses} {houses === 1 ? 'house' : 'houses'}, {fields} {fields === 1 ? 'field' : 'fields'}
        </span>
        <button className="ghost close" onClick={onClose} aria-label="Close">
          <Icon name="close" />
        </button>
      </header>
      <Segments
        value={view}
        onChange={setView}
        options={[
          ['now', 'Now'],
          ['people', `People ${sim.living.length}`],
          ['places', 'Places'],
        ]}
      />
      <div className="view-body">
        {view === 'now' && <NowPanel sim={sim} onLook={onLook} onSelect={onSelect} />}
        {view === 'people' && <Roster sim={sim} onSelect={onSelect} />}
        {view === 'places' && <Places sim={sim} onPlace={onPlace} />}
      </div>
    </div>
  );
}

function Roster({ sim, onSelect }: { sim: Simulation; onSelect: (id: string) => void }) {
  const people = [...sim.living].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="roster">
      {people.map((a) => {
        const act = riteAct(a) ?? a.activity;
        const religion = a.religionId ? sim.religions.get(a.religionId) : null;
        return (
          <button key={a.id} className={`person${sim.selectedId === a.id ? ' on' : ''}`} onClick={() => onSelect(a.id)}>
            <Portrait agent={a} tick={sim.tick} size={42} />
            <span className="name">
              {a.name}
              {religion && <i className="dot" style={{ background: religion.colour }} title={religion.name} />}
            </span>
            <span className="act">
              <i>{ACTIVITIES[act].glyph}</i>
              {ACTIVITIES[act].label}
            </span>
            {a.beliefs.length > 0 && (
              <span className="beliefs" title="Beliefs held">
                <Icon name="mind" size={13} />
                {a.beliefs.length}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

const PLACE_ORDER: Structure['kind'][] = ['cairn', 'ward', 'decoy', 'forbidden', 'fire', 'house', 'field'];

function Places({ sim, onPlace }: { sim: Simulation; onPlace: (id: string) => void }) {
  const places = sim.structures
    .filter((s) => s.kind !== 'house' && s.kind !== 'field')
    .sort((a, b) => PLACE_ORDER.indexOf(a.kind) - PLACE_ORDER.indexOf(b.kind));
  if (!places.length) return <p className="faint">Houses, fields and a fire. Nothing belief has built yet.</p>;
  return (
    <div className="places">
      {places.map((p) => (
        <button key={p.id} className="place" onClick={() => onPlace(p.id)}>
          <span className="mark">{p.lineage ? <Sigil id={p.lineage} size={26} /> : <Icon name="place" />}</span>
          <span className="name">{capitalise(structureLabel(p))}</span>
          <span className="what">{structureDescription(p)}</span>
        </button>
      ))}
    </div>
  );
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
