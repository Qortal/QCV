import type { Peer } from '../lib/cv/history';
import { peerWords, usePerson } from '../lib/cv/person';
import { Avatar } from './Avatar';
import { Name } from './Name';

/** Someone the account traded payments with, in a list. Opens their CV. */
export function PeerRow({ peer }: { peer: Peer }) {
  const { name, shown, link } = usePerson(peer.address);
  return (
    <a className="web-row" {...link}>
      <Avatar name={name} size={32} />
      <span className="web-name">
        <Name>{shown}</Name>
      </span>
      <span className="web-count">{peerWords(peer)}</span>
    </a>
  );
}
