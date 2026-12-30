import { useEffect, useRef, useState } from 'react';
import { peerCount, sideOf, type Peers, type Side } from '../lib/cv/history';
import { readPeers } from '../lib/cv/load';
import { formatCount, plural } from '../lib/format';
import { useNames } from '../lib/names';
import { PeerRow } from './PeerRow';

type Props = {
  address: string;
  label: string;
  peers: Peers;
  /** Everyone, once read. */
  onWhole: (peers: Peers) => void;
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

/** Everyone an account traded payments with, the most often first. */
export function ConnectionsDialog({ address, label, peers, onWhole, onClose }: Props) {
  const whole = peers.peers.length >= peerCount(peers);
  const [side, setSide] = useState<Side | null>(null);
  const [query, setQuery] = useState('');
  const [most, setMost] = useState(STEP);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const words = query.trim().toLowerCase();
  // Only a search needs everyone's name.
  const { names, left } = useNames(words ? peers.peers.map((p) => p.address) : null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    if (whole) return;
    const stop = new AbortController();
    readPeers(address, stop.signal).then(onWhole, () => {
      if (!stop.signal.aborted) setFailed(true);
    });
    return () => stop.abort();
  }, [address, whole, attempt, onWhole]);

  const listed = peers.peers.filter((p) => !side || sideOf(p) === side);
  const found = words
    ? listed.filter((p) => (words.length > 3 && p.address.toLowerCase().startsWith(words)) || (names.get(p.address) ?? '').toLowerCase().includes(words))
    : listed;
  const from = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setMost(STEP);
  };
  const pick = from(setSide);
  const search = from(setQuery);

  return (
    <dialog ref={dialogRef} className="dialog is-wide is-picker is-people" aria-labelledby="people-title" onClose={onClose}>
      <div className="pick-body">
        <h2 id="people-title">Connections</h2>
        <p className="dialog-lead">
          Everyone who sent {label} a payment or got one, since the start. Those with the most payments come first, whatever the amount.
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
        <input
          type="search"
          className="field-input"
          aria-label="Search by name or address"
          placeholder="Name or address"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <p className="pick-state" role="status">
          {failed
            ? 'Couldn’t read the rest from the node.'
            : !whole
              ? 'Reading every payment…'
              : words && left
                ? `Looking up names… ${formatCount(left)} to go.`
                : words
                  ? `${plural(found.length, 'person', 'people')} found.`
                  : ''}
          {failed ? (
            <button
              type="button"
              className="btn btn-text"
              onClick={() => {
                setFailed(false);
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </button>
          ) : null}
        </p>
        <div className="pick-list">
          <ul>
            {found.slice(0, most).map((p) => (
              <li key={p.address}>
                <PeerRow peer={p} />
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
