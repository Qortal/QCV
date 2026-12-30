import { useEffect, useRef, useState } from 'react';
import { peerCount, sideOf, type Peer, type Peers, type Side } from '../lib/cv/history';
import type { Everyone } from '../lib/cv/useEveryone';
import { formatCount, plural } from '../lib/format';
import { useNames } from '../lib/names';
import { PeerRow } from './PeerRow';

type Props = {
  label: string;
  /** Shown until everyone is read. */
  saved: Peers;
  everyone: Everyone;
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

const qortOf = (p: Peer) => (p.qort ? p.qort.in + p.qort.out : 0);

/** Everyone an account traded payments with and the QORT in them, the most payments or the most QORT first. */
export function ConnectionsDialog({ label, saved, everyone, onClose }: Props) {
  const { all, failed, want } = everyone;
  const peers = all ?? saved;
  const [side, setSide] = useState<Side | null>(null);
  const [query, setQuery] = useState('');
  const [most, setMost] = useState(STEP);
  const [byQort, setByQort] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const words = query.trim().toLowerCase();
  // Only a search needs everyone's name.
  const { names, left } = useNames(words ? peers.peers.map((p) => p.address) : null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const sided = peers.peers.filter((p) => !side || sideOf(p) === side);
  const listed = byQort && all ? sided.sort((a, b) => qortOf(b) - qortOf(a) || b.count - a.count) : sided;
  const found = words
    ? listed.filter((p) => (words.length > 3 && p.address.toLowerCase().startsWith(words)) || (names.get(p.address) ?? '').toLowerCase().includes(words))
    : listed;
  const from = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setMost(STEP);
  };
  const pick = from(setSide);
  const search = from(setQuery);
  const order = from(setByQort);

  return (
    <dialog ref={dialogRef} className="dialog is-wide is-picker is-people" aria-labelledby="people-title" onClose={onClose}>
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
          <div className="segmented" role="group" aria-label="Who comes first">
            <button type="button" aria-pressed={!byQort} onClick={() => order(false)}>
              Most payments
            </button>
            <button type="button" aria-pressed={byQort} disabled={!all} onClick={() => order(true)}>
              Most QORT
            </button>
          </div>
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
            <button type="button" className="btn btn-text" onClick={want}>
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
