import { canAskHub } from '../lib/hub';
import { navigate } from '../lib/router';
import { Icon } from './Icon';
import { SearchBox } from './SearchBox';

export function Home({ onMine, asking }: { onMine: () => void; asking: boolean }) {
  return (
    <div className="home">
      <div>
        <h1>A CV for anyone on Qortal</h1>
        <p className="home-lead">
          Look up a name to see how long they’ve been here, what they’ve published and the groups they’re in. Save it as a
          PDF or share the link.
        </p>
        <SearchBox large autoFocus />
        <div className="home-more">
          {canAskHub() ? (
            <button type="button" className="btn btn-outlined" onClick={onMine} disabled={asking}>
              <Icon name="person" />
              {asking ? 'Waiting for Hub…' : 'Open my CV'}
            </button>
          ) : null}
          <button type="button" className="btn btn-outlined" onClick={() => navigate({ page: 'pinned' })}>
            <Icon name="pin" />
            Pinned CVs
          </button>
        </div>
        <p className="home-note">
          Want to become a minter? {canAskHub() ? 'Open your CV' : 'Open QCV in Qortal Hub'}, write about yourself and pin it. Minter
          Admins and minters at level 5 or above look there for people to nominate.
        </p>
      </div>
      <Sheet />
    </div>
  );
}

/** A small drawing of a CV. */
function Sheet() {
  const line = (x: number, y: number, w: number, strong = false) => (
    <rect key={`${x}-${y}`} x={x} y={y} width={w} height={5} rx={2.5} fill="currentColor" opacity={strong ? 0.42 : 0.16} />
  );
  return (
    <div className="home-sheet" aria-hidden>
      <svg viewBox="0 0 268 360">
        <circle cx="34" cy="34" r="30" fill="var(--qp-primary)" opacity="0.28" />
        <circle cx="34" cy="27" r="10" fill="var(--qp-primary)" />
        <path d="M14 54c3-12 11-16 20-16s17 4 20 16a30 30 0 0 1-40 0Z" fill="var(--qp-primary)" />
        <rect x="82" y="16" width="118" height="11" rx="5.5" fill="currentColor" opacity="0.6" />
        {line(82, 37, 90)}
        {line(82, 49, 140)}
        <path d="M0 92h268M92 92v268" stroke="currentColor" opacity="0.16" />
        {[118, 132, 146, 160, 174].map((y) => [line(0, y, 34), line(56, y, 20, true)])}
        {[214, 236, 258].map((y, i) => (
          <g key={y}>
            <rect x="0" y={y} width="76" height="6" rx="3" fill="currentColor" opacity="0.12" />
            <rect x="0" y={y} width={[76, 48, 22][i]} height="6" rx="3" fill="var(--qp-primary)" />
          </g>
        ))}
        {[118, 131, 144].map((y, i) => line(112, y, [156, 148, 96][i]!))}
        <path d="M117 180v70" stroke="currentColor" strokeWidth="2" opacity="0.2" />
        {[180, 215, 250].map((y, i) => (
          <g key={y}>
            <circle cx="117" cy={y} r="5" fill={i === 0 ? 'var(--qp-primary)' : 'var(--qp-paper)'} stroke="var(--qp-primary)" strokeWidth="2" />
            {line(134, y - 6, [92, 116, 74][i]!, true)}
            {line(134, y + 4, [60, 44, 82][i]!)}
          </g>
        ))}
        {[18, 30, 22, 44, 36, 58, 40, 50, 28].map((h, i) => (
          <rect key={i} x={112 + i * 17.4} y={352 - h} width="13" height={h} rx="3" fill="var(--qp-primary)" opacity="0.75" />
        ))}
      </svg>
    </div>
  );
}
