import { useState } from 'react';
import type { Simulation } from '../sim/sim';
import type { ChronicleKind } from '../sim/types';

const FILTERS: { key: ChronicleKind | 'all'; label: string }[] = [
  { key: 'all', label: 'Everything' },
  { key: 'belief', label: 'Beliefs' },
  { key: 'faith', label: 'Faith' },
  { key: 'rite', label: 'Rites' },
  { key: 'voice', label: 'Voices' },
  { key: 'schism', label: 'Schisms' },
  { key: 'life', label: 'Life' },
  { key: 'event', label: 'Weather' },
];

export function Chronicle({ sim }: { sim: Simulation }) {
  const [filter, setFilter] = useState<ChronicleKind | 'all'>('all');

  // Divine acts are indistinguishable from weather to the villagers, so they are
  // filed under weather here too - you are reading their record, not yours.
  const entries = sim.chronicle
    .filter((e) => {
      if (filter === 'all') return true;
      if (filter === 'event') return e.kind === 'event' || e.kind === 'divine';
      return e.kind === filter;
    })
    .slice(-160);

  return (
    <div className="panel">
      <div className="filters">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            className={filter === f.key ? 'on' : ''}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {entries.length === 0 && <p className="empty">Nothing under this heading yet.</p>}

      <div className="log">
        {entries.map((entry, i) => (
          <div key={`${entry.tick}-${i}`} className={`entry ${entry.kind}`}>
            <time>{formatTick(entry.tick)}</time>
            <span>{entry.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Ticks read as years and days: a year is 2400 ticks, a day 200. */
export function formatTick(tick: number): string {
  const year = Math.floor(tick / 2400) + 1;
  const day = Math.floor((tick % 2400) / 200) + 1;
  return `${year}·${String(day).padStart(2, '0')}`;
}
