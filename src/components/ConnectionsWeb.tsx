import { useMemo, useState, type CSSProperties, type MouseEvent } from 'react';
import type { History } from '../lib/cv/history';
import { webOf, type WebNode } from '../lib/cv/web';
import { cx } from '../lib/cx';
import { formatCount, plural, shortAddress } from '../lib/format';
import { usePrimaryName } from '../lib/names';
import { hrefOf, navigate, whoFor } from '../lib/router';
import { Avatar } from './Avatar';
import { Icon, type IconName } from './Icon';
import { Name } from './Name';

const SIDES = [
  ['in', 'received', 'Received from'],
  ['out', 'sent', 'Sent to'],
  ['both', 'both', 'Both ways'],
] as const satisfies readonly (readonly [WebNode['side'], IconName, string])[];

/**
 * Who the account trades payments with: it in the middle, who paid it on the
 * left, who it paid on the right, and those paid both ways below. How many
 * payments, never how much.
 */
export function ConnectionsWeb({ history, name, label }: { history: History; name: string; label: string }) {
  const web = useMemo(() => webOf(history), [history]);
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
  const sides = web.nodes.filter((n) => n.side !== 'both');
  const below = web.nodes.filter((n) => n.side === 'both');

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
          .slice(0, 8)
          .map((n) => (
            <li key={n.address}>
              <WebRow node={n} />
            </li>
          ))}
      </ul>
    </>
  );
}

function usePerson(address: string) {
  const name = usePrimaryName(address) ?? '';
  const route = { page: 'cv', who: whoFor(name, address) } as const;
  return {
    name,
    shown: name || shortAddress(address),
    link: {
      href: hrefOf(route),
      onClick: (e: MouseEvent) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(route);
      },
    },
  };
}

/** "12 payments", or both ways: "8 in, 4 out". */
function words(n: WebNode): string {
  return n.side === 'both' ? `${formatCount(n.received)} in, ${formatCount(n.sent)} out` : plural(n.count, 'payment');
}

function WebPerson({ node, index, dim, onAt }: { node: WebNode; index: number; dim: boolean; onAt: (at: string | null) => void }) {
  const { name, shown, link } = usePerson(node.address);
  const both = node.received + node.sent;
  return (
    <a
      {...link}
      className={cx('web-node', `is-${node.side}`, dim && 'is-dim')}
      style={
        {
          top: node.y,
          '--x': node.x,
          '--size': `${node.size}px`,
          '--in': `${both ? (node.received / both) * 100 : 0}%`,
          '--cv-j': index,
        } as CSSProperties
      }
      aria-label={`${shown}: ${words(node)}. Open their CV`}
      title={`${shown}: ${words(node)}`}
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
        <span className="web-count">{words(node)}</span>
      </span>
    </a>
  );
}

function WebRow({ node }: { node: WebNode }) {
  const { name, shown, link } = usePerson(node.address);
  return (
    <a className="web-row" {...link}>
      <Avatar name={name} size={32} />
      <span className="web-name">
        <Name>{shown}</Name>
      </span>
      <span className="web-count">{words(node)}</span>
    </a>
  );
}
