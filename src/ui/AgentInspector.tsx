import { Fragment } from 'react';
import { extinctionResistance } from '../sim/beliefs';
import { ACTIVITIES } from '../sim/activities';
import type { Simulation } from '../sim/sim';
import type { Agent } from '../sim/types';

const ACTION_LABEL: Record<string, string> = {
  seek_brack: 'going to the seep',
  stray: 'wandering off',
  chop: 'cutting wood',
  haul: 'carrying timber',
  build: 'working on a house',
  sow: 'sowing',
  tend: 'in the fields',
  harvest: 'bringing the crop in',
  firewood: 'feeding the fire',
  idle: 'at a loose end',
  forage: 'looking for food',
  drink: 'at the water',
  rest: 'resting',
  wander: 'wandering',
  socialise: 'talking to someone',
  pilgrimage: 'walking to the high place',
  rite: 'keeping the rite',
  flee: 'getting away from something',
};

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
        {ACTION_LABEL[agent.action] ?? agent.action}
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
