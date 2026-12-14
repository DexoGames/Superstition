import { useState } from 'react';
import { TICKS_PER_DAY, TICKS_PER_YEAR } from '../sim/time';
import type { Simulation } from '../sim/sim';
import type { ChronicleEntry, ChronicleKind } from '../sim/types';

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
  const entries = collapse(
    sim.chronicle
      .filter((e) => {
        if (filter === 'all') return true;
        if (filter === 'event') return e.kind === 'event' || e.kind === 'divine';
        return e.kind === filter;
      })
      .slice(-600),
  ).slice(-160);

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
            <span>
              {entry.text}
              {entry.count > 1 && (
                <span className="times" title={entry.others.join(', ')}>
                  ×{entry.count}
                  {entry.others.length > 0 &&
                    ` · ${entry.others.slice(0, 3).join(', ')}${entry.others.length > 3 ? '…' : ''}`}
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Ticks read as years and days. Both come from time.ts, never from a literal. */
export function formatTick(tick: number): string {
  const year = Math.floor(tick / TICKS_PER_YEAR) + 1;
  const day = Math.floor((tick % TICKS_PER_YEAR) / TICKS_PER_DAY) + 1;
  return `${year}·${String(day).padStart(2, '0')}`;
}

interface Row extends ChronicleEntry {
  count: number;
  /** Who else said or did the same thing, for the ×N badge. */
  others: string[];
}

/** How far apart two tellings of the same thing can be and still be one line. */
const SAME_STORY = TICKS_PER_DAY * 2;

/**
 * Fold repetition into one line.
 *
 * A rumour going round used to be thirty lines of "A tells B: …", and a rule
 * broken in front of somebody was the same sentence five times in an hour. What
 * matters is that it went round and how far, so each run becomes its first line
 * with a count, and the names of the others who passed it on.
 */
function collapse(entries: ChronicleEntry[]): Row[] {
  const rows: Row[] = [];
  const open = new Map<string, Row>();
  for (const entry of entries) {
    const tells = /^(\S+) tells (\S+): (.+)$/.exec(entry.text);
    const key = tells ? `tells|${tells[3]}` : `same|${entry.text}`;
    const found = open.get(key);
    if (found && entry.tick - found.tick <= SAME_STORY) {
      found.count += 1;
      if (tells) {
        for (const name of [tells[1], tells[2]]) {
          if (!found.others.includes(name) && !found.text.startsWith(`${name} `)) found.others.push(name);
        }
      }
      continue;
    }
    const row: Row = { ...entry, count: 1, others: [] };
    open.set(key, row);
    rows.push(row);
  }
  return rows;
}
