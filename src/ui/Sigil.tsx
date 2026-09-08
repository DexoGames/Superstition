import { sigilFor, sigilPaths } from '../sim/sigil';

/**
 * The mark of a god or an idea, as an inline SVG for the panels. The same
 * function draws it on the canvas, so a mark over somebody's head and the mark
 * on their sect's card are visibly the same thing.
 */
export function Sigil({
  id,
  size = 24,
  colour = '#d9a441',
}: {
  id: string;
  size?: number;
  colour?: string;
}) {
  const sigil = sigilFor(id);
  const r = size / 2 - 1;
  const paths = sigilPaths(sigil, r);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`}
      style={{ flex: 'none', verticalAlign: 'middle' }}
      aria-hidden
    >
      {paths.map((path, i) => (
        <path
          key={i}
          d={path.d}
          fill={path.fill ? colour : 'none'}
          stroke={path.fill ? 'none' : colour}
          strokeWidth={Math.max(1, size * 0.075)}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
