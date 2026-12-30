import { useEffect, useState, type MouseEvent } from 'react';
import { formatDate, plural } from '../lib/format';
import { canAskHub, errorText, isDecline, openInHub } from '../lib/hub';
import { canNominate, minters, nominateLink, NOMINATE_FROM_LEVEL, type Viewer } from '../lib/minters';
import { getJson } from '../lib/node';
import { readPins, type PinList, type PinnedCv } from '../lib/pins';
import { hrefOf, navigate, whoFor } from '../lib/router';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { Name } from './Name';
import { useToast } from './toastContext';

type Loaded = PinList & { members: ReadonlyMap<string, number> };

/** The CVs people have pinned. Those who may nominate pick from here. */
export function PinnedPage({
  viewer,
  asking,
  onSignIn,
  onMine,
}: {
  viewer: Viewer | null;
  asking: boolean;
  onSignIn: () => void;
  onMine: () => void;
}) {
  const [list, setList] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<boolean | null>(null);
  const nominator = canNominate(viewer);
  // Someone who may nominate starts with the people they can nominate.
  const onlyNew = picked ?? nominator;

  useEffect(() => {
    document.title = 'Pinned CVs · QCV';
    return () => {
      document.title = 'QCV';
    };
  }, []);

  useEffect(() => {
    const ctl = new AbortController();
    Promise.all([readPins(ctl.signal), minters()])
      .then(([pins, members]) => {
        if (!ctl.signal.aborted) setList({ ...pins, members });
      })
      .catch((e: unknown) => {
        if (!ctl.signal.aborted) setError(errorText(e));
      });
    return () => ctl.abort();
  }, [attempt]);

  const again = () => {
    setList(null);
    setError('');
    setAttempt((n) => n + 1);
  };

  const shown = list?.pins.filter((p) => !onlyNew || !list.members.has(p.address)) ?? [];

  return (
    <div className="pinned">
      <h1>Pinned CVs</h1>
      <p className="pinned-lead">
        People who’ve put their CV forward. Minter Admins and minters at level {NOMINATE_FROM_LEVEL} or above can nominate from
        here.
      </p>
      <div className="pinned-bar">
        {list?.pins.length ? (
          <label className="pinned-filter">
            <input type="checkbox" checked={onlyNew} onChange={(e) => setPicked(e.target.checked)} />
            Only people who aren’t minting yet
          </label>
        ) : null}
        {!viewer && canAskHub() ? (
          <button type="button" className="btn btn-outlined" onClick={onSignIn} disabled={asking}>
            <Icon name="person" />
            {asking ? 'Waiting for Hub…' : 'Sign in to nominate'}
          </button>
        ) : null}
        {viewer && !nominator ? <p className="pinned-you">{whyNot(viewer)}</p> : null}
      </div>

      {error ? (
        <div className="notice" role="alert">
          <h2>Couldn’t read the pinned CVs</h2>
          <p>{error}</p>
          <button type="button" className="btn btn-outlined" onClick={again}>
            <Icon name="refresh" />
            Try again
          </button>
        </div>
      ) : !list ? (
        <ul className="pin-list" aria-busy>
          {[0, 1, 2].map((i) => (
            <li key={i} className="pin-card" aria-hidden>
              <span className="skeleton" style={{ width: '45%' }} />
              <span className="skeleton" />
              <span className="skeleton" style={{ width: '80%' }} />
            </li>
          ))}
        </ul>
      ) : (
        <>
          {list.unread ? (
            <p className="pinned-unread">
              {plural(list.unread, 'pinned CV')} couldn’t be read just now.{' '}
              <button type="button" className="btn btn-text" onClick={again}>
                Try again
              </button>
            </p>
          ) : null}
          {shown.length ? (
            <ul className="pin-list">
              {shown.map((p) => (
                <PinCard key={p.address} pin={p} minter={list.members.has(p.address)} nominator={nominator} />
              ))}
            </ul>
          ) : (
            <div className="notice">
              <h2>{list.pins.length ? 'Everyone here is already minting' : 'No pinned CVs yet'}</h2>
              {list.pins.length ? (
                <button type="button" className="btn btn-outlined" onClick={() => setPicked(false)}>
                  Show everyone
                </button>
              ) : canAskHub() ? (
                <>
                  <p>Open your own, write about yourself and pin it.</p>
                  <button type="button" className="btn btn-primary" onClick={onMine} disabled={asking}>
                    <Icon name="person" />
                    Open my CV
                  </button>
                </>
              ) : (
                <p>Open QCV in Qortal Hub to write about yourself and pin yours.</p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function whyNot(viewer: Viewer): string {
  return viewer.minter
    ? `You’re a minter at level ${viewer.level}. You can nominate from level ${NOMINATE_FROM_LEVEL}.`
    : 'Your account isn’t in the MINTER group, so it can’t nominate.';
}

function PinCard({ pin, minter, nominator }: { pin: PinnedCv; minter: boolean; nominator: boolean }) {
  const [level, setLevel] = useState<number | null>(null);
  const toast = useToast();
  useEffect(() => {
    const ctl = new AbortController();
    getJson<{ level?: number }>(`/addresses/${pin.address}`, ctl.signal)
      .then((a) => setLevel(a.level ?? 0))
      .catch(() => undefined);
    return () => ctl.abort();
  }, [pin.address]);

  const route = { page: 'cv', who: whoFor(pin.name, pin.address) } as const;
  const openCv = (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(route);
  };
  const nominate = () =>
    void openInHub(nominateLink(pin.address)).catch((e: unknown) => {
      if (!isDecline(e)) toast(`Couldn’t open Q-Mintership: ${errorText(e)}`, 'error');
    });

  const facts = [
    minter ? 'Minter' : 'Not minting yet',
    level === null ? '' : `Level ${level}`,
    `Pinned ${formatDate(pin.pinnedAt)}`,
  ].filter(Boolean);

  return (
    <li className="pin-card">
      <div className="pin-head">
        <Avatar name={pin.name} size={56} className="pin-avatar" />
        <div className="pin-who">
          <h2 title={pin.address}>
            <Name>{pin.name}</Name>
          </h2>
          <p>{facts.join(' · ')}</p>
        </div>
      </div>
      {pin.about ? <p className="pin-about">{pin.about}</p> : <p className="cv-muted">Nothing written yet.</p>}
      <div className="pin-actions">
        <a className="btn btn-outlined" href={hrefOf(route)} onClick={openCv} aria-label={`Open ${pin.name}’s CV`}>
          Open CV
        </a>
        {nominator && !minter ? (
          <button type="button" className="btn btn-primary" onClick={nominate} aria-label={`Nominate ${pin.name} in Q-Mintership`}>
            <Icon name="open" />
            Nominate
          </button>
        ) : null}
      </div>
    </li>
  );
}
