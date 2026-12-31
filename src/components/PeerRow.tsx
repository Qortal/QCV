import type { Peer } from '../lib/cv/history';
import { peerQort, peerWords, usePerson } from '../lib/cv/person';
import { cx } from '../lib/cx';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { Name } from './Name';

/** Someone the account traded payments with, in a list. Opens their CV. `amounts`: with the QORT, once it is known. */
export function PeerRow({ peer, amounts }: { peer: Peer; amounts?: boolean }) {
  const { name, shown, link } = usePerson(peer.address);
  return (
    <a className={cx('web-row', amounts && 'has-amounts')} {...link}>
      <Avatar name={name} size={32} />
      <span className="web-name">
        <Name>{shown}</Name>
      </span>
      <span className="web-count">{peerWords(peer)}</span>
      {amounts ? <PeerQort peer={peer} /> : null}
    </a>
  );
}

/** The QORT received and sent, each on its line; `words` says which is which beside the arrow. */
export function PeerQort({ peer, words }: { peer: Peer; words?: boolean }) {
  return (
    <span className="peer-qort">
      {peerQort(peer)?.map(({ way, amount }) => (
        <span key={way} className={`is-${way}`}>
          <Icon name={way} size={14} />
          <span className={words ? undefined : 'visually-hidden'}>{way === 'received' ? 'Received' : 'Sent'}</span>{' '}
          <span className="peer-amount">{amount}</span>
        </span>
      ))}
    </span>
  );
}
