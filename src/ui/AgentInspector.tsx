import { Fragment } from 'react';
import { extinctionResistance } from '../sim/beliefs';
import { ACTIVITIES } from '../sim/activities';
import { ACTIONS } from '../sim/actions';
import { readHalf, readPressure } from '../sim/reading';
import { avoids, quarrels } from '../sim/conflict';
import type { Simulation } from '../sim/sim';
import type { Agent, Field } from '../sim/types';

/**
 * Which parts of the encounter field are worth showing, and what they are
 * called in plain words. The field itself has more members than this; these are
 * the ones that explain an outcome to somebody watching.
 */
const FIELD_ROWS: { key: keyof Field; label: string; hint: string }[] = [
  { key: 'contradiction', label: 'cannot both be right', hint: 'The sharpest thing between them that will not resolve' },
  { key: 'overlap', label: 'already agree', hint: 'How much of what each holds, the other holds too' },
  { key: 'novelty', label: 'never heard it', hint: 'How new what was being pressed would be to them' },
  { key: 'conviction', label: 'sure of it', hint: 'How confident they are in what they were pressing' },
  { key: 'charisma', label: 'listened to', hint: 'Force of personality' },
  { key: 'standing', label: 'looked up to', hint: 'Veneration, and speaking for a faith' },
  { key: 'yielding', label: 'the other gives', hint: 'Conformity, low skepticism, wanting company' },
  { key: 'audience', label: 'watched', hint: 'How many were close enough to be part of it' },
  { key: 'backing', label: 'crowd on their side', hint: 'The share of the audience already holding it' },
  { key: 'grudge', label: 'ill feeling', hint: 'What they already held against the other' },
  { key: 'ambient', label: 'the air around', hint: 'What the bystanders hold against the other' },
  { key: 'duress', label: 'hard times', hint: 'How far the village has fallen below what it is used to' },
];

export function AgentInspector({ sim, agent }: { sim: Simulation; agent: Agent | null }) {
  if (!agent) {
    return (
      <div className="panel">
        <p className="empty">
          Click anyone in the world to read them: what they need, what they are like, and every
          rule they have worked out for how the sky behaves.
        </p>
      </div>
    );
  }

  const religion = agent.religionId ? sim.religions.get(agent.religionId) : null;
  const beliefs = [...agent.beliefs].sort((a, b) => b.confidence - a.confidence);
  const habits = agent.habits.map((h) => ACTIVITIES[h].label).join(', ');

  return (
    <div className="panel">
      <h3>{agent.name}</h3>
      <div className="sub">
        {ACTIONS[agent.action].label}
        {religion && (
          <>
            {' '}· <span style={{ color: religion.colour }}>{religion.name}</span>
            {religion.prophetId === agent.id && ' · speaks for them'}
          </>
        )}
      </div>

      <h4>Body</h4>
      <div className="needs">
        {(
          [
            ['Food', agent.needs.food],
            ['Water', agent.needs.water],
            ['Warmth', agent.needs.warmth],
            ['Safety', agent.needs.safety],
            ['Company', agent.needs.social],
            ['Brack', agent.needs.brack],
            ['Vigour', agent.needs.vigour],
            ['Health', agent.health],
          ] as const
        ).map(([label, value]) => (
          <Fragment key={label}>
            <span>{label}</span>
            <div className={`bar${value < 0.25 ? ' avoid' : ''}`}>
              <i style={{ width: `${value * 100}%` }} />
            </div>
          </Fragment>
        ))}
      </div>

      {agent.strayingSince !== null && (
        <p className="note" style={{ color: 'var(--blood)' }}>
          Short of brack. They have stopped answering and are walking away from the village.
        </p>
      )}

      <h4>Why they are doing that</h4>
      <p className="note">
        Every turn they score every action they could take and take the best one. Nothing chose
        this for them; these are the numbers.
      </p>
      <div className="weighing">
        {agent.deliberation.length === 0 && <span className="empty">Nothing scored yet.</span>}
        {agent.deliberation.map((option, i) => {
          const top = agent.deliberation[0].score || 1;
          return (
            <div key={option.kind} className={i === 0 ? 'option on' : 'option'}>
              <span>{ACTIONS[option.kind].label}</span>
              <div className="bar">
                <i style={{ width: `${Math.min(100, (option.score / top) * 100)}%` }} />
              </div>
              <b>{option.score >= 8 ? option.score.toFixed(0) : option.score.toFixed(2)}</b>
            </div>
          );
        })}
      </div>
      {agent.deliberation[0] && agent.deliberation[0].score >= 8 && (
        <p className="note faint">
          Above eight, a pull is strong enough to break whatever they had committed to — which is
          the whole of what used to be a separate pass for critical needs plus three hand-written
          interruptions.
        </p>
      )}

      {agent.pressure > 0.15 && (
        <>
          <h4>What is bearing on them</h4>
          <p className="note" style={{ color: 'var(--blood)' }}>
            {readPressure(agent) ?? 'Somebody is leaning on them.'} This is the sum of what every
            Vesk near them is contributing, and it decays when they stop.
          </p>
          <div className="bar avoid">
            <i style={{ width: `${agent.pressure * 100}%` }} />
          </div>
        </>
      )}

      {agent.lastMeeting && (
        <>
          <h4>Last encounter — {agent.lastMeeting.withName}</h4>
          <p className="note">
            {readHalf(agent.lastMeeting.field, agent.lastMeeting.exchange)}. Afterwards it read as{' '}
            <em>{agent.lastMeeting.reading.replace(/_/g, ' ')}</em> — but that name was put on it
            once it was over, and had no part in deciding it.
          </p>
          <div className="field">
            {FIELD_ROWS.filter((row) => Math.abs(agent.lastMeeting!.field[row.key]) > 0.02).map(
              (row) => (
                <Fragment key={row.key}>
                  <span title={row.hint}>{row.label}</span>
                  <div className="bar thin">
                    <i style={{ width: `${Math.abs(agent.lastMeeting!.field[row.key]) * 100}%` }} />
                  </div>
                </Fragment>
              ),
            )}
          </div>
          <div className="outcome">
            {(
              [
                ['idea passed', agent.lastMeeting.exchange.transmission],
                ['ground given', agent.lastMeeting.exchange.concession],
                ['dug in', agent.lastMeeting.exchange.hardening],
                ['offence taken', agent.lastMeeting.exchange.enmity],
                ['warmth', agent.lastMeeting.exchange.affinity],
                ['drawn to join in', agent.lastMeeting.exchange.entrainment],
                ['weight brought', agent.lastMeeting.exchange.coercion],
              ] as const
            )
              .filter(([, v]) => v > 0.01)
              .map(([label, v]) => (
                <span key={label}>
                  {label} <b>{v.toFixed(2)}</b>
                </span>
              ))}
          </div>
        </>
      )}

      {(() => {
        // Who this person is actually at odds with, and what about. Both of
        // these are live emergent state rather than anything anybody set.
        const shunned = sim.living.filter((a) => a.id !== agent.id && avoids(agent, a));
        const disputes = sim.living
          .filter((a) => a.id !== agent.id)
          .map((a) => ({ who: a, pairs: quarrels(agent, a) }))
          .filter((d) => d.pairs.length > 0)
          .slice(0, 3);
        if (!shunned.length && !disputes.length) return null;
        return (
          <>
            <h4>At odds with</h4>
            {shunned.length > 0 && (
              <p className="note">
                {shunned.map((a) => a.name).join(', ')} — enough ill feeling that they physically
                keep away from each other now. A feud partitions the village on the ground, and
                the two halves stop hearing each other's ideas.
              </p>
            )}
            {disputes.map((d) => (
              <p key={d.who.id} className="note faint">
                <b>{d.who.name}</b> holds that {sim.beliefClause(d.pairs[0][1])}. They cannot both
                be right, and neither of them has any new evidence.
              </p>
            ))}
          </>
        );
      })()}

      <h4>Temperament</h4>
      <div className="traits">
        {Object.entries(agent.traits).map(([name, value]) => (
          <div key={name}>
            <span style={{ textTransform: 'capitalize', color: 'var(--ink-dim)' }}>{name}</span>
            <span>{Math.round(value * 100)}</span>
          </div>
        ))}
      </div>

      {agent.veneration > 0.15 && (
        <>
          <h4>What people do around them</h4>
          <p className="note">
            {agent.veneration > 0.45
              ? 'People perform their rites in front of this person now, rather than at the sky. If they die, the name will outlive them.'
              : 'A few people have started doing things where this person can see.'}
          </p>
          <div className="bar warm">
            <i style={{ width: `${agent.veneration * 100}%` }} />
          </div>
        </>
      )}

      {agent.descendantOf.length > 0 && (
        <p className="note" style={{ marginTop: 8 }}>
          Of the line of {agent.descendantOf.join(', ')}.
        </p>
      )}

      <h4>Influence</h4>
      <p className="note">
        {(() => {
          const spread = new Set(
            sim.living
              .filter((a) => a.id !== agent.id)
              .flatMap((a) => a.beliefs.filter((b) => b.originId === agent.id).map((b) => b.lineage)),
          ).size;
          const carriers = sim.living.filter((a) =>
            a.beliefs.some((b) => b.originId === agent.id),
          ).length;
          if (!spread) return 'Nobody is repeating anything they started.';
          return `${carriers} ${carriers === 1 ? 'person is' : 'people are'} carrying ${spread} ${spread === 1 ? 'idea' : 'ideas'} that started with them.`;
        })()}
        {agent.news && ' Right now they are looking for someone to tell.'}
      </p>

      <h4>Habits</h4>
      <p className="note">{habits}. These are the things belief attaches itself to.</p>

      {agent.testimony && (
        <>
          <h4>In their own words</h4>
          <p className="testimony">{agent.testimony.text}</p>
        </>
      )}

      <h4>What they believe — {beliefs.length}</h4>
      {beliefs.length === 0 && (
        <p className="empty">Nothing yet. Nothing strange enough has happened to them.</p>
      )}

      {beliefs.map((belief) => {
        const resistance = extinctionResistance(belief);
        return (
          <div key={belief.id} className={`belief${belief.mode === 'avoid' ? ' avoid' : ''}`}>
            <div className="line">{sim.beliefLine(belief)}</div>
            <div className={`bar${belief.mode === 'avoid' ? ' avoid' : ''}`}>
              <i style={{ width: `${belief.confidence * 100}%` }} />
            </div>
            <div className="meta">
              <span>{Math.round(belief.confidence * 100)}% sure</span>
              <span>
                {belief.hits}✓ {belief.misses}✗
              </span>
              <span className="schedule">
                {belief.schedule.slice(-12).map((hit, i) => (
                  <i key={i} className={hit ? 'hit' : ''} />
                ))}
              </span>
              {resistance > 0.35 && <span title="Answered irregularly, so silence proves nothing">stubborn</span>}
              {belief.revealed && <span title="Came from a sermon, not from experience">revealed</span>}
            </div>
          </div>
        );
      })}

      {agent.expectations.length > 0 && (
        <>
          <h4>Waiting for</h4>
          <p className="note">
            {agent.expectations
              .map((e) => e.outcome)
              .filter((v, i, a) => a.indexOf(v) === i)
              .join(', ')}
            . They have done their part and are watching the sky. This is the moment your answer
            counts for the most.
          </p>
        </>
      )}
    </div>
  );
}
