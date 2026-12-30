import { useMemo, useState, type CSSProperties } from 'react';
import { peerCount, type Peers } from '../lib/cv/history';
import { peerWords, usePerson } from '../lib/cv/person';
import { webOf, type WebNode } from '../lib/cv/web';
import { cx } from '../lib/cx';
import { formatCount } from '../lib/format';
import { Avatar } from './Avatar';
import { ConnectionsDialog } from './ConnectionsDialog';
import { Icon, type IconName } from './Icon';
import { Name } from './Name';
import { PeerRow } from './PeerRow';

const SIDES = [
  ['in', 'received', 'Received from'],
  ['out', 'sent', 'Sent to'],
  ['both', 'both', 'Both ways'],
] as const satisfies readonly (readonly [WebNode['side'], IconName, string])[];

/**
 * Who the account trades payments with: it in the middle, who paid it on the
 * left, who it paid on the right, and those paid both ways below. How many
 * payments, never how much. It shows the most frequent, more on request, and
 * everyone in a list.
 */
export function ConnectionsWeb({ history, address, name, label }: { history: Peers; address: string; name: string; label: string }) {
  const [more, setMore] = useState(false);
  const [listed, setListed] = useState(false);
  /** Everyone, once they were read for the list: a saved copy has only the first of each side. */
  const [whole, setWhole] = useState<Peers | null>(null);
  const peers = whole && history.peers.length < peerCount(history) ? whole : history;
  const total = peerCount(peers);
  const web = useMemo(() => webOf(peers, more), [peers, more]);
  const grows = useMemo(() => webOf(peers, true).nodes.length > webOf(peers).nodes.length, [peers]);
  const [at, setAt] = useState<string | null>(null);
  const most = Math.max(...web.nodes.map((n) => n.count));
  const thick = (n: WebNode) => 1.5 + 3 * Math.sqrt(n.count / most);
  const line = (n: WebNode, x1: number) => (
    <line
      key={n.address}
      className={cx(`is-${n.side}`, at !== null && at !== n.address && 'is-dim')}
      x1={x1}
      y1={web.middle}
      x2={n.x}
      y2={n.y}
      strokeWidth={thick(n)}
      vectorEffect="non-scaling-stroke"
    />
  );
  const sides = web.nodes.filter((n) => n.place !== 'below');
  const below = web.nodes.filter((n) => n.place === 'below');

  return (
    <>
      <div className="web" style={{ height: web.height }} onPointerLeave={() => setAt(null)}>
        {/* Each as wide as the places its lines go to, so they meet at any width. */}
        <svg className="web-lines is-sides" viewBox={`-1 0 2 ${web.height}`} preserveAspectRatio="none" aria-hidden>
          {sides.map((n) => line(n, 0))}
        </svg>
        <svg className="web-lines" viewBox={`0 0 1 ${web.height}`} preserveAspectRatio="none" aria-hidden>
          {below.map((n) => line(n, 0.5))}
        </svg>
        {SIDES.map(([side, icon, words]) =>
          web.totals[side] ? (
            <p key={side} className={`web-head is-${side}`} style={side === 'both' ? { top: web.middle + 58 } : undefined}>
              <Icon name={icon} size={14} />
              {words} <strong>{formatCount(web.totals[side])}</strong>
            </p>
          ) : null,
        )}
        <span className="web-me" style={{ top: web.middle }}>
          <Avatar name={name} size={84} />
          <span className="visually-hidden">{label}</span>
        </span>
        {web.nodes.map((n, i) => (
          <WebPerson key={n.address} node={n} index={i} dim={at !== null && at !== n.address} onAt={setAt} />
        ))}
      </div>
      {/* Narrow screens have no room for names in the web. */}
      <ul className="web-list cv-screen">
        {web.nodes
          .slice()
          .sort((a, b) => b.count - a.count)
          .slice(0, more ? undefined : 8)
          .map((n) => (
            <li key={n.address}>
              <PeerRow peer={n} />
            </li>
          ))}
      </ul>
      <div className="web-foot cv-screen">
        {grows ? (
          <button type="button" className="btn btn-text cv-show" aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? 'Show fewer' : 'Show more'}
          </button>
        ) : null}
        {total > 1 ? (
          <button type="button" className="btn btn-text cv-show" onClick={() => setListed(true)}>
            See all {formatCount(total)}
          </button>
        ) : null}
        <span className="cv-muted">The most payments first, whatever the amount.</span>
      </div>
      {listed ? <ConnectionsDialog address={address} label={label} peers={peers} onWhole={setWhole} onClose={() => setListed(false)} /> : null}
    </>
  );
}

function WebPerson({ node, index, dim, onAt }: { node: WebNode; index: number; dim: boolean; onAt: (at: string | null) => void }) {
  const { name, shown, link } = usePerson(node.address);
  const both = node.received + node.sent;
  return (
    <a
      {...link}
      className={cx('web-node', `is-${node.side}`, `is-${node.place}`, dim && 'is-dim')}
      style={
        {
          top: node.y,
          '--x': node.x,
          '--size': `${node.size}px`,
          '--in': `${both ? (node.received / both) * 100 : 0}%`,
          '--cv-j': index,
        } as CSSProperties
      }
      aria-label={`${shown}: ${peerWords(node)}. Open their CV`}
      title={`${shown}: ${peerWords(node)}`}
      onPointerEnter={() => onAt(node.address)}
      onFocus={() => onAt(node.address)}
      onBlur={() => onAt(null)}
    >
      <span className="web-avatar">
        <Avatar name={name} size={node.size} />
      </span>
      <span className="web-text">
        <span className="web-name">
          <Name>{shown}</Name>
        </span>
        <span className="web-count">{peerWords(node)}</span>
      </span>
    </a>
  );
}
