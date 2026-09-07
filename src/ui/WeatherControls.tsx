import { useEffect } from 'react';
import { MAX_FAVOUR, POWERS, type PowerDef } from '../sim/powers';

interface Props {
  favour: number;
  selected: PowerDef | null;
  onSelect: (power: PowerDef | null) => void;
}

export function WeatherControls({ favour, selected, onSelect }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onSelect(null);
      const index = Number(e.key);
      if (Number.isInteger(index) && index >= 1 && index <= 9) {
        const power = POWERS[index - 1];
        if (power) onSelect(selected?.id === power.id ? null : power);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSelect, selected]);

  return (
    <div className="powers">
      <div className="powers-head">
        <h2>Favour</h2>
        <div className="hint">
          {selected
            ? `${selected.hint} — click the world to place it, Esc to cancel.`
            : 'Choose a power, or do nothing and watch what they make of the weather.'}
        </div>
      </div>

      <div className="favour-bar">
        <i style={{ width: `${(favour / MAX_FAVOUR) * 100}%` }} />
      </div>

      <div className="power-grid">
        {POWERS.map((power) => {
          const affordable = favour >= power.cost;
          const classes = ['power'];
          if (!power.material) classes.push('sign');
          if (selected?.id === power.id) classes.push('on');
          return (
            <button
              key={power.id}
              className={classes.join(' ')}
              disabled={!affordable}
              title={power.hint}
              onClick={() => onSelect(selected?.id === power.id ? null : power)}
            >
              <span className="glyph">{power.glyph}</span>
              <span className="label">{power.label}</span>
              <span className="cost">{power.cost}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
