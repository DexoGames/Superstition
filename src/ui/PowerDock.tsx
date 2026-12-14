import { useEffect, useState } from 'react';
import { MAX_FAVOUR, POWER_BY_ID, POWERS, type PowerDef, type PowerId } from '../sim/powers';
import { EVENTS } from '../sim/types';
import { Icon, type IconName } from './Icon';

/**
 * What you can do, folded into four kinds at the edge of the map. Closed, it is
 * the favour you have and four buttons; open, one row of powers with their cost.
 * Every power is still here; they are just not all shouting at once.
 */
const GROUPS: { id: string; label: string; icon: IconName; powers: PowerId[] }[] = [
  { id: 'signs', label: 'Signs', icon: 'sign', powers: ['sunbeam', 'rainbow', 'fog', 'wind'] },
  { id: 'sky', label: 'Sky', icon: 'rain', powers: ['rain', 'storm', 'lightning', 'hail'] },
  { id: 'season', label: 'Season', icon: 'season', powers: ['frost', 'heat', 'drought'] },
  { id: 'land', label: 'Land', icon: 'land', powers: ['bounty', 'blight', 'quake'] },
];

interface Props {
  favour: number;
  selected: PowerDef | null;
  onSelect: (power: PowerDef | null) => void;
}

export function PowerDock({ favour, selected, onSelect }: Props) {
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        onSelect(null);
        setOpen(null);
        return;
      }
      const index = Number(e.key);
      if (Number.isInteger(index) && index >= 1 && index <= 9) {
        const power = POWERS[index - 1];
        if (power) onSelect(selected?.id === power.id ? null : power);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSelect, selected]);

  const group = GROUPS.find((g) => g.id === open) ?? null;

  return (
    <div className="dock">
      {selected ? (
        <div className="dock-tray placing">
          <span className="glyph" style={{ color: EVENTS[selected.kind].colour }}>
            {selected.glyph}
          </span>
          <span>
            <b>{selected.label}</b>
            <em>{selected.hint}</em>
          </span>
          <button className="ghost" onClick={() => onSelect(null)} title="Esc">
            <Icon name="close" size={16} />
          </button>
        </div>
      ) : (
        group && (
          <div className="dock-tray">
            {group.powers.map((id) => {
              const power = POWER_BY_ID[id];
              return (
                <button
                  key={id}
                  className={`power${power.material ? '' : ' sign'}`}
                  disabled={favour < power.cost}
                  title={power.hint}
                  onClick={() => onSelect(power)}
                >
                  <span className="glyph" style={{ color: EVENTS[power.kind].colour }}>
                    {power.glyph}
                  </span>
                  <span className="label">{power.label}</span>
                  <span className="cost">{power.cost}</span>
                </button>
              );
            })}
          </div>
        )
      )}

      <div className="dock-bar">
        <div className="favour" title={`Favour ${Math.floor(favour)} of ${MAX_FAVOUR}`}>
          <Icon name="favour" size={16} />
          <b>{Math.floor(favour)}</b>
          <div className="meter">
            <i style={{ width: `${(favour / MAX_FAVOUR) * 100}%` }} />
          </div>
        </div>
        {GROUPS.map((g) => (
          <button
            key={g.id}
            className={`dock-cat${open === g.id ? ' on' : ''}`}
            onClick={() => {
              onSelect(null);
              setOpen(open === g.id ? null : g.id);
            }}
          >
            <Icon name={g.icon} size={17} />
            <span>{g.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
