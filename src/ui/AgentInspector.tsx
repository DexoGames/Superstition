import { Fragment, useState, type ReactNode } from 'react';
import { beliefClause, extinctionResistance, hunchStrength } from '../sim/beliefs';
import { ACTIVITIES } from '../sim/activities';
import { phraseOf } from '../sim/terms';
import { dayOf } from '../sim/time';
import { ACTIONS } from '../sim/actions';
import { readHalf, readPressure } from '../sim/reading';
import { avoids, quarrels } from '../sim/conflict';
import { trustIn } from '../sim/trust';
import { siteRadius, structureDescription, structureLabel } from '../sim/structures';
import { dist } from '../sim/rng';
import type { Simulation } from '../sim/sim';
import type { ActivityId, Agent, Belief, Field, Structure } from '../sim/types';
import { formatTick } from './Chronicle';
import { Icon, type IconName } from './Icon';
import { Portrait } from './Portrait';
import { Sigil } from './Sigil';
import { riteAct } from './gl/GlWorld';

/**
 * One inspector, for whoever or wherever was clicked. A Vesk opens on three
 * tabs: Life (their body and their day), Mind (what they hold and how sure),
 * and Social (who they got it from, who they believe, who they cannot stand).
 */

type Tab = 'life' | 'mind' | 'social';

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'life', label: 'Life', icon: 'life' },
  { id: 'mind', label: 'Mind', icon: 'mind' },
  { id: 'social', label: 'Social', icon: 'social' },
];

interface Props {
  sim: Simulation;
  agent: Agent;
  onClose: () => void;
  onSelect: (id: string) => void;
}

export function AgentInspector({ sim, agent, onClose, onSelect }: Props) {
  const [tab, setTab] = useState<Tab>('life');
  const religion = agent.religionId ? sim.religions.get(agent.religionId) : null;
  const act = riteAct(agent) ?? agent.activity;

  return (
    <div className="inspector">
      <header className="ins-head">
        <Portrait agent={agent} tick={sim.tick} size={64} />
        <div className="who">
          <h2>{agent.name}</h2>
          <div className="act-now">
            <span className="glyph">{ACTIVITIES[act].glyph}</span>
            {ACTIVITIES[act].label}
          </div>
          {religion && (
            <div className="faith" style={{ color: religion.colour }}>
              {religion.name}
              {religion.prophetId === agent.id && <span className="tag">speaks for them</span>}
            </div>
          )}
        </div>
        <button className="ghost" onClick={onClose} aria-label="Close">
          <Icon name="close" />
        </button>
      </header>

      <nav className="seg">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} size={15} />
            {t.label}
            {t.id === 'mind' && agent.beliefs.length > 0 && <span className="count">{agent.beliefs.length}</span>}
          </button>
        ))}
      </nav>

      <div className="ins-body">
        {tab === 'life' && <Life sim={sim} agent={agent} />}
        {tab === 'mind' && <Mind sim={sim} agent={agent} />}
        {tab === 'social' && <Social sim={sim} agent={agent} onSelect={onSelect} />}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ life

const NEEDS: { key: keyof Agent['needs'] | 'health'; label: string; icon: IconName }[] = [
  { key: 'food', label: 'Food', icon: 'grain' },
  { key: 'water', label: 'Water', icon: 'water' },
  { key: 'warmth', label: 'Warmth', icon: 'warmth' },
  { key: 'safety', label: 'Safety', icon: 'safety' },
  { key: 'social', label: 'Company', icon: 'social' },
  { key: 'brack', label: 'Brack', icon: 'brack' },
  { key: 'vigour', label: 'Vigour', icon: 'vigour' },
  { key: 'health', label: 'Health', icon: 'health' },
];

function Life({ sim, agent }: { sim: Simulation; agent: Agent }) {
  const top = agent.deliberation[0]?.score || 1;
  return (
    <>
      <div className="needs">
        {NEEDS.map((n) => {
          const value = n.key === 'health' ? agent.health : agent.needs[n.key];
          return (
            <div key={n.key} className={`need${value < 0.25 ? ' low' : ''}`} title={`${n.label} ${Math.round(value * 100)}`}>
              <Icon name={n.icon} size={15} />
              <span>{n.label}</span>
              <Meter value={value} tone={value < 0.25 ? 'warn' : undefined} />
            </div>
          );
        })}
      </div>

      {agent.strayingSince !== null && <p className="alert">Short of brack, and walking away from the village.</p>}

      <Today sim={sim} agent={agent} />

      <Section title="Weighing">
        <div className="rows">
          {agent.deliberation.slice(0, 5).map((option, i) => (
            <div key={option.kind} className={`row${i === 0 ? ' on' : ''}`}>
              <span>{ACTIONS[option.kind].label}</span>
              <Meter value={Math.min(1, option.score / top)} />
              <b>{option.score >= 8 ? option.score.toFixed(0) : option.score.toFixed(2)}</b>
            </div>
          ))}
        </div>
      </Section>

      {agent.pressure > 0.15 && (
        <Section title="Bearing on them">
          <p className="line warn">{readPressure(agent) ?? 'Somebody is leaning on them.'}</p>
          <Meter value={agent.pressure} tone="warn" />
        </Section>
      )}

      <Section title="Temperament">
        <div className="traits">
          {Object.entries(agent.traits).map(([name, value]) => (
            <div key={name}>
              <span>{name}</span>
              <Meter value={value} />
            </div>
          ))}
        </div>
      </Section>

      <Section title="Habits">
        <div className="chips">
          {agent.habits.map((h) => (
            <span key={h} className="act-chip">
              <i>{ACTIVITIES[h].glyph}</i>
              {ACTIVITIES[h].label}
            </span>
          ))}
        </div>
      </Section>
    </>
  );
}

/** What today has been, so far: each act in order, how many times, and what came first. */
function Today({ sim, agent }: { sim: Simulation; agent: Agent }) {
  const today = agent.today;
  const current = today && today.day === dayOf(sim.tick);
  const order: ActivityId[] = [];
  if (current) {
    for (const bout of today.bouts) {
      if (!bout.deliberate && !ACTIVITIES[bout.activity].work) continue;
      if (bout.activity === 'rest') continue;
      if (!order.includes(bout.activity)) order.push(bout.activity);
    }
  }
  const rite = agent.rite && agent.rite.step < agent.rite.acts.length ? agent.rite : null;
  const balk = agent.balked && sim.tick - agent.balked.tick < 240 ? agent.balked : null;

  return (
    <Section title="Today">
      {order.length === 0 && <p className="faint">Nothing much yet.</p>}
      {order.length > 0 && (
        <div className="chips">
          {order.map((act) => {
            const n = today.counts[act] ?? 1;
            return (
              <span key={act} className={`act-chip${today.first === act ? ' first' : ''}`} title={today.first === act ? 'First thing today' : undefined}>
                <i>{ACTIVITIES[act].glyph}</i>
                {ACTIVITIES[act].label}
                {n > 1 && <b className={n > 2 ? 'many' : ''}>×{n}</b>}
              </span>
            );
          })}
        </div>
      )}
      {rite && (
        <div className="rite">
          {rite.acts.map((a, i) => (
            <span key={i} className={i < rite.step ? 'done' : i === rite.step ? 'now' : ''}>
              {ACTIVITIES[a].glyph}
            </span>
          ))}
          <span className="then">› {ACTIONS[rite.then]?.label ?? 'the work'}</span>
        </div>
      )}
      {balk && (
        <p className="line warn">
          Set off {ACTIVITIES[balk.activity].gerund}, and turned back.
        </p>
      )}
    </Section>
  );
}

// ------------------------------------------------------------------ mind

function Mind({ sim, agent }: { sim: Simulation; agent: Agent }) {
  const beliefs = [...agent.beliefs].sort((a, b) => b.confidence - a.confidence);
  const waiting = agent.expectations.map((e) => e.outcome).filter((v, i, a) => a.indexOf(v) === i);

  return (
    <>
      {typeof agent.uncertainty === 'number' && agent.uncertainty > 0.05 && (
        <div className="shaken" title="Prediction error they could not explain away">
          <span>Shaken</span>
          <Meter value={agent.uncertainty} tone="cool" />
        </div>
      )}

      {waiting.length > 0 && <p className="line gold">Watching the sky for {waiting.join(', ')}.</p>}

      {agent.testimony && <blockquote className="testimony">{agent.testimony.text}</blockquote>}

      {beliefs.length === 0 && <p className="faint">Nothing yet. Nothing strange enough has happened to them.</p>}

      {beliefs.map((belief) => (
        <BeliefCard key={belief.id} sim={sim} agent={agent} belief={belief} />
      ))}

      <Hunches sim={sim} agent={agent} />
    </>
  );
}

function BeliefCard({ sim, agent, belief }: { sim: Simulation; agent: Agent; belief: Belief }) {
  const resistance = extinctionResistance(belief);
  const avoid = belief.mode === 'avoid';
  return (
    <article className={`belief${avoid ? ' avoid' : ''}`}>
      <div className="claim">{sim.beliefLine(belief)}</div>
      <div className="meta">
        <Meter value={belief.confidence} tone={avoid ? 'warn' : 'gold'} />
        <b>{Math.round(belief.confidence * 100)}%</b>
        <span className="tally" title="Held, failed">
          {belief.hits}✓ {belief.misses}✗
        </span>
        <span className="schedule">
          {belief.schedule.slice(-12).map((hit, i) => (
            <i key={i} className={hit ? 'hit' : ''} />
          ))}
        </span>
      </div>
      <div className="flags">
        {resistance > 0.35 && <span title="Answered irregularly, so silence proves nothing">stubborn</span>}
        {belief.revealed && <span title="From a sermon, not from experience">revealed</span>}
        {belief.deityId && (
          <span className="sig">
            <Sigil id={belief.deityId} size={14} />
          </span>
        )}
      </div>
      <div className="source">{sourceOf(sim, agent, belief)}</div>
      {(belief.refined ?? 0) > 0 && (
        <div className="refined">
          Failed {belief.refined === 1 ? 'once' : `${belief.refined} times`}; not done right, they decided. Now:{' '}
          {phraseOf(belief.subject, sim.beliefContext())}.
        </div>
      )}
      {belief.evidence && belief.evidence.length > 0 && (
        <ol className="evidence" title={belief.heard ? 'As it was told to them' : 'What they lived through'}>
          {belief.evidence.slice(-5).map((ev, i) => (
            <li key={`${ev.tick}-${i}`}>
              <time>{formatTick(ev.tick)}</time>
              <span>{ev.text}</span>
              <em>
                {ev.part}
                {ev.bout > 1 ? `, ${ordinal(ev.bout)} time that day` : ''}
              </em>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}

const ordinal = (n: number) => (n === 2 ? 'second' : n === 3 ? 'third' : `${n}th`);

/**
 * Where a belief came from, in a phrase. Watched, told, taught at home, told off
 * for it, or lived through, which is the only one with evidence of its own.
 */
function sourceOf(sim: Simulation, agent: Agent, belief: Belief): string {
  const nameOf = (id: string) => sim.agentsById.get(id)?.name ?? 'someone now gone';
  const learned = agent.learnedFrom?.[belief.lineage];
  if (learned) {
    const who = nameOf(learned.from);
    switch (learned.how) {
      case 'saw':
        return `Picked it up watching ${who}. Nobody explained it.`;
      case 'kin':
        return `From ${who}, at home, before they could have said why.`;
      case 'scolded':
        return `${who} rounded on them for it once. They have kept to it since.`;
      default:
        return learned.borne ? `Told by ${who}, and then it happened to them.` : `Told by ${who}.`;
    }
  }
  if (belief.revealed) return 'From a sermon.';
  if (belief.heard) {
    return belief.originId && belief.originId !== agent.id ? `Heard it from ${nameOf(belief.originId)}.` : 'Heard it from somebody.';
  }
  const evidence = belief.evidence ?? [];
  const own = evidence.filter((e) => e.text.startsWith(agent.name)).length;
  const seen = evidence.length - own;
  if (!evidence.length) return 'Lived it.';
  if (!seen) return `Lived it: ${own === 1 ? 'once was enough' : `${own} times it went this way`}.`;
  if (!own) return `Watched it go this way for others, ${seen === 1 ? 'once' : `${seen} times`}.`;
  return `Saw it happen to others, then it happened to them: ${evidence.length} times in all.`;
}

/**
 * The suspicions that have not become beliefs yet: coincidences noticed more
 * than once, against the times the cue came without the outcome.
 */
function Hunches({ sim, agent }: { sim: Simulation; agent: Agent }) {
  const ctx = sim.beliefContext();
  const ranked = agent.hunches
    .filter((h) => h.noticed >= 2)
    .map((h) => ({ h, strength: hunchStrength(agent, h) }))
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 4);
  if (!ranked.length) return null;
  const top = ranked[0].strength || 1;

  return (
    <Section title="Half-noticed">
      {ranked.map(({ h, strength }) => (
        <div key={h.key} className="hunch">
          <div className="claim">
            {capitalise(beliefClause({ subject: h.subject, outcome: h.outcome, mode: h.mode } as Belief, null, ctx))}?
          </div>
          <div className="meta">
            <Meter value={Math.min(1, strength / top)} tone="faint" />
            <span className="tally" title="Held, failed, came without it">
              {h.noticed}✓ {h.misses.toFixed(1)}✗ {h.stray.toFixed(1)} without
            </span>
          </div>
          {h.episodes.length > 0 && h.episodes[h.episodes.length - 1].text && (
            <div className="source">Last: {h.episodes[h.episodes.length - 1].text}</div>
          )}
        </div>
      ))}
    </Section>
  );
}

// ------------------------------------------------------------------ social

const HOW: Record<string, string> = { saw: 'watched', told: 'told', kin: 'at home', scolded: 'scolded' };

function Social({ sim, agent, onSelect }: { sim: Simulation; agent: Agent; onSelect: (id: string) => void }) {
  const Name = ({ id }: { id: string }) => {
    const other = sim.agentsById.get(id);
    if (!other) return <span className="faint">someone now gone</span>;
    return (
      <button className="name" onClick={() => onSelect(id)}>
        {other.name}
      </button>
    );
  };

  // Who taught them what.
  const taught = agent.beliefs
    .map((b) => ({ belief: b, from: agent.learnedFrom?.[b.lineage] }))
    .filter((x): x is { belief: Belief; from: NonNullable<typeof x.from> } => Boolean(x.from));

  // Trust: whoever they have a recorded view of, or know.
  const known = new Set<string>([...Object.keys(agent.trust ?? {}), ...Object.keys(agent.familiar ?? {})]);
  const trust = [...known]
    .map((id) => sim.agentsById.get(id))
    .filter((a): a is Agent => Boolean(a?.alive) && a!.id !== agent.id)
    .map((a) => ({ a, t: trustIn(agent, a) }))
    .sort((x, y) => y.t - x.t);

  const grudges = Object.entries(agent.grudges)
    .filter(([id, v]) => v > 0.08 && sim.agentsById.get(id)?.alive)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const disputes = sim.living
    .filter((a) => a.id !== agent.id)
    .map((a) => ({ who: a, pairs: quarrels(agent, a) }))
    .filter((d) => d.pairs.length > 0)
    .slice(0, 3);

  const spread = new Set(
    sim.living
      .filter((a) => a.id !== agent.id)
      .flatMap((a) => a.beliefs.filter((b) => b.originId === agent.id).map((b) => b.lineage)),
  ).size;
  const carriers = sim.living.filter((a) => a.id !== agent.id && a.beliefs.some((b) => b.originId === agent.id)).length;
  const meeting = agent.lastMeeting;

  return (
    <>
      <Section title="Learned from">
        {taught.length === 0 && <p className="faint">Everything they hold, they came to themselves.</p>}
        {taught.map(({ belief, from }) => (
          <div key={belief.id} className="taught">
            <Name id={from.from} />
            <span className="how">{HOW[from.how] ?? from.how}</span>
            <span className="what">{sim.beliefLine(belief)}</span>
          </div>
        ))}
      </Section>

      <Section title="Believes">
        {trust.length === 0 && <p className="faint">Nobody yet in particular.</p>}
        <div className="rows">
          {trust.slice(0, 6).map(({ a, t }) => (
            <div key={a.id} className="row">
              <Name id={a.id} />
              <Meter value={t} tone={t < 0.3 ? 'warn' : undefined} />
              <b>{Math.round(t * 100)}</b>
            </div>
          ))}
        </div>
      </Section>

      {(grudges.length > 0 || disputes.length > 0) && (
        <Section title="At odds with">
          <div className="rows">
            {grudges.map(([id, v]) => (
              <div key={id} className="row">
                <Name id={id} />
                <Meter value={Math.min(1, v)} tone="warn" />
                <b>{avoids(agent, sim.agentsById.get(id)!) ? 'avoids' : ''}</b>
              </div>
            ))}
          </div>
          {disputes.map((d) => (
            <p key={d.who.id} className="line faint">
              <Name id={d.who.id} /> holds that {sim.beliefClause(d.pairs[0][1])}.
            </p>
          ))}
        </Section>
      )}

      {meeting && (
        <Section title={`Last met ${meeting.withName}`}>
          <p className="line">
            {readHalf(meeting.field, meeting.exchange)}. Read after as <em>{meeting.reading.replace(/_/g, ' ')}</em>.
          </p>
          <div className="rows compact">
            {FIELD_ROWS.filter((row) => Math.abs(meeting.field[row.key]) > 0.02).map((row) => (
              <div key={row.key} className="row" title={row.hint}>
                <span>{row.label}</span>
                <Meter value={Math.abs(meeting.field[row.key])} tone="faint" />
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="Reach">
        <p className="line">
          {spread
            ? `${carriers} ${carriers === 1 ? 'person carries' : 'people carry'} ${spread} ${spread === 1 ? 'idea' : 'ideas'} that started with them.`
            : 'Nobody is repeating anything they started.'}
          {agent.news && ' Looking for someone to tell.'}
        </p>
        {agent.veneration > 0.15 && (
          <div className="row">
            <span>Venerated</span>
            <Meter value={agent.veneration} tone="gold" />
          </div>
        )}
        {agent.descendantOf.length > 0 && <p className="line faint">Of the line of {agent.descendantOf.join(', ')}.</p>}
      </Section>
    </>
  );
}

/** The parts of an encounter worth showing, named plainly. */
const FIELD_ROWS: { key: keyof Field; label: string; hint: string }[] = [
  { key: 'contradiction', label: 'cannot both be right', hint: 'The sharpest thing between them that will not resolve' },
  { key: 'overlap', label: 'already agree', hint: 'How much of what each holds, the other holds too' },
  { key: 'novelty', label: 'never heard it', hint: 'How new what was being pressed would be to them' },
  { key: 'conviction', label: 'sure of it', hint: 'How confident they are in what they were pressing' },
  { key: 'charisma', label: 'listened to', hint: 'Force of personality' },
  { key: 'standing', label: 'looked up to', hint: 'Veneration, and speaking for a faith' },
  { key: 'yielding', label: 'the other gives', hint: 'Conformity, low skepticism, wanting company' },
  { key: 'audience', label: 'watched', hint: 'How many were close enough to be part of it' },
  { key: 'grudge', label: 'ill feeling', hint: 'What they already held against the other' },
  { key: 'duress', label: 'hard times', hint: 'How far the village has fallen below what it is used to' },
];

// ------------------------------------------------------------------ places

export function PlaceInspector({
  sim,
  place,
  onClose,
  onSelect,
}: {
  sim: Simulation;
  place: Structure;
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  const religion = place.religionId ? sim.religions.get(place.religionId) : null;
  const here = sim.living.filter((a) => dist(a.pos, place.pos) < siteRadius(place) + 1.5);
  const holders = place.lineage ? sim.living.filter((a) => a.beliefs.some((b) => b.lineage === place.lineage)) : [];

  return (
    <div className="inspector">
      <header className="ins-head">
        <div className="place-mark">
          {place.lineage ? <Sigil id={place.lineage} size={40} /> : <Icon name="place" size={28} />}
        </div>
        <div className="who">
          <h2>{capitalise(structureLabel(place))}</h2>
          <div className="act-now">{structureDescription(place)}</div>
          {religion && (
            <div className="faith" style={{ color: religion.colour }}>
              {religion.name}
            </div>
          )}
        </div>
        <button className="ghost" onClick={onClose} aria-label="Close">
          <Icon name="close" />
        </button>
      </header>
      <div className="ins-body">
        {place.origin && (
          <Section title={`Since ${formatTick(place.origin.tick)}`}>
            <p className="line">{place.origin.account}</p>
            {place.origin.founders.length > 0 && (
              <p className="line faint">
                {place.origin.founders.map((id, i) => (
                  <Fragment key={id}>
                    {i > 0 && ', '}
                    {sim.agentsById.get(id)?.name ?? 'someone now gone'}
                  </Fragment>
                ))}
              </p>
            )}
          </Section>
        )}
        {holders.length > 0 && (
          <Section title="Held by">
            <p className="line">
              {holders.length} of {sim.living.length} still hold what it stands for.
            </p>
          </Section>
        )}
        <Section title="Here now">
          {here.length === 0 && <p className="faint">Nobody.</p>}
          <div className="roster compact">
            {here.slice(0, 8).map((a) => (
              <button key={a.id} className="person" onClick={() => onSelect(a.id)}>
                <Portrait agent={a} tick={sim.tick} size={34} />
                <span className="name">{a.name}</span>
                <span className="act">
                  <i>{ACTIVITIES[a.activity].glyph}</i>
                  {ACTIVITIES[a.activity].label}
                </span>
              </button>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ parts

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="sec">
      <h4>{title}</h4>
      {children}
    </section>
  );
}

export function Meter({ value, tone }: { value: number; tone?: 'warn' | 'gold' | 'cool' | 'faint' }) {
  return (
    <div className={`meter${tone ? ` ${tone}` : ''}`}>
      <i style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
