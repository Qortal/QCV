import { useEffect, useState, type MouseEvent } from 'react';
import { cx } from '../lib/cx';
import { formatCount, formatDate, formatMonth, plural } from '../lib/format';
import { canAskHub, errorText, isDecline, openInHub } from '../lib/hub';
import { avatarOf, plainTile } from '../lib/images';
import { canNominate, minters, nominateLink, NOMINATE_FROM_LEVEL, type Viewer } from '../lib/minters';
import { getJson } from '../lib/node';
import { readPins, type PinList, type PinnedCv } from '../lib/pins';
import { hrefOf, navigate, whoFor } from '../lib/router';
import { Avatar, QdnImage } from './Avatar';
import { Icon } from './Icon';
import { LevelRing } from './LevelRing';
import { Name } from './Name';
import { useToast } from './toastContext';

type Loaded = PinList & { members: ReadonlyMap<string, number> };

/** Everyone, the members of the MINTER group, or those who aren't in it. */
export type PinFilter = 'all' | 'members' | 'others';

const FILTERS = [
  ['all', 'Everyone'],
  ['members', 'In MINTER'],
  ['others', 'Not in MINTER'],
] as const satisfies readonly (readonly [PinFilter, string])[];

/** The CVs people have pinned. Those who may nominate pick from here. */
export function PinnedPage({
  viewer,
  asking,
  filter,
  onFilter,
  onSignIn,
  onMine,
}: {
  viewer: Viewer | null;
  asking: boolean;
  filter: PinFilter;
  onFilter: (filter: PinFilter) => void;
  onSignIn: () => void;
  onMine: () => void;
}) {
  const [list, setList] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const nominator = canNominate(viewer);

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

  const fits = (p: PinnedCv, which: PinFilter) => which === 'all' || (which === 'members') === list!.members.has(p.address);
  const shown = list?.pins.filter((p) => fits(p, filter)) ?? [];

  return (
    <div className="pinned">
      <h1>Pinned CVs</h1>
      <p className="pinned-lead">
        People who’ve put their CV forward. Minter Admins and minters at level {NOMINATE_FROM_LEVEL} or above can nominate from
        here.
      </p>
      <div className="pinned-bar">
        {list?.pins.length ? (
          <div className="segmented" role="group" aria-label="Whose CVs to show">
            {FILTERS.map(([which, words]) => (
              <button key={which} type="button" aria-pressed={filter === which} onClick={() => onFilter(which)}>
                {words} <span>{formatCount(list.pins.filter((p) => fits(p, which)).length)}</span>
              </button>
            ))}
          </div>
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
              <h2>
                {!list.pins.length
                  ? 'No pinned CVs yet'
                  : filter === 'members'
                    ? 'No one in the MINTER group has pinned theirs yet'
                    : 'Everyone here is in the MINTER group'}
              </h2>
              {list.pins.length ? (
                <button type="button" className="btn btn-outlined" onClick={() => onFilter('all')}>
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

  const { saved } = pin;
  // The apps and sites of their own, by their logos: a glance at what they do.
  const logos = saved
    ? [...new Set([...saved.work.sites.map((x) => x.name), ...saved.work.apps.map((x) => x.logo ?? '')])].filter(Boolean)
    : [];
  const facts = saved
    ? [
        saved.firstSeen ? `Since ${formatMonth(saved.firstSeen)}` : '',
        plural(saved.history.made, 'transaction'),
        saved.work.total ? plural(saved.work.total, 'work') : '',
      ].filter(Boolean)
    : [];

  return (
    <li className="pin-card">
      <div className="pin-cover" aria-hidden>
        <QdnImage image={avatarOf(pin.name)} stand={plainTile(pin.name)} size={160} className="cv-cover-img" />
      </div>
      <div className="pin-head">
        <span className="pin-photo">
          <Avatar name={pin.name} size={72} className="pin-avatar" />
          {level === null ? null : <LevelRing level={level} width={4} />}
        </span>
        <div className="pin-who">
          <h2 title={pin.address}>
            <a href={hrefOf(route)} onClick={openCv}>
              <Name>{pin.name}</Name>
            </a>
          </h2>
          <ul className="cv-chips">
            <li className={cx('cv-chip', minter ? 'is-minter' : 'is-account')}>
              <Icon name={minter ? 'bolt' : 'person'} size={14} />
              <span>{minter ? 'In MINTER' : 'Not in MINTER'}</span>
            </li>
            {level === null ? null : (
              <li className="cv-chip">
                <span>Level {level}</span>
              </li>
            )}
          </ul>
        </div>
      </div>
      {pin.about ? <p className="pin-about">{pin.about.replace(/\s*\n\s*/g, ' ')}</p> : <p className="cv-muted">Nothing written yet.</p>}
      {logos.length ? (
        <div className="pin-logos" aria-hidden>
          {logos.slice(0, 7).map((logo) => (
            <Avatar key={logo} name={logo} size={28} />
          ))}
          {logos.length > 7 ? <span>+{logos.length - 7}</span> : null}
        </div>
      ) : null}
      <p className="pin-facts">
        {facts.length ? <span>{facts.join(' · ')}</span> : null}
        <span>Pinned {formatDate(pin.pinnedAt)}</span>
      </p>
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
