import { useEffect, useRef, useState } from 'react';
import type { History } from '../lib/cv/history';
import { ITEMS_MAX, readItems } from '../lib/cv/load';
import { appHome, type AppWork, type Item } from '../lib/cv/work';
import { formatDate, plural } from '../lib/format';
import { errorText } from '../lib/hub';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

type Props = {
  address: string;
  who: string;
  work: AppWork;
  history: History;
  /** Opens a link in Hub; null when there is no Hub to ask. */
  onOpen: ((link: string) => void) | null;
  onClose: () => void;
};

/** Everything one person made with an app that has no page of its own for that. */
export function WorkList({ address, who, work, history, onOpen, onClose }: Props) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const home = appHome(work.app);
  // More than the list shows: the heading keeps the whole number.
  const many = work.count > ITEMS_MAX;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const ctl = new AbortController();
    readItems(address, work.app, history, ctl.signal)
      .then((found) => {
        if (!ctl.signal.aborted) setItems(found);
      })
      .catch((e: unknown) => {
        if (!ctl.signal.aborted) setError(errorText(e));
      });
    return () => ctl.abort();
  }, [address, work.app, history, attempt]);

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby="items-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) dialogRef.current.close();
      }}
    >
      <div className="items">
        <div className="items-head">
          <Avatar name={work.logo ?? ''} size={44} className="items-logo" />
          <div>
            <h2 id="items-title">{plural(many ? work.count : items?.length || work.count, work.one, work.many)}</h2>
            <p>
              By {who} on {work.on}
              {many ? ', the newest first' : ''}
            </p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={() => dialogRef.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        {error ? (
          <div className="items-note" role="alert">
            <p>Couldn’t read them just now: {error}</p>
            <button
              type="button"
              className="btn btn-outlined"
              onClick={() => {
                setError('');
                setAttempt((n) => n + 1);
              }}
            >
              <Icon name="refresh" />
              Try again
            </button>
          </div>
        ) : !items ? (
          <div className="items-note" role="status" aria-label="Reading them">
            <span className="skeleton" />
            <span className="skeleton" style={{ width: '80%' }} />
            <span className="skeleton" style={{ width: '60%' }} />
          </div>
        ) : items.length ? (
          <ul className="items-list">
            {items.map((item) => {
              const body = (
                <>
                  <strong>{item.title}</strong>
                  {item.at ? <span>{formatDate(item.at)}</span> : null}
                </>
              );
              return (
                <li key={item.key}>
                  {item.link && onOpen ? (
                    <button type="button" onClick={() => onOpen(item.link!)}>
                      {body}
                      <Icon name="open" size={16} />
                    </button>
                  ) : (
                    <div>{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="items-note">None of them are on QDN any more.</p>
        )}
        {home && onOpen ? (
          <div className="dialog-actions">
            <button type="button" className="btn btn-outlined" onClick={() => onOpen(home)}>
              <Icon name="open" />
              Open {work.on}
            </button>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
