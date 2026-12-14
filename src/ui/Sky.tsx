import { dayOf, daypartOf, moonAt, moonPhase } from '../sim/time';
import { seasonName } from '../sim/weather';

/**
 * The sky in one glyph: where the sun is in its arc, the moon as it is tonight,
 * and the day count beside them. The moon causes nothing, which is why it is
 * shown: a village cannot come to fear the dark moon without one to watch.
 */
export function Sky({ tick, daylight, season }: { tick: number; daylight: number; season: number }) {
  const part = daypartOf(tick);
  const phase = moonPhase(tick);
  const moon = phase === 'new' ? 'dark moon' : `${phase} moon`;
  const p = moonAt(tick);
  const waxing = p < 0.5;
  const lit = waxing ? p * 2 : (1 - p) * 2;
  const k = Math.cos(lit * Math.PI);
  const r = 6.5;
  // Lit limb: a half circle on the lit side, closed by the terminator ellipse.
  const side = waxing ? 1 : -1;
  const rx = Math.abs(k) * r;
  const sweepLimb = side > 0 ? 1 : 0;
  const sweepTerm = (k > 0) === (side > 0) ? 0 : 1;
  const litPath = `M0 ${-r} A${r} ${r} 0 0 ${sweepLimb} 0 ${r} A${rx} ${r} 0 0 ${sweepTerm} 0 ${-r}Z`;
  const day = dayOf(tick) + 1;

  return (
    <div className="sky" title={`Day ${day}, ${seasonName(season).toLowerCase()}, ${part}, ${moon}`}>
      <svg width="30" height="30" viewBox="-15 -15 30 30" aria-hidden="true">
        <circle r="13.5" fill={`rgba(123,163,196,${0.08 + daylight * 0.22})`} stroke="var(--line)" />
        <circle r={r} fill="rgba(40,46,56,0.9)" stroke="rgba(200,210,224,0.35)" strokeWidth="0.8" />
        {lit > 0.03 && <path d={litPath} fill="#e8e6d6" />}
      </svg>
      <div>
        <b>Day {day}</b>
        <span>
          {part}, {moon}
        </span>
      </div>
    </div>
  );
}
