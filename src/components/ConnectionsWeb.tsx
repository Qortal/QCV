import { useMemo, useState, type CSSProperties } from 'react';
import { peerCount, type Peer, type Peers } from '../lib/cv/history';
import { peerQort, peerWords, usePerson } from '../lib/cv/person';
import { useEveryone } from '../lib/cv/useEveryone';
import { webOf, type WebNode } from '../lib/cv/web';
import { cx } from '../lib/cx';
import { formatCount } from '../lib/format';
import { Avatar } from './Avatar';
import { ConnectionsDialog } from './ConnectionsDialog';
import { Icon, type IconName } from './Icon';
import { Name } from './Name';
import { PeerQort, PeerRow } from './PeerRow';

const SIDES = [
  ['in', 'received', 'Received from'],
  ['out', 'sent', 'Sent to'],
  ['both', 'both', 'Both ways'],
] as const satisfies readonly (readonly [WebNode['side'], IconName, string])[];

/**
 * Who the account trades payments with: it in the middle, who paid it on the
 * left, who it paid on the right, and those paid both ways below. It goes by
 * how many payments; pointing at someone shows how much QORT. It shows the most
 * frequent, more on request, and everyone in a list.
 */
export function ConnectionsWeb({ history, address, name, label }: { history: Peers; address: string; name: string; label: string }) {
  const [more, setMore] = useState(false);
  const [listed, setListed] = useState(false);
  const everyone = useEveryone(address, history);
  const total = peerCount(history);
  // Not from `everyone`: a payment since the saved copy would move people about under the pointer.
  const web = useMemo(() => webOf(history, more), [history, more]);
  const grows = useMemo(() => webOf(history, true).nodes.length > webOf(history).nodes.length, [history]);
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
  const amounts = useMemo(() => new Map(everyone.all?.peers.map((p) => [p.address, p])), [everyone.all]);
  const pointed = web.nodes.find((n) => n.address === at);

  return (
    <>
      <div className="web" style={{ height: web.height }} onPointerEnter={everyone.want} onFocus={everyone.want} onPointerLeave={() => setAt(null)}>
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
          <WebPerson key={n.address} node={n} known={amounts.get(n.address)} index={i} dim={at !== null && at !== n.address} onAt={setAt} />
        ))}
        {pointed ? <WebTip node={pointed} known={amounts.get(pointed.address)} failed={everyone.failed} /> : null}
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
          <button type="button" className="btn btn-text cv-show" 
            onClick={() => {
              everyone.want();
              setListed(true);
            }}
          >
            See all {formatCount(total)}
          </button>
        ) : null}
        <span className="cv-muted">The most payments first, whatever the amount.</span>
      </div>
      {listed ? <ConnectionsDialog label={label} saved={history} everyone={everyone} onClose={() => setListed(false)} /> : null}
    </>
  );
}

type PersonProps = {
  node: WebNode;
  /** With the QORT, once read. */
  known: Peer | undefined;
  index: number;
  dim: boolean;
  onAt: (at: string | null) => void;
};

function WebPerson({ node, known, index, dim, onAt }: PersonProps) {
  const { name, shown, link } = usePerson(node.address);
  const both = node.received + node.sent;
  const qort = known ? peerQort(known)?.map((q) => `${q.way === 'received' ? 'Received' : 'Sent'} ${q.amount}.`).join(' ') : '';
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
      aria-label={`${shown}: ${peerWords(node)}.${qort ? ` ${qort}` : ''} Open their CV`}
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

/** The QORT that went between them, under the one pointed at. */
function WebTip({ node, known, failed }: { node: WebNode; known: Peer | undefined; failed: boolean }) {
  const { shown } = usePerson(node.address);
  return (
    <div
      className={cx('web-tip', 'cv-screen', `is-${node.place}`)}
      style={{ top: node.y + node.size / 2 + 8, '--x': node.x, '--size': `${node.size}px` } as CSSProperties}
      aria-hidden
    >
      <strong>
        <Name>{shown}</Name>
      </strong>
      {known ? <PeerQort peer={known} words /> : <span className="cv-muted">{failed ? 'Couldn’t read the amounts' : 'Adding up the QORT…'}</span>}
    </div>
  );
}
