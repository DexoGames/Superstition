import { covenantHint, godhood, progressOf } from '../sim/game';
import type { Simulation } from '../sim/sim';
import { SPECIES } from '../sim/species';
import { Sigil } from './Sigil';
import { formatTick } from './Chronicle';

/**
 * The game's own panel. In Observe mode it explains what the other mode is and
 * otherwise stays out of the way; there is no obligation to play.
 */
export function CovenantPanel({ sim, onMode }: { sim: Simulation; onMode: (m: 'observe' | 'covenant') => void }) {
  const game = sim.game;
  const belief = godhood(sim);

  return (
    <div className="panel">
      <div className="mode-switch">
        <button className={game.mode === 'observe' ? 'on' : ''} onClick={() => onMode('observe')}>
          Observe
        </button>
        <button className={game.mode === 'covenant' ? 'on' : ''} onClick={() => onMode('covenant')}>
          Covenant
        </button>
      </div>

      <h4>Are you believed in?</h4>
      <div className="reading">
        <b>{SPECIES.plural} who name someone behind it</b>
        <span>{Math.round(belief.faith * 100)}%</span>
      </div>
      <div className="bar warm">
        <i style={{ width: `${belief.faith * 100}%` }} />
      </div>
      <p className="note" style={{ marginTop: 6 }}>
        {belief.faith > 0.6
          ? 'Most of them are certain something intends all this. None of them can tell it is you.'
          : belief.faith > 0.25
            ? 'Some of them have started saying a name when the sky does something.'
            : 'They think the weather is just weather.'}
      </p>

      {game.mode === 'observe' ? (
        <>
          <h4>Observing</h4>
          <p className="note">
            Nothing is asked of you. Touch the weather or do not; the {SPECIES.plural} will build a
            theology either way, and this panel will keep score of whether any of it is aimed at
            you.
          </p>
          <p className="note">
            <b>Covenant</b> mode sets you a specific thing to make them believe. You are never
            given a way to say it — only weather, and the patience to use it.
          </p>
        </>
      ) : (
        <Covenant sim={sim} />
      )}

      {game.history.length > 0 && (
        <>
          <h4>Kept</h4>
          {game.history.map((entry) => (
            <div className="reading" key={entry.keptAt}>
              <b>{entry.text}</b>
              <span>{formatTick(entry.keptAt)}</span>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function Covenant({ sim }: { sim: Simulation }) {
  const game = sim.game;

  if (game.lost) {
    return (
      <>
        <h4>Nobody left</h4>
        <p className="empty">
          The last of them is dead, and the commandment is still outstanding. There is nobody to
          believe anything now.
        </p>
      </>
    );
  }

  if (!game.covenant) {
    return (
      <>
        <h4>Waiting</h4>
        <p className="note">
          Nothing is asked yet. Give them a little while to start doing things worth noticing.
        </p>
      </>
    );
  }

  const progress = progressOf(sim, game.covenant);
  const target = Math.ceil(progress.population * game.covenant.share);

  return (
    <>
      <h4>The commandment · {game.kept} kept</h4>
      <div className="card" style={{ borderLeftColor: 'var(--gold)' }}>
        <div className="card-head">
          <Sigil id={game.covenant.id} size={26} />
          <h3 style={{ fontSize: 15 }}>{progress.text}</h3>
        </div>
        <div className="sub">Set {formatTick(game.covenant.bornTick)}</div>

        <div className="bar warm" style={{ marginTop: 10, height: 6 }}>
          <i style={{ width: `${progress.fraction * 100}%` }} />
        </div>
        <div className="sub" style={{ marginTop: 4 }}>
          {progress.holders} of {progress.population} hold it — {target} needed
        </div>

        <p className="note" style={{ marginTop: 10 }}>
          {covenantHint(game.covenant)}
        </p>
      </div>

      <p className="note">
        You cannot tell them. You can only make the thing happen at the moment they are doing it,
        often enough that they work it out for themselves — and then let it spread.
      </p>
    </>
  );
}
