import type { Simulation } from '../sim/sim';
import type { Arc } from '../sim/types';
import { formatTick } from './Chronicle';

const SHAPE_LABEL: Record<Arc['pattern'], string> = {
  martyr: 'a rule and a death',
  vindication: 'someone was proved right',
  false_prophet: 'someone was believed',
  heresy: 'a parting',
  apostasy: 'a belief given up',
  long_silence: 'kept anyway',
  ground_closed: 'a place made',
  decoy_answered: 'it went to the figure',
  apotheosis: 'a name outlives its owner',
  feud: 'a quarrel, and a killing',
};

/**
 * The Saga: not the transcript, but the parts of it that had a shape. Episodes
 * are found by pattern queries over the structured event log, scored, and told
 * once each.
 */
export function SagaPanel({ sim }: { sim: Simulation }) {
  const saga = [...sim.saga].reverse();

  if (!saga.length) {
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

  return (
    <div className="panel">
      <p className="note">
        {saga.length} {saga.length === 1 ? 'episode' : 'episodes'} worth remembering, newest
        first. Everything else that happened is in the chronicle.
      </p>

      {saga.map((arc) => (
        <div className="scripture" key={arc.id}>
          <h5>
            {arc.title} · {formatTick(arc.tick)}
          </h5>
          <pre>{arc.passage ?? arc.summary}</pre>
          <div className="sub" style={{ marginTop: 8 }}>
            {SHAPE_LABEL[arc.pattern]}
            {arc.participants.length > 0 && (
              <>
                {' · '}
                {arc.participants
                  .map((id) => sim.agentsById.get(id))
                  .filter(Boolean)
                  .slice(0, 4)
                  .map((a) => `${a!.name}${a!.alive ? '' : ' †'}`)
                  .join(', ')}
              </>
            )}
            {arc.passage && ' · written down'}
          </div>
        </div>
      ))}
    </div>
  );
}
