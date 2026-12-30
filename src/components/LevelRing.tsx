import type { CSSProperties } from 'react';

const TOP_LEVEL = 10;
const GAP_DEG = 5;

const point = (r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(50 + r * Math.cos(a)).toFixed(3)} ${(50 + r * Math.sin(a)).toFixed(3)}`;
};

/** Ten arcs round an avatar, one lit for each minting level, their colour turning as they go round. Decoration: the level is written beside it. */
export function LevelRing({ level, width = 2.6 }: { level: number; width?: number }) {
  const r = 50 - width / 2;
  const step = 360 / TOP_LEVEL;
  return (
    <svg className="ring" viewBox="0 0 100 100" aria-hidden focusable="false">
      {Array.from({ length: TOP_LEVEL }, (_, i) => (
        <path
          key={i}
          className={i < level ? 'is-lit' : undefined}
          style={{ '--cv-j': i, '--part': `${Math.round((i / (TOP_LEVEL - 1)) * 100)}%` } as CSSProperties}
          d={`M${point(r, i * step + GAP_DEG / 2)}A${r} ${r} 0 0 1 ${point(r, (i + 1) * step - GAP_DEG / 2)}`}
          fill="none"
          strokeWidth={width}
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}
