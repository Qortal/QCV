import type { ReactNode, Ref } from 'react';
import type { Cv, PartState } from '../lib/cv/load';
import type { Minted } from '../lib/cv/useMinted';
import { cx } from '../lib/cx';
import { agoWords, formatAmount, formatCount, formatDate, formatMoment } from '../lib/format';
import { avatarOf, plainTile } from '../lib/images';
import { Avatar, QdnImage } from './Avatar';
import { Icon, type IconName } from './Icon';
import { LevelRing } from './LevelRing';
import { Name } from './Name';

type Props = {
  cv: Cv;
  label: string;
  loading: boolean;
  photoRef: Ref<HTMLButtonElement>;
  onPhoto: () => void;
  onCopyAddress: () => void;
  /** Opens the account in the Explorer; null when there is no Hub to ask. */
  onExplorer: (() => void) | null;
  children: ReactNode;
};

/** The top of a CV: a cover made from the avatar, the avatar in its level ring, the name and the buttons. */
export function CvHead({ cv, label, loading, photoRef, onPhoto, onCopyAddress, onExplorer, children }: Props) {
  const { name, address, standing, firstSeen } = cv;
  const role = standing?.minterAdmin ? 'admin' : standing?.minter ? 'minter' : 'account';
  const photo = (
    <>
      <Avatar name={name} size={168} className="cv-photo-img" />
      {standing ? (
        <>
          <LevelRing level={standing.level} />
          <span className="cv-level">Level {standing.level}</span>
        </>
      ) : null}
    </>
  );
  const photoClass = cx('cv-photo', loading ? 'is-loading' : 'is-ready');
  return (
    <header className="cv-head">
      <div className="cv-cover" aria-hidden>
        <QdnImage image={avatarOf(name)} stand={plainTile(name)} size={320} className="cv-cover-img" />
      </div>
      <div className="cv-id">
        {name ? (
          <button ref={photoRef} type="button" className={photoClass} onClick={onPhoto} aria-label={`Show ${name}'s avatar full screen`}>
            {photo}
          </button>
        ) : (
          <span className={photoClass}>{photo}</span>
        )}
        <div className="cv-head-text">
          <h1 className="cv-name">
            <Name>{label}</Name>
          </h1>
          <ul className="cv-chips">
            {standing ? (
              <li className={`cv-chip is-${role}`}>
                <Icon name={role === 'admin' ? 'shield' : role === 'minter' ? 'bolt' : 'person'} size={16} />
                <span>{role === 'admin' ? 'Minter Admin' : role === 'minter' ? 'Minter' : 'Qortal account'}</span>
              </li>
            ) : null}
            {firstSeen ? (
              <li className="cv-chip">
                <Icon name="calendar" size={16} />
                <span>On Qortal since {formatMoment(firstSeen)}</span>
              </li>
            ) : loading ? (
              <li className="skeleton cv-chip-wait" />
            ) : null}
          </ul>
          <div className="cv-contact">
            <span className="mono cv-address" title={address}>
              {address}
            </span>
            <button type="button" className="icon-btn" aria-label="Copy the address" title="Copy the address" onClick={onCopyAddress}>
              <Icon name="copy" size={16} />
            </button>
            {onExplorer ? (
              <button type="button" className="cv-explorer" onClick={onExplorer} title="See this account in Q-Mintership’s Explorer">
                <Avatar name="Q-Mintership" size={20} className="cv-explorer-logo" />
                Explorer
                <Icon name="open" size={14} />
              </button>
            ) : null}
          </div>
        </div>
      </div>
      {children}
    </header>
  );
}

/** The figures of a CV, each with its sign. `minted`: null for a reader who doesn't see its QORT. A PDF never has that: anyone may be sent one. */
export function CvStats({ cv, minted, onRead }: { cv: Cv; minted: Minted | null; /** Reads what a saved copy lacks; null while that is on its way. */ onRead: (() => void) | null }) {
  const { parts, standing, history, work, groups, capped, holdings } = cv;
  const more = capped ? '+' : '';
  const least = capped ? 'At least this many: only the newest are read' : undefined;
  return (
    <dl className={cx('cv-stats', !minted && 'is-short')}>
      <Stat icon="bolt" k="Blocks minted" state={parts.account} v={standing ? formatCount(standing.blocksMinted) : ''} />
      {minted ? (
        <>
          <Stat
            icon="coins"
            k="QORT minted"
            state={minted.state === 'done' || minted.state === 'failed' ? minted.state : 'reading'}
            v={minted.qort === null ? '–' : formatAmount(minted.qort)}
            title={capped ? 'It has more transactions than QCV reads' : undefined}
            act={
              minted.state === 'waiting' && onRead
                ? ['Work it out', onRead]
                : minted.state === 'failed'
                  ? ['Try again', minted.retry]
                  : null
            }
            screen
          />
          <Stat icon="wallet" k="QORT held" state={parts.holdings} v={holdings ? formatAmount(holdings.qort) : ''} screen />
        </>
      ) : null}
      <Stat icon="chain" k="Transactions" state={parts.history} v={history ? `${formatCount(history.made)}${more}` : ''} title={least} />
      <Stat icon="calendar" k="Active days" state={parts.history} v={history ? `${formatCount(history.activeDays)}${more}` : ''} title={least} />
      <Stat icon="work" k="Published on QDN" state={parts.work} v={work ? formatCount(work.total) : ''} />
      <Stat icon="groups" k="Groups" state={parts.groups} v={groups ? formatCount(groups.length) : ''} />
      <Stat
        icon="history"
        k="Last active"
        state={parts.history}
        v={history?.lastActive ? formatDate(history.lastActive) : '–'}
        title={history?.lastActive ? agoWords(history.lastActive) : undefined}
      />
    </dl>
  );
}

type StatProps = {
  icon: IconName;
  k: string;
  v: string;
  state: PartState;
  title?: string;
  /** A button in place of the figure. */
  act?: [words: string, run: () => void] | null;
  /** Left out of the PDF. */
  screen?: boolean;
};

function Stat({ icon, k, v, state, title, act, screen }: StatProps) {
  return (
    <div className={cx('cv-stat', screen && 'cv-screen')}>
      <span className="cv-stat-icon">
        <Icon name={icon} />
      </span>
      <dt>{k}</dt>
      <dd title={title}>
        {act ? (
          <button type="button" className="cv-stat-act" onClick={act[1]} aria-label={`${act[0]}: ${k}`}>
            {act[0]}
          </button>
        ) : state === 'done' ? v : state === 'failed' ? <span className="cv-muted">Not read</span> : <span className="skeleton cv-stat-wait" />}
      </dd>
    </div>
  );
}
