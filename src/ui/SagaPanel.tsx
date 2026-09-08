import { eras, within, type Era, type Thread } from '../sim/saga';
import type { Simulation } from '../sim/sim';
import type { Arc } from '../sim/types';
import { formatTick } from './Chronicle';

const SHAPE_LABEL: Record<Arc['pattern'], string> = {
  martyr: 'a rule, and a death',
  vindication: 'somebody proved right',
  false_prophet: 'somebody believed',
  heresy: 'a parting',
  apostasy: 'a belief given up',
  long_silence: 'kept anyway',
  ground_closed: 'a place made',
  decoy_answered: 'it went to the figure',
  apotheosis: 'a name outliving its owner',
  feud: 'a quarrel, and a killing',
};

const BOND_LABEL: Record<Thread['bond']['kind'], string> = {
  person: 'one life',
  idea: 'one rule',
  place: 'one place',
  faith: 'one faith',
  alone: 'on its own',
};

/**
 * The Saga.
 *
 * Not the transcript, and not a stack of unrelated paragraphs either. The
 * episodes are sifted by story.ts, weighed against what the village currently
 * is by saga.ts, gathered into the threads they actually belong to, and cut into
 * the eras the culture turned on. What you get is a history that reorders itself
 * as the village changes its mind about what mattered.
 */
export function SagaPanel({ sim, onSelect }: { sim: Simulation; onSelect?: (id: string) => void }) {
  const history = eras(sim);

  if (!history.length) {
    return (
      <div className="panel">
        <p className="empty">
          Nothing has happened yet that has the shape of a story.
          <br />
          <br />
          This is not the chronicle — the chronicle records everything, and almost none of it
          means anything. What collects here is the small number of episodes that turned out to
          be about something: a rule broken and then avenged, a person who was proved right, a
          rite kept for years without ever being answered.
        </p>
      </div>
    );
  }

  const total = history.reduce((acc, e) => acc + e.threads.length, 0);

  return (
    <div className="panel saga">
      <p className="note">
        {total} {total === 1 ? 'episode' : 'episodes'} across {history.length}{' '}
        {history.length === 1 ? 'age' : 'ages'}, newest first. Ranked by how much of the village as
        it stands now is explained by them — so this order changes as they do.
      </p>

      {history.map((era) => (
        <EraBlock key={era.id} sim={sim} era={era} onSelect={onSelect} />
      ))}
    </div>
  );
}

function EraBlock({
  sim,
  era,
  onSelect,
}: {
  sim: Simulation;
  era: Era;
  onSelect?: (id: string) => void;
}) {
  // A thread carrying most of the era's weight is told in full; the rest are
  // compressed to a line, the way a history gives a paragraph to some things and
  // a clause to others.
  const heaviest = Math.max(...era.threads.map((t) => t.weight), 0.001);

  return (
    <section className="era">
      <header>
        <h3>{era.title}</h3>
        <div className="sub">
          {formatTick(era.from)} — {formatTick(era.to)} · {within(era.to - era.from)}
        </div>
        {era.opening && <p className="era-opening">{era.opening}</p>}
      </header>

      {era.threads.map((thread) => {
        const share = thread.weight / heaviest;
        return (
          <article key={thread.id} className={share > 0.45 ? 'thread major' : 'thread minor'}>
            <div className="thread-head">
              <span className="bond">{BOND_LABEL[thread.bond.kind]}</span>
              <span className="shapes">
                {[...new Set(thread.arcs.map((a) => SHAPE_LABEL[a.pattern]))].join(' · ')}
              </span>
              <span
                className="weight"
                title="How much of the village as it is now is explained by this"
              >
                <i style={{ width: `${Math.round(share * 100)}%` }} />
              </span>
            </div>

            {share > 0.45 ? (
              thread.prose.map((paragraph, i) => (
                <p key={i} className="passage">
                  {paragraph}
                </p>
              ))
            ) : (
              <p className="passage faint">{thread.prose.join(' ')}</p>
            )}

            <People sim={sim} thread={thread} onSelect={onSelect} />
          </article>
        );
      })}
    </section>
  );
}

function People({
  sim,
  thread,
  onSelect,
}: {
  sim: Simulation;
  thread: Thread;
  onSelect?: (id: string) => void;
}) {
  const ids = [...new Set(thread.arcs.flatMap((a) => a.participants))].slice(0, 5);
  const people = ids.map((id) => sim.agentsById.get(id)).filter(Boolean);
  const written = thread.arcs.some((a) => a.passage);
  if (!people.length && !written) return null;

  return (
    <div className="sub thread-foot">
      {people.map((person, i) => (
        <span key={person!.id}>
          {i > 0 && ', '}
          <a className="link" onClick={() => onSelect?.(person!.id)}>
            {person!.name}
          </a>
          {!person!.alive && ' †'}
        </span>
      ))}
      {written && <span className="written"> · written down</span>}
    </div>
  );
}
