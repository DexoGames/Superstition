import { phraseOf } from '../sim/terms';
import type { Simulation } from '../sim/sim';
import { EVENTS, type EventKind } from '../sim/types';
import type { LlmLayer } from '../sim/llm';
import { History } from './History';

export function SignsPanel({ sim, llm }: { sim: Simulation; llm: LlmLayer | null }) {
  const census = sim.beliefCensus();
  const pleases = rank(census, 'do', sim.termContext);
  const angers = rank(census, 'avoid', sim.termContext);

  return (
    <div className="panel">
      <h4>How they read you</h4>
      <p className="note">
        Aggregated from everything the village currently believes. This is the god they think you
        are — which may not be the god you have been.
      </p>

      <h4 style={{ marginTop: 14 }}>What pleases you</h4>
      {pleases.length === 0 && <p className="empty">Nothing yet.</p>}
      {pleases.map((row) => (
        <div className="reading" key={row.label}>
          <b>{row.label}</b>
          <span>{row.holders} keep it</span>
        </div>
      ))}

      <h4>What angers you</h4>
      {angers.length === 0 && <p className="empty">Nothing is forbidden yet.</p>}
      {angers.map((row) => (
        <div className="reading" key={row.label}>
          <b>{row.label}</b>
          <span>{row.holders} avoid it</span>
        </div>
      ))}

      <h4>How belief spread</h4>
      <History sim={sim} />

      <h4>Where the credit goes</h4>
      <Attribution sim={sim} />

      <h4>Every idea in the village</h4>
      {census.slice(0, 14).map((row) => (
        <div key={row.lineage} className={`belief${row.example.mode === 'avoid' ? ' avoid' : ''}`}>
          <div className="line">{row.text}</div>
          <div className={`bar${row.example.mode === 'avoid' ? ' avoid' : ''}`}>
            <i style={{ width: `${(row.holders / Math.max(1, sim.living.length)) * 100}%` }} />
          </div>
          <div className="meta">
            <span>
              {row.holders}/{sim.living.length} hold it
            </span>
            <span>{Math.round(row.confidence * 100)}% average conviction</span>
          </div>
        </div>
      ))}

      <h4>Claude</h4>
      <LlmSettings sim={sim} llm={llm} />
    </div>
  );
}

/**
 * Do they think a person is behind this, or that it just happens?
 *
 * Scored only against the event kinds the player has actually been causing, so
 * it measures whether they have noticed you rather than whether they are pious.
 */
function Attribution({ sim }: { sim: Simulation }) {
  const kinds = (Object.keys(EVENTS) as EventKind[]).filter((k) => (sim.causedByGod[k] ?? 0) > 0);
  if (!kinds.length) {
    return (
      <p className="empty">
        You have not done anything yet. Everything they believe, they worked out from weather that
        happened on its own.
      </p>
    );
  }

  let named = 0;
  let total = 0;
  for (const agent of sim.living) {
    for (const belief of agent.beliefs) {
      if (!kinds.includes(belief.outcome)) continue;
      total += 1;
      if (belief.deityId) named += 1;
    }
  }

  const divine = kinds.reduce((sum, k) => sum + (sim.causedByGod[k] ?? 0), 0);
  const natural = kinds.reduce((sum, k) => sum + (sim.causedByNature[k] ?? 0), 0);
  const share = divine / Math.max(1, divine + natural);

  return (
    <>
      <div className="reading">
        <b>Beliefs about things you caused</b>
        <span>{total}</span>
      </div>
      <div className="reading">
        <b>…that name someone behind it</b>
        <span>{total ? `${Math.round((named / total) * 100)}%` : '—'}</span>
      </div>
      <div className="reading">
        <b>Your actual share of those events</b>
        <span>{Math.round(share * 100)}%</span>
      </div>
      <p className="note" style={{ marginTop: 8 }}>
        {total === 0
          ? 'Nobody has formed a belief about anything you have done.'
          : named / total > 0.6
            ? 'They are right that something intends this. They have no idea it is you, and no way to find out.'
            : 'They mostly think it is just how the world is. You are doing things; nobody is being thanked.'}
      </p>
    </>
  );
}

function LlmSettings({ sim, llm }: { sim: Simulation; llm: LlmLayer | null }) {
  if (!llm) return null;

  if (!llm.enabled) {
    return (
      <p className="note">
        <span className="pill">off</span> No <code>ANTHROPIC_API_KEY</code> found. Everything works
        — gods, sects and creeds are named procedurally. Copy <code>.env.example</code> to{' '}
        <code>.env</code>, add a key and restart to have Claude name them instead, write what people
        say about what they saw, and let prophets invent new doctrine.
      </p>
    );
  }

  const toggle = (key: 'naming' | 'testimony' | 'sermons' | 'scripture', label: string, hint: string) => (
    <label className="toggle" title={hint}>
      <input
        type="checkbox"
        checked={llm.settings[key]}
        onChange={(e) => {
          llm.settings[key] = e.target.checked;
          sim.bump();
        }}
      />
      {label}
    </label>
  );

  return (
    <>
      <p className="note">
        <span className="pill live">live</span> {llm.calls} calls used of {llm.settings.budget}
        {llm.pending > 0 && ` · ${llm.pending} in flight`}
        {llm.lastError && ` · last error: ${llm.lastError}`}
      </p>
      {toggle('naming', 'Name gods and sects', 'Claude names each god and sect from the events that produced it')}
      {toggle('testimony', 'Testimony', 'First-person accounts of what someone thinks they saw')}
      {toggle('sermons', 'Prophets invent doctrine', 'Sermons return a new rule that is written back into the simulation')}
      {toggle('scripture', 'Scripture', 'Periodically rewrites the record into the passage their descendants inherit')}
      <p className="note" style={{ marginTop: 8 }}>
        Calls are queued one at a time and throttled hard; the simulation never waits on them.
      </p>
    </>
  );
}

function rank(
  census: ReturnType<Simulation['beliefCensus']>,
  mode: 'do' | 'avoid',
  ctx: { regionName(r: number): string; personName(id: string): string | null },
): { label: string; holders: number }[] {
  const totals = new Map<string, number>();
  for (const row of census) {
    if (row.example.mode !== mode) continue;
    const label = phraseOf(row.example.subject, ctx);
    totals.set(label, (totals.get(label) ?? 0) + row.holders);
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([label, holders]) => ({ label: capitalise(label), holders }));
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
