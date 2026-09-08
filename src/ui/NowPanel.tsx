import { pulse, type Pulse } from '../sim/pulse';
import { ACTIONS } from '../sim/actions';
import type { Simulation } from '../sim/sim';
import type { Vec } from '../sim/types';

const MARK: Record<Pulse['kind'], string> = {
  gathering: '◈',
  crowd: '≠',
  waiting: '☍',
  quarrel: '≠',
  news: '!',
  straying: '↯',
  weather: '☁',
  hunger: '◗',
  crisis: '✳',
  rising: '◡',
  work: '⑃',
};

/**
 * What is going on right now.
 *
 * The chronicle tells you everything that has happened and the saga tells you
 * what turned out to matter. Neither of them tells you what to look at while you
 * are looking at it, which is an odd omission in a thing whose whole proposition
 * is watching. Every line here has somewhere on the map attached to it.
 */
export function NowPanel({
  sim,
  onLook,
  onSelect,
}: {
  sim: Simulation;
  onLook: (pos: Vec) => void;
  onSelect: (id: string) => void;
}) {
  const items = pulse(sim);
  const busy = countActions(sim);

  return (
    <div className="panel now">
      {items.length === 0 ? (
        <p className="empty">
          Nothing much. They are getting on with the day: fetching water, cutting wood, putting
          things on the fire, and fidgeting. This is the state superstition is made out of.
        </p>
      ) : (
        <div className="pulse">
          {items.map((item) => (
            <button
              key={item.id}
              className={`pulse-row ${item.kind}`}
              onClick={() => {
                if (item.who.length) onSelect(item.who[0]);
                else if (item.pos) onLook(item.pos);
              }}
              title={item.pos ? 'Look at this' : undefined}
            >
              <i className="mark" style={{ opacity: 0.4 + item.weight * 0.6 }}>
                {MARK[item.kind]}
              </i>
              <span>{item.text}</span>
            </button>
          ))}
        </div>
      )}

      <h4>What the village is doing</h4>
      <p className="note">
        Every Vesk picks one of these every turn by scoring all of them and taking the best. Open
        anybody in <em>Soul</em> to see the actual numbers they used.
      </p>
      <div className="doing">
        {busy.map(([kind, n]) => (
          <div key={kind}>
            <span>{ACTIONS[kind].label}</span>
            <div className="bar">
              <i style={{ width: `${(n / Math.max(1, sim.living.length)) * 100}%` }} />
            </div>
            <b>{n}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

function countActions(sim: Simulation) {
  const counts = new Map<keyof typeof ACTIONS, number>();
  for (const agent of sim.living) {
    counts.set(agent.action, (counts.get(agent.action) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
}
