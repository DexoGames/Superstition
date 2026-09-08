import { doctrineText } from '../sim/religion';
import { structureDescription, structureLabel } from '../sim/structures';
import type { Simulation } from '../sim/sim';
import { EVENTS } from '../sim/types';
import { formatTick } from './Chronicle';
import { TICKS_PER_DAY } from '../sim/time';
import { Sigil } from './Sigil';

/** The village builds houses and fields; belief builds these. */
const SACRED = ['cairn', 'ward', 'decoy', 'forbidden'];

/** Ticks as the Vesk would reckon them: days and seasons, never numbers. */
function describeAge(ticks: number): string {
  const days = Math.max(1, Math.round(ticks / TICKS_PER_DAY));
  if (days < 2) return 'a day';
  if (days < 14) return `${days} days`;
  const seasons = Math.round(days / 3);
  if (seasons < 4) return `${seasons} seasons`;
  return `${Math.round(days / 12)} years`;
}

export function PantheonPanel({ sim, onSelect }: { sim: Simulation; onSelect: (id: string) => void }) {
  const religions = [...sim.religions.values()].sort((a, b) => b.adherents.length - a.adherents.length);
  const deities = [...sim.deities.values()].sort((a, b) => b.evidence - a.evidence);
  const unaffiliated = sim.living.filter((a) => !a.religionId).length;
  const census = sim.beliefCensus();

  if (!deities.length) {
    return (
      <div className="panel">
        <p className="empty">
          Nobody has decided that anything is behind the weather yet. They are still just people
          getting rained on.
          <br />
          <br />
          Gods come from events that resist explanation — lightning, quakes, rainbows. The
          strangest thing you can do is the fastest way to be believed in.
        </p>
      </div>
    );
  }

  return (
    <div className="panel">
      <h4>Sects — {sim.living.length - unaffiliated} of {sim.living.length} people</h4>
      {religions.length === 0 && (
        <p className="empty">
          Beliefs exist but nobody has organised around one yet. A sect forms when{' '}
          {sim.params.congregationSize} people keep the same rule at the same time.
        </p>
      )}

      {religions.map((religion) => {
        const deity = sim.deities.get(religion.deityId);
        const prophet = religion.prophetId ? sim.agentsById.get(religion.prophetId) : null;
        const clauses = doctrineText(sim, religion);
        const sermon = religion.sermons[religion.sermons.length - 1];
        const age = sim.tick - religion.foundedTick;

        return (
          <div key={religion.id} className="card" style={{ borderLeftColor: religion.colour }}>
            <div className="card-head">
              {religion.doctrine[0] && <Sigil id={religion.doctrine[0]} size={26} colour={religion.colour} />}
              <h3>{religion.name}</h3>
            </div>
            <div className="sub">
              Founded {formatTick(religion.foundedTick)}, {describeAge(age)} ago ·{' '}
              {religion.adherents.length} adherents · {religion.ritesPerformed} rites kept
              {religion.schismOf ? ' · broke away' : ''}
              {prophet && (
                <>
                  {' '}· voice of{' '}
                  <a className="link" onClick={() => onSelect(prophet.id)}>
                    {prophet.name}
                  </a>
                </>
              )}
            </div>

            <div className="sub" style={{ marginTop: 6 }}>
              {religion.entrenchment > 0.75
                ? 'Nobody alive remembers it being in question.'
                : religion.entrenchment > 0.4
                  ? 'Settled, mostly.'
                  : 'Still an argument.'}
            </div>
            <div className="bar warm">
              <i style={{ width: `${religion.entrenchment * 100}%` }} />
            </div>

            {religion.creed && <p className="creed">“{religion.creed}”</p>}

            {religion.doctrine.map((lineage, i) => {
              const row = census.find((c) => c.lineage === lineage);
              const clause = clauses[i];
              if (!clause) return null;
              return (
                <div key={lineage} className={`clause${clause.includes('Nobody does it') ? ' avoid' : ''}`}>
                  <span className="mark">{i + 1}</span>
                  <span>
                    {clause}
                    {row && (
                      <span className="sub">
                        {' '}
                        — kept by {row.holders}, {Math.round(row.confidence * 100)}% sure
                        {row.example.hits + row.example.misses > 0 &&
                          `, answered ${row.example.hits} of ${row.example.hits + row.example.misses} times`}
                      </span>
                    )}
                  </span>
                </div>
              );
            })}

            {sermon && (
              <>
                <h4 style={{ marginTop: 12 }}>Last sermon</h4>
                <p className="testimony">
                  {sermon.text}
                  <br />
                  <span className="sub">— {sermon.prophet}</span>
                </p>
              </>
            )}

            {deity && (
              <div className="sub" style={{ marginTop: 8 }}>
                They pray to {deity.name}.
              </div>
            )}
          </div>
        );
      })}

      {sim.structures.some((s) => SACRED.includes(s.kind)) && (
        <>
          <h4>Places belief has made</h4>
          {[...sim.structures]
            .filter((s) => SACRED.includes(s.kind))
            .sort((a, b) => a.builtTick - b.builtTick)
            .map((structure) => {
              const religion = structure.religionId
                ? sim.religions.get(structure.religionId)
                : null;
              return (
                <div
                  key={structure.id}
                  className="card"
                  style={{
                    borderLeftColor:
                      structure.kind === 'forbidden' ? '#b4574a'
                      : structure.kind === 'decoy' ? '#c9b98f'
                      : structure.kind === 'ward' ? '#b4574a'
                      : religion?.colour ?? '#8a8578',
                  }}
                >
                  <h3 style={{ fontSize: 14 }}>{structureLabel(structure)}</h3>
                  <div className="sub">{structureDescription(structure)}</div>
                  {structure.origin && (
                    <>
                      <p className="testimony" style={{ marginTop: 6 }}>
                        {structure.origin.account}
                      </p>
                      <div className="sub">
                        Made {formatTick(structure.origin.tick)},{' '}
                        {describeAge(sim.tick - structure.origin.tick)} ago
                        {structure.origin.founders.length > 0 &&
                          ` · by ${structure.origin.founders.join(', ')}`}
                      </div>
                    </>
                  )}
                  {religion && <div className="sub">Kept by {religion.name}.</div>}
                </div>
              );
            })}
        </>
      )}

      <h4>The pantheon</h4>
      {deities.map((deity) => {
        const followers = sim.living.filter((a) =>
          a.beliefs.some((b) => b.deityId === deity.id && b.confidence > 0.3),
        );
        const rites = sim.beliefCensus().filter((c) => c.example.deityId === deity.id);
        const kin = deities.filter(
          (other) =>
            other.id !== deity.id && other.domains.some((d) => deity.domains.includes(d)),
        );
        return (
        <div key={deity.id} className="card">
          <div className="card-head">
            <Sigil id={deity.id} size={30} colour="#d9a441" />
            <h3>{deity.name}</h3>
          </div>
          <div className="sub">{deity.epithets.join(' · ')}</div>
          <div className="sub">
            Named {formatTick(deity.bornTick)}, {describeAge(sim.tick - deity.bornTick)} ago
            {deity.mortalId ? ' · was one of them once' : ''}
          </div>
          {deity.origin && <p className="testimony">{deity.origin.account}</p>}
          {deity.mortalId && (
            <div className="sub" style={{ color: 'var(--gold)' }}>
              Was a person here, once.
            </div>
          )}
          {deity.description && <p className="creed">{deity.description}</p>}
          <div className="sub" style={{ marginTop: 6 }}>
            Blamed or thanked for: {deity.domains.map((d) => EVENTS[d].label.toLowerCase()).join(', ')}
          </div>
          <div className="sub">
            {deity.temperament > 0.2
              ? 'Thought to be generous.'
              : deity.temperament < -0.2
                ? 'Thought to be dangerous.'
                : 'Thought to be unpredictable.'}
            {deity.absorbed.length > 0 && ` Was also ${deity.absorbed.join(', ')}.`}
          </div>
          <div className="sub" style={{ marginTop: 6 }}>
            {followers.length
              ? `${followers.length} of ${sim.living.length} say the name.`
              : 'Nobody says the name any more.'}
          </div>
          {rites.length > 0 && (
            <>
              <h4 style={{ margin: '10px 0 4px' }}>What is done about it</h4>
              {rites.slice(0, 4).map((row) => (
                <div key={row.lineage} className="clause">
                  <Sigil id={row.lineage} size={16} colour="#a49b8b" />
                  <span>
                    {row.text}
                    <span className="sub"> — {row.holders} keep it</span>
                  </span>
                </div>
              ))}
            </>
          )}
          {kin.length > 0 && (
            <div className="sub" style={{ marginTop: 8 }}>
              Spoken of alongside {kin.map((k) => k.name).join(', ')}, who share its concerns.
            </div>
          )}
          <div className="bar warm">
            <i style={{ width: `${Math.min(100, deity.evidence * 2)}%` }} />
          </div>
        </div>
        );
      })}
    </div>
  );
}
