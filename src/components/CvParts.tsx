import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Family } from '../lib/cv/families';
import type { Asset } from '../lib/cv/holdings';
import type { Cv } from '../lib/cv/load';
import type { OwnedName } from '../lib/cv/owned';
import type { Step, StepMark } from '../lib/cv/experience';
import type { Group, Skill } from '../lib/cv/profile';
import type { AppWork, Site } from '../lib/cv/work';
import { cx } from '../lib/cx';
import { formatAmount, formatCount, formatDate, formatMoment, formatMonth, plural } from '../lib/format';
import { letterTile } from '../lib/images';
import { Avatar, GroupAvatar, QdnImage } from './Avatar';
import { Icon, type IconName } from './Icon';
import { Name } from './Name';

/** Each line its own paragraph (the PDF keeps a paragraph's line breaks as they are here). */
export function AboutText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="cv-about">
      {lines.map((line, i) =>
        line.trim() ? (
          <p key={i} className={cx(i > 0 && !lines[i - 1]!.trim() && 'is-after-gap')}>
            {line}
          </p>
        ) : null,
      )}
    </div>
  );
}

/** A list's first items, and the rest on request. */
export function Shown<T>({
  items,
  max,
  className,
  children,
}: {
  items: readonly T[];
  max: number;
  className: string;
  children: (item: T) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const rest = items.length - max;
  return (
    <>
      <ul className={className}>{(all ? items : items.slice(0, max)).map(children)}</ul>
      {rest > 0 ? (
        <button type="button" className="btn btn-text cv-show" onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show ${rest} more`}
        </button>
      ) : null}
    </>
  );
}

export function StepSign({ mark }: { mark: StepMark }) {
  if ('icon' in mark) {
    return (
      <span className={cx('cv-tl-mark is-icon', `is-${mark.icon}`)}>
        <Icon name={mark.icon} size={19} />
      </span>
    );
  }
  if ('coin' in mark) return <QdnImage image={mark.coin} stand={letterTile(mark.name)} size={34} className="cv-tl-mark" />;
  return 'avatar' in mark ? (
    <Avatar name={mark.avatar} size={34} className="cv-tl-mark" />
  ) : (
    <GroupAvatar group={mark.group} size={34} className="cv-tl-mark" />
  );
}

/** "Q-App" stays on one line: a word joiner after each hyphen inside a word. */
const unbroken = (text: string) => text.replace(/-(?=\S)/g, '-\u2060');

function Steps({ steps, from = 0 }: { steps: readonly Step[]; from?: number }) {
  return (
    <ol className="cv-timeline">
      {steps.map((s, i) => (
        <li key={s.key} className="cv-tl-item" style={{ '--cv-j': Math.min(from + i, 15) } as CSSProperties}>
          <StepSign mark={s.mark} />
          <span className="cv-tl-what">
            <strong>{unbroken(s.title)}</strong>
            <span>
              <time dateTime={new Date(s.at).toISOString()} title={formatDate(s.at)}>
                {s.exact ? formatMoment(s.at, true) : formatMonth(s.at)}
              </time>
              {s.detail ? ` · ${s.detail}` : ''}
            </span>
            {s.note ? <span className="cv-tl-note">{`“${s.note}”`}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

const yearOf = (at: number) => new Date(at).getFullYear();

/** "2026", or "2024 – 2026". */
function yearsOf(steps: readonly Step[]): string {
  const [newest, oldest] = [steps[0], steps[steps.length - 1]].map((s) => (s ? yearOf(s.at) : 0));
  return newest === oldest ? `${newest}` : `${oldest} – ${newest}`;
}

/** Fewer steps than this are one list. */
const TWO_ENDS = 4;

/** The two ends of the timeline, beside each other where there is room: the recent half and the beginning. */
function Ends({ steps }: { steps: readonly Step[] }) {
  if (steps.length < TWO_ENDS) return <Steps steps={steps} />;
  const half = Math.ceil(steps.length / 2);
  return (
    <div className="cv-ends" style={{ '--cv-rows': half } as CSSProperties}>
      {[steps.slice(0, half), steps.slice(half)].map((end, i) => (
        <div key={i} className="cv-end">
          <h3 className="cv-end-title">
            {i ? 'The beginning' : 'Recent'} <span>{yearsOf(end)}</span>
          </h3>
          <Steps steps={end} from={i * half} />
        </div>
      ))}
    </div>
  );
}

/**
 * The experience, newest first. `all`: the same with everything else in it.
 * On request its two ends join: one line with the years on it, and the steps
 * on either side in turn.
 */
export function Timeline({ steps, all }: { steps: readonly Step[]; all: readonly Step[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const rest = all.length - steps.length;
  const toggle = () => {
    setOpen(!open);
    // It was long: back to where it starts, not somewhere further down the CV.
    if (open) ref.current?.closest('section')?.scrollIntoView();
  };
  return (
    <div className="cv-times" ref={ref}>
      {open && rest > 0 ? (
        <div className="cv-joined">
          {[...new Set(all.map((s) => yearOf(s.at)))].map((year) => (
            <Fragment key={year}>
              <h3 className="cv-tl-year">{year}</h3>
              <Steps steps={all.filter((s) => yearOf(s.at) === year)} />
            </Fragment>
          ))}
        </div>
      ) : (
        <Ends steps={steps} />
      )}
      {rest > 0 ? (
        <button type="button" className="btn btn-text cv-show" aria-expanded={open} onClick={toggle}>
          {open ? 'Show fewer' : `Show ${rest} more`}
        </button>
      ) : null}
    </div>
  );
}

/** A Q-App, a website, or everything made with one app. Opens it when there is something to open. */
export function WorkTile({ work, onOpen }: { work: Site | AppWork; onOpen: (() => void) | null }) {
  const site = 'kind' in work;
  // Newest first, so the date is the newest too; when it began is said on hover.
  const dates = work.since ? `First published ${formatDate(work.since)}, last ${formatDate(work.latest)}` : undefined;
  const title = site ? work.name : plural(work.count, work.one, work.many);
  const where = site ? (work.kind === 'Q-App' ? 'Q-App' : 'Website') : work.on;
  const body = (
    <>
      <Avatar name={(site ? work.name : work.logo) ?? ''} size={44} className="cv-work-logo" />
      <span className="cv-work-text">
        <strong>{title}</strong>
        <span title={dates}>
          {where}
          {work.latest ? ` · ${formatDate(work.latest)}` : ''}
        </span>
      </span>
    </>
  );
  return (
    <li>
      {onOpen ? (
        <button
          type="button"
          className="cv-work-item"
          onClick={onOpen}
          title={site ? `Open ${work.name}` : `See these ${work.many} on ${work.on}`}
        >
          {body}
          <Icon name="open" size={16} />
        </button>
      ) : (
        <div className="cv-work-item">{body}</div>
      )}
    </li>
  );
}

/** "71.4% of all"; '' when the chain doesn't say how many there are. */
function shareWords(share: number | null): string {
  if (share === null) return '';
  return `${share < 0.1 ? 'Under 0.1' : share.toLocaleString('en-GB', { maximumFractionDigits: 1 })}% of all`;
}

/** A Q-Asset the account holds: its picture in a ring that shows how much of it this is. */
export function AssetTile({ asset, onOpen }: { asset: Asset; onOpen: (() => void) | null }) {
  const body = (
    <>
      <span className="cv-coin" style={{ '--cv-share': `${asset.share ?? 0}%` } as CSSProperties}>
        <QdnImage image={asset.image} stand={letterTile(asset.name)} size={44} />
      </span>
      <span className="cv-work-text">
        <strong className="cv-amount">
          {formatAmount(asset.amount)} <bdi>{asset.name}</bdi>
        </strong>
        <span>
          {asset.owner ? <em>Owner</em> : null}
          {asset.owner && asset.share !== null ? ' · ' : ''}
          {shareWords(asset.share)}
        </span>
      </span>
    </>
  );
  return (
    <li>
      {onOpen ? (
        <button type="button" className="cv-work-item" onClick={onOpen} title={`See ${asset.name} in Q-Mintership’s Explorer`}>
          {body}
          <Icon name="open" size={16} />
        </button>
      ) : (
        <div className="cv-work-item">{body}</div>
      )}
    </li>
  );
}

const GOT_WORDS = { registered: 'Registered', renamed: 'Renamed', bought: 'Bought' } as const;

export function NameRow({ owned, primary }: { owned: OwnedName; primary: boolean }) {
  return (
    <li className="cv-group">
      <Avatar name={owned.name} size={36} className="cv-group-logo is-round" />
      <span className="cv-group-text">
        <span className="cv-group-top">
          <strong>
            <Name>{owned.name}</Name>
          </strong>
          {owned.works ? (
            <span className="cv-name-works" title={`${plural(owned.works, 'publish', 'publishes')} on QDN under this name`}>
              {formatCount(owned.works)}
            </span>
          ) : null}
        </span>
        {primary || (owned.at && owned.how) ? (
          <span title={owned.at && owned.how ? `${GOT_WORDS[owned.how]} ${formatMoment(owned.at, true)}` : undefined}>
            {primary ? <em>Primary</em> : owned.how ? GOT_WORDS[owned.how] : null}
            {owned.at ? `${primary ? ' · ' : ' '}${formatDate(owned.at)}` : null}
          </span>
        ) : null}
      </span>
    </li>
  );
}

const FAMILY_ICON: Readonly<Record<Family, IconName>> = {
  publishing: 'upload',
  payments: 'payments',
  trading: 'swap',
  groups: 'groups',
  names: 'badge',
  minting: 'bolt',
  messages: 'chat',
  polls: 'vote',
  other: 'other',
};

export function Skills({ skills }: { skills: readonly Skill[] }) {
  return (
    <ul className="cv-skills">
      {skills.map((s, i) => (
        <li
          key={s.family}
          style={{ '--cv-w': `${Math.max(2, (s.share / skills[0]!.share) * 100)}%`, '--cv-j': i } as CSSProperties}
          className="cv-skill"
        >
          <span className="cv-skill-icon">
            <Icon name={FAMILY_ICON[s.family]} size={18} />
          </span>
          <span className="cv-skill-head">
            <span>{s.label}</span>
            <span className="cv-skill-n" title={plural(s.count, 'transaction')}>
              {s.share < 0.005 ? '<1' : Math.round(s.share * 100)}%
            </span>
          </span>
          <span className="cv-skill-bar" aria-hidden>
            <span />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function GroupRow({ group }: { group: Group }) {
  const role = group.owner ? 'Owner' : group.admin ? 'Admin' : '';
  return (
    <li className="cv-group">
      <GroupAvatar group={group} size={36} className="cv-group-logo" />
      <span className="cv-group-text">
        <strong>{group.name}</strong>
        <span>
          {role ? <em>{role}</em> : null}
          {role ? ' · ' : ''}
          {plural(group.members, 'member')}
        </span>
      </span>
    </li>
  );
}

/** The line a pen draws while the account is read; it never goes back, and fades when done. */
export function InkLine({ cv, busy }: { cv: Pick<Cv, 'parts' | 'readTx' | 'readQdn'>; busy: boolean }) {
  const [gone, setGone] = useState(!busy);
  useEffect(() => {
    if (busy) {
      setGone(false);
      return;
    }
    const timer = window.setTimeout(() => setGone(true), 1_100);
    return () => window.clearTimeout(timer);
  }, [busy]);
  if (gone && !busy) return null;
  const { parts, readTx, readQdn } = cv;
  const tx = parts.history === 'reading' ? Math.min(30, Math.log10(readTx + 1) * 8) : 42;
  const qdn = parts.work === 'reading' ? Math.min(30, Math.log10(readQdn + 1) * 8) : 42;
  const percent = busy ? 6 + tx + qdn : 100;
  const caption = !busy
    ? 'Done.'
    : parts.history === 'reading'
      ? readTx
        ? `Reading transactions… ${formatCount(readTx)} so far`
        : 'Reading transactions…'
      : parts.work === 'reading'
        ? readQdn
          ? `Reading what they publish on QDN… ${formatCount(readQdn)} found`
          : 'Reading what they publish on QDN…'
          : 'Reading this account…';
  return (
    <div className={cx('cv-ink', !busy && 'is-done')} aria-hidden>
      <div className="cv-ink-track">
        <div className="cv-ink-line" style={{ width: `${percent}%` }}>
          <svg className="cv-ink-nib" viewBox="0 0 24 24" width="22" height="22">
            <path d="M2 22 7.5 11.2 17 3.6a2 2 0 0 1 2.8.1l.5.5a2 2 0 0 1 .1 2.8L12.8 16.5Z" fill="currentColor" />
            <path d="M2 22 9.6 14.4" stroke="var(--qp-paper)" strokeWidth="1.3" strokeLinecap="round" />
            <circle cx="10.6" cy="13.4" r="1.5" fill="var(--qp-paper)" />
          </svg>
        </div>
      </div>
      <p className="cv-ink-caption">{caption}</p>
    </div>
  );
}
