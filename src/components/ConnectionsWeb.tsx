import { useMemo, useState, type CSSProperties } from 'react';
import { inOrder, peerCount, weightOf, type Order, type Peers } from '../lib/cv/history';
import { peerQort, peerTotal, peerWords, usePerson } from '../lib/cv/person';
import { useEveryone } from '../lib/cv/useEveryone';
import { webOf, type WebNode } from '../lib/cv/web';
import { cx } from '../lib/cx';
import { formatCount } from '../lib/format';
import { Avatar } from './Avatar';
import { ConnectionsDialog } from './ConnectionsDialog';
import { Icon, type IconName } from './Icon';
import { Name } from './Name';
import { OrderToggle } from './OrderToggle';
import { PeerQort, PeerRow } from './PeerRow';

const SIDES = [
  ['in', 'received', 'Received from'],
  ['out', 'sent', 'Sent to'],
  ['both', 'both', 'Both ways'],
] as const satisfies readonly (readonly [WebNode['side'], IconName, string])[];

/**
 * Who the account trades payments with: it in the middle, who paid it on the
 * left, who it paid on the right, and those paid both ways below. The most QORT
 * first, or the most payments; pointing at someone shows how much went each way.
 * It shows a few of each, more on request, and everyone in a list.
 */
export function ConnectionsWeb({ history, address, name, label }: { history: Peers; address: string; name: string; label: string }) {
  const [more, setMore] = useState(false);
  const [listed, setListed] = useState(false);
  const [wanted, setOrder] = useState<Order>('qort');
  const everyone = useEveryone(address, history);
  // A saved copy has no QORT to go by: by payments until everyone is read.
  const order = everyone.all ? wanted : 'payments';
  const peers = everyone.all ?? history;
  const total = peerCount(peers);
  const web = useMemo(() => webOf(peers, order, more), [peers, order, more]);
  const grows = useMemo(() => webOf(peers, order, true).nodes.length > webOf(peers, order).nodes.length, [peers, order]);
  const [at, setAt] = useState<string | null>(null);
  const line = (n: WebNode, x1: number) => (
    <line
      key={n.address}
      className={cx(`is-${n.side}`, at !== null && at !== n.address && 'is-dim')}
      x1={x1}
      y1={web.middle}
      x2={n.x}
      y2={n.y}
      strokeWidth={1.5 + 3 * Math.sqrt(n.share)}
      vectorEffect="non-scaling-stroke"
    />
  );
  const sides = web.nodes.filter((n) => n.place !== 'below');
  const below = web.nodes.filter((n) => n.place === 'below');
  const pointed = web.nodes.find((n) => n.address === at);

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
          <WebPerson key={n.address} node={n} order={order} index={i} dim={at !== null && at !== n.address} onAt={setAt} />
        ))}
        {pointed ? <WebTip node={pointed} failed={everyone.failed} /> : null}
      </div>
      {/* Narrow screens have no room for names in the web. */}
      <ul className="web-list cv-screen">
        {inOrder(web.nodes, order)
          .slice(0, more ? undefined : 8)
          .map((n) => (
            <li key={n.address}>
              <PeerRow peer={n} amounts={order === 'qort'} />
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
        <div className="web-order">
          {everyone.all ? null : (
            <span className="cv-muted" role="status">
              {everyone.failed ? 'Couldn’t read the QORT.' : 'Adding up the QORT…'}
            </span>
          )}
          {everyone.failed ? (
            <button type="button" className="btn btn-text" onClick={everyone.retry}>
              Try again
            </button>
          ) : (
            <OrderToggle order={wanted} onOrder={setOrder} />
          )}
        </div>
      </div>
      {listed ? <ConnectionsDialog label={label} peers={peers} order={wanted} onOrder={setOrder} everyone={everyone} onClose={() => setListed(false)} /> : null}
    </>
  );
}

type PersonProps = {
  node: WebNode;
  order: Order;
  index: number;
  dim: boolean;
  onAt: (at: string | null) => void;
};

function WebPerson({ node, order, index, dim, onAt }: PersonProps) {
  const { name, shown, link } = usePerson(node.address);
  // How much of it came in: of the QORT or the payments, as the rest goes.
  const [came, both] = order === 'qort' && weightOf(node, order) ? [node.qort?.in ?? 0, weightOf(node, order)] : [node.received, node.received + node.sent];
  const qort = peerQort(node)?.map((q) => `${q.way === 'received' ? 'Received' : 'Sent'} ${q.amount}.`).join(' ');
  return (
    <a
      {...link}
      className={cx('web-node', `is-${node.side}`, `is-${node.place}`, dim && 'is-dim')}
      style={
        {
          top: node.y,
          '--x': node.x,
          '--size': `${node.size}px`,
          '--in': `${both ? (came / both) * 100 : 0}%`,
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
        <span className="web-count">{order === 'qort' ? peerTotal(node) : peerWords(node)}</span>
      </span>
    </a>
  );
}

/** The QORT that went between them, under the one pointed at. */
function WebTip({ node, failed }: { node: WebNode; failed: boolean }) {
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
      <span className="web-count">{peerWords(node)}</span>
      {node.qort ? <PeerQort peer={node} words /> : <span className="cv-muted">{failed ? 'Couldn’t read the amounts' : 'Adding up the QORT…'}</span>}
    </div>
  );
}
