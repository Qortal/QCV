import { linkFacts, type CvLink } from '../lib/links';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

/** A link someone put on their CV: a Qortal one opens in Hub, a web one (or any, without Hub) is copied. */
export function LinkCard({
  link,
  onOpen,
  onCopy,
}: {
  link: CvLink;
  onOpen: ((link: string) => void) | null;
  onCopy: (text: string, done: string) => void;
}) {
  const { kind, place, name } = linkFacts(link.url);
  const opens = kind === 'qortal' && onOpen;
  const title = link.title || name || place;
  return (
    <button
      type="button"
      className={`link-card is-${kind}`}
      onClick={() => (opens ? onOpen(link.url) : onCopy(link.url, kind === 'web' ? 'Link copied. Paste it in your browser.' : 'Link copied.'))}
      title={opens ? `Open ${place} in a new tab` : `Copy ${link.url}`}
    >
      {name ? (
        <Avatar name={name} size={36} className="link-logo" />
      ) : (
        <span className="link-logo is-icon">
          <Icon name={kind === 'web' ? 'web' : 'link'} />
        </span>
      )}
      <span className="link-text">
        <strong>{title}</strong>
        <span>{place}</span>
      </span>
      <Icon name={opens ? 'open' : 'copy'} size={16} />
    </button>
  );
}
