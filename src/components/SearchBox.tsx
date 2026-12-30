import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { cx } from '../lib/cx';
import { shortAddress } from '../lib/format';
import { suggestNames, usePrimaryName, type NameHit } from '../lib/names';
import { isAddress } from '../lib/node';
import { navigate } from '../lib/router';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { Name } from './Name';

const WAIT_MS = 180;

/** Look up a name or address. Suggests names as they are typed; Enter opens what was typed. */
export function SearchBox({ large = false, autoFocus = false }: { large?: boolean; autoFocus?: boolean }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ query: string; hits: NameHit[] }>({ query: '', hits: [] });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const id = useId();
  const boxRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const query = text.trim();

  useEffect(() => {
    if (query.length < 2 || isAddress(query)) return;
    const ctl = new AbortController();
    const timer = window.setTimeout(() => {
      suggestNames(query, ctl.signal)
        .then((hits) => {
          if (ctl.signal.aborted) return;
          setFound({ query, hits });
          setActive(-1);
        })
        .catch(() => undefined);
    }, WAIT_MS);
    return () => {
      window.clearTimeout(timer);
      ctl.abort();
    };
  }, [query]);

  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, []);

  // The last answer stays up while the next one loads, as long as it still fits what is typed.
  const fits = query.length >= 2 && !isAddress(query) && query.toLowerCase().startsWith(found.query.toLowerCase());
  const hits = fits && found.query ? found.hits : [];
  const listed = open && hits.length > 0;

  const go = (who: string) => {
    if (!who) {
      inputRef.current?.focus();
      return;
    }
    setOpen(false);
    setText('');
    inputRef.current?.blur();
    navigate({ page: 'cv', who });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
      setActive(-1);
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) {
      e.preventDefault();
      setOpen(true);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      // From the field itself (-1) through the list and back to it.
      setActive((at) => ((at + 1 + step + hits.length + 1) % (hits.length + 1)) - 1);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const hit = listed ? hits[active] : undefined;
    go(hit ? hit.owner : query);
  };

  return (
    <form ref={boxRef} className={cx('search', large && 'is-large')} role="search" onSubmit={onSubmit}>
      <div className="search-row">
        <div className="search-field">
          <Icon name="search" />
          <input
            ref={inputRef}
            className="search-input"
            type="text"
            role="combobox"
            aria-label="Name or address"
            aria-expanded={listed}
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={listed && active >= 0 ? `${id}-${active}` : undefined}
            placeholder="Name or address"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            // The start page is this one field.
            autoFocus={autoFocus}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setActive(-1);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
          />
        </div>
        {large ? (
          <button type="submit" className="btn btn-primary">
            Open CV
          </button>
        ) : null}
      </div>
      <ul className="search-list" id={`${id}-list`} role="listbox" aria-label="Names" hidden={!listed}>
        {listed
          ? hits.map((hit, i) => (
              <Suggestion key={hit.owner} hit={hit} id={`${id}-${i}`} active={i === active} onPick={() => go(hit.owner)} />
            ))
          : null}
      </ul>
    </form>
  );
}

/** Shows the account's primary name, and the name that matched when that is another of its names. */
function Suggestion({ hit, id, active, onPick }: { hit: NameHit; id: string; active: boolean; onPick: () => void }) {
  const primary = usePrimaryName(hit.owner);
  const name = primary || hit.name;
  return (
    <li
      id={id}
      className="search-option"
      role="option"
      aria-selected={active}
      // Before the field loses focus.
      onPointerDown={(e) => e.preventDefault()}
      onClick={onPick}
    >
      <Avatar name={name} size={34} />
      <span>
        <strong>
          <Name>{name}</Name>
        </strong>
        <small>{name === hit.name ? shortAddress(hit.owner) : `Also owns ${hit.name}`}</small>
      </span>
    </li>
  );
}
