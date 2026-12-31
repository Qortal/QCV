import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { inOrder, peerCount, sideOf, type Order, type Peers, type Side } from '../lib/cv/history';
import type { Everyone } from '../lib/cv/useEveryone';
import { formatCount, plural } from '../lib/format';
import { useNames } from '../lib/names';
import { OrderToggle } from './OrderToggle';
import { PeerRow } from './PeerRow';

type Props = {
  label: string;
  /** Those known so far. */
  peers: Peers;
  everyone: Everyone;
  order: Order;
  onOrder: (order: Order) => void;
  onClose: () => void;
};

const TABS: readonly [Side | null, string][] = [
  [null, 'All'],
  ['in', 'Received from'],
  ['out', 'Sent to'],
  ['both', 'Both ways'],
];
/** Rows at first, and more each time: every row looks up a name and a picture. */
const STEP = 40;

/** Everyone an account traded payments with and the QORT in them, the most payments or the most QORT first. */
export function ConnectionsDialog({ label, peers, everyone, order, onOrder, onClose }: Props) {
  const { all, failed, retry } = everyone;
  const [side, setSide] = useState<Side | null>(null);
  const [query, setQuery] = useState('');
  const [most, setMost] = useState(STEP);
  const dialogRef = useRef<HTMLDialogElement>(null);
  /** The press began on the page behind: selecting text and letting go out there isn't a click on it. */
  const beganBehind = useRef(false);
  const words = query.trim().toLowerCase();
  // Only a search needs everyone's name.
  const { names, left } = useNames(words ? peers.peers.map((p) => p.address) : null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const listed = inOrder(peers.peers, all ? order : 'payments').filter((p) => !side || sideOf(p) === side);
  const found = words
    ? listed.filter((p) => (words.length > 3 && p.address.toLowerCase().startsWith(words)) || (names.get(p.address) ?? '').toLowerCase().includes(words))
    : listed;
  const from = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setMost(STEP);
  };
  const pick = from(setSide);
  const search = from(setQuery);
  const arrange = from(onOrder);

  const isBehind = (e: MouseEvent<HTMLDialogElement>) => {
    const { left, right, top, bottom } = e.currentTarget.getBoundingClientRect();
    return e.target === e.currentTarget && (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom);
  };

  return (
    <dialog
      ref={dialogRef}
      className="dialog is-wide is-picker is-people"
      aria-labelledby="people-title"
      onClose={onClose}
      onPointerDown={(e) => {
        beganBehind.current = isBehind(e);
      }}
      // Esc and Close do the same for the keyboard.
      onClick={(e) => {
        if (beganBehind.current && isBehind(e)) dialogRef.current?.close();
      }}
    >
      <div className="pick-body">
        <h2 id="people-title">Connections</h2>
        <p className="dialog-lead">
          Everyone who sent {label} a payment or got one since the start, and the QORT that went each way.
        </p>
        <div className="segmented" role="group" aria-label="Which connections">
          {TABS.map(([which, title]) => {
            const n = which ? peers.peerTotals[which] : peerCount(peers);
            return n || !which ? (
              <button key={title} type="button" aria-pressed={side === which} onClick={() => pick(which)}>
                {title} <span>{formatCount(n)}</span>
              </button>
            ) : null;
          })}
        </div>
        <div className="pick-bar">
          <input
            type="search"
            className="field-input"
            aria-label="Search by name or address"
            placeholder="Name or address"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <OrderToggle order={order} onOrder={arrange} />
        </div>
        <p className="pick-state" role="status">
          {failed
            ? 'Couldn’t read the rest from the node.'
            : !all
              ? 'Reading every payment…'
              : words && left
                ? `Looking up names… ${formatCount(left)} to go.`
                : words
                  ? `${plural(found.length, 'person', 'people')} found.`
                  : ''}
          {failed ? (
            <button type="button" className="btn btn-text" onClick={retry}>
              Try again
            </button>
          ) : null}
        </p>
        <div className="pick-list">
          <ul>
            {found.slice(0, most).map((p) => (
              <li key={p.address}>
                <PeerRow peer={p} amounts />
              </li>
            ))}
          </ul>
          {found.length > most ? (
            <button type="button" className="btn btn-text pick-more" onClick={() => setMost(most + STEP * 2)}>
              Show {formatCount(Math.min(found.length - most, STEP * 2))} more
            </button>
          ) : null}
        </div>
        <div className="dialog-actions">
          <button type="button" className="btn btn-text" onClick={() => dialogRef.current?.close()}>
            Close
          </button>
        </div>
      </div>
    </dialog>
  );
}
