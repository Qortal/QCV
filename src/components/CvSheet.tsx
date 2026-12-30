import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useCv, type Cv, type PartState } from '../lib/cv/load';
import { experienceOf, profileOf, skillsOf } from '../lib/cv/profile';
import { workCount, type AppWork, type Site } from '../lib/cv/work';
import { cx } from '../lib/cx';
import { agoWords, daysSince, formatCount, formatDate, formatMonth, plural, shortAddress } from '../lib/format';
import { canAskHub, copyText, errorText, isDecline, openInHub, saveFile } from '../lib/hub';
import { canNominate, nominateLink, type Viewer } from '../lib/minters';
import { usePrimaryName } from '../lib/names';
import { readPin, type PinnedCv } from '../lib/pins';
import { hrefOf, navigate, shareLink, whoFor } from '../lib/router';
import { ActivityChart } from './ActivityChart';
import { Avatar } from './Avatar';
import { ChooseSections } from './ChooseSections';
import { Icon } from './Icon';
import { Name } from './Name';
import { PhotoView } from './PhotoView';
import { PinDialog } from './PinDialog';
import type { SectionId } from './sections';
import { useToast } from './toastContext';

type Props = {
  address: string;
  viewer: Viewer | null;
  hidden: ReadonlySet<SectionId>;
  onHide: (hidden: ReadonlySet<SectionId>) => void;
};

/** An account's CV. Give it the address as its key: each account starts afresh. */
export function CvSheet({ address, viewer, hidden, onHide }: Props) {
  const mine = viewer?.address === address;
  const { cv, loading, failed, retry } = useCv(address);
  const { name, parts, standing, history, firstSeen, groups, work, capped } = cv;
  const label = name || shortAddress(address);
  const toast = useToast();
  const ids = useId();
  const paperRef = useRef<HTMLElement>(null);
  const photoRef = useRef<HTMLButtonElement>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [pin, setPin] = useState<PinnedCv | null | 'reading' | 'failed'>('reading');
  const [pinOpen, setPinOpen] = useState(false);
  const [pdfStep, setPdfStep] = useState<'making' | 'saving' | null>(null);

  useEffect(() => {
    document.title = `${label} · QCV`;
    return () => {
      document.title = 'QCV';
    };
  }, [label]);

  useEffect(() => {
    const ctl = new AbortController();
    readPin(address, ctl.signal)
      .then((found) => setPin(found))
      .catch(() => {
        if (!ctl.signal.aborted) setPin('failed');
      });
    return () => ctl.abort();
  }, [address]);
  const pinned = typeof pin === 'object' ? pin : null;

  const profile = useMemo(() => profileOf(cv), [cv]);
  const steps = useMemo(() => experienceOf(cv), [cv]);
  const skills = useMemo(() => (history ? skillsOf(history) : []), [history]);
  const works = [...(work?.sites ?? []), ...(work?.apps ?? [])];

  const role = standing?.minterAdmin ? 'Minter Admin' : standing?.minter ? 'Minter' : 'Qortal account';
  const headline = [
    standing ? `Level ${standing.level}` : '',
    standing?.blocksMinted ? `${formatCount(standing.blocksMinted)} blocks minted` : '',
    firstSeen ? `On Qortal since ${formatMonth(firstSeen)}` : '',
  ].filter(Boolean);

  const copy = (text: string, done: string) =>
    void copyText(text).then((ok) => (ok ? toast(done) : toast('Couldn’t copy it.', 'error')));

  const open = (link: string) =>
    void openInHub(link).catch((e: unknown) => {
      if (!isDecline(e)) toast(`Couldn’t open it: ${errorText(e)}`, 'error');
    });

  const savePdf = async () => {
    const paper = paperRef.current;
    if (!paper || pdfStep) return;
    setPdfStep('making');
    try {
      const { cvPdfFilename, makeCvPdf } = await import('../lib/pdf/cvPdf');
      const pdf = await makeCvPdf(paper, { label, address });
      const filename = cvPdfFilename(label);
      setPdfStep('saving');
      if (await saveFile(pdf, filename)) toast(`Saved “${filename}”.`);
    } catch (e) {
      if (!isDecline(e)) toast(`Couldn’t save the PDF: ${errorText(e)}`, 'error');
    } finally {
      setPdfStep(null);
    }
  };

  const closePhoto = useCallback(() => {
    setPhotoOpen(false);
    photoRef.current?.focus({ preventScroll: true });
  }, []);

  const section = (id: string, title: string, state: PartState, body: () => ReactNode, wait = 3) => (
    <section className="cv-section" aria-labelledby={`${ids}-${id}`} hidden={hidden.has(id as SectionId)}>
      <h2 className="cv-section-title" id={`${ids}-${id}`}>
        {title}
      </h2>
      {state === 'done' ? (
        <div className="cv-written">{body()}</div>
      ) : state === 'failed' ? (
        <p className="cv-muted cv-unread">Not read.</p>
      ) : (
        <div className="cv-wait" aria-hidden>
          {Array.from({ length: wait }, (_, i) => (
            <span key={i} className="skeleton" style={{ width: i === wait - 1 ? '55%' : `${92 - ((i * 13) % 24)}%` }} />
          ))}
        </div>
      )}
    </section>
  );

  // The profile and the experience draw on every part: they wait for all of them, then say what was read.
  const overall: PartState = loading ? 'reading' : Object.values(parts).every((p) => p === 'failed') ? 'failed' : 'done';
  const now = history?.lastActive != null && daysSince(history.lastActive) <= 30;
  const atLeast = capped ? '+' : '';

  return (
    <>
      <article ref={paperRef} className="cv-paper" aria-busy={loading || undefined}>
        <header className="cv-head">
          {name ? (
            <button
              ref={photoRef}
              type="button"
              className={cx('cv-photo', loading ? 'is-loading' : 'is-ready')}
              onClick={() => setPhotoOpen(true)}
              aria-label={`Show ${name}'s avatar full screen`}
            >
              <Avatar name={name} size={168} className="cv-photo-img" />
            </button>
          ) : (
            <span className={cx('cv-photo', loading ? 'is-loading' : 'is-ready')}>
              <Avatar name="" size={168} className="cv-photo-img" />
            </span>
          )}
          <div className="cv-head-text">
            <p className="cv-role">{role}</p>
            <h1 className="cv-name">
              <Name>{label}</Name>
            </h1>
            {headline.length ? (
              <p className="cv-headline">{headline.join(' · ')}</p>
            ) : loading ? (
              <span className="skeleton cv-headline-wait" style={{ width: '60%' }} />
            ) : null}
            <p className="cv-contact">
              <span className="mono cv-address" title={address}>
                {address}
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label="Copy the address"
                title="Copy the address"
                onClick={() => copy(address, 'Address copied.')}
              >
                <Icon name="copy" size={16} />
              </button>
            </p>
            <div className="cv-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void savePdf()}
                disabled={loading || overall === 'failed' || pdfStep !== null}
              >
                <Icon name="download" />
                {pdfStep === 'making' ? 'Making the PDF…' : pdfStep === 'saving' ? 'Saving the PDF…' : 'Save as PDF'}
              </button>
              {/* Only once it is known whether there is a pin: pinning over one that wasn't read would lose its words. */}
              {mine && name && typeof pin === 'object' ? (
                <button type="button" className="btn btn-outlined" onClick={() => setPinOpen(true)}>
                  <Icon name="pin" />
                  {pinned ? 'Edit my pinned CV' : 'Pin my CV'}
                </button>
              ) : null}
              {pinned && standing && !standing.minter && canNominate(viewer) ? (
                <button type="button" className="btn btn-outlined" onClick={() => open(nominateLink(address))}>
                  <Icon name="open" />
                  Nominate
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-outlined"
                onClick={() => copy(shareLink(whoFor(name, address)), 'Link copied. It opens this CV in Hub.')}
              >
                <Icon name="link" />
                Copy link
              </button>
              {name && !mine && canAskHub() ? (
                <button type="button" className="btn btn-text" onClick={() => open(`qortal://APP/Q-Mail/to/${encodeURIComponent(name)}`)}>
                  <Icon name="mail" />
                  Q-Mail
                </button>
              ) : null}
              <ChooseSections hidden={hidden} onChange={onHide} />
            </div>
            {mine && cv.named && !name ? (
              <p className="cv-muted cv-screen">You need a registered name to pin your CV. You can get one in Hub.</p>
            ) : null}
          </div>
        </header>

        <InkLine cv={cv} loading={loading} />

        {failed ? (
          <div className="cv-failed" role="alert">
            <Icon name="error" />
            <span>
              {overall === 'failed' ? 'Couldn’t read this account just now.' : 'Part of this CV couldn’t be read just now.'}
            </span>
            <button type="button" className="btn btn-outlined" onClick={retry}>
              <Icon name="refresh" />
              Try again
            </button>
          </div>
        ) : null}

        <div className="cv-cols">
          <div className="cv-main">
            {pinned?.about
              ? section('about', 'About', 'done', () => (
                  <>
                    <div className="cv-about">{aboutLines(pinned.about)}</div>
                    <p className="cv-more">In their own words. Pinned {formatDate(pinned.pinnedAt)}.</p>
                  </>
                ))
              : pin === 'failed'
                ? section('about', 'About', 'failed', () => null)
                : null}
            {section(
              'profile',
              'Profile',
              overall,
              () => (
                <p className="cv-profile">{profile || (failed ? 'Not read.' : 'Nothing on record yet.')}</p>
              ),
              4,
            )}
            {section(
              'experience',
              'Experience',
              overall,
              () =>
                steps.length ? (
                  <>
                    {firstSeen && history?.lastActive ? (
                      <p className="cv-tenure">
                        <Icon name="history" size={16} />
                        On Qortal {formatMonth(firstSeen)} – {now ? 'now' : formatMonth(history.lastActive)}
                      </p>
                    ) : null}
                    <ol className="cv-timeline">
                      {steps.map((s, i) => (
                        <li key={s.key} className={cx('cv-tl-item', `is-${s.tone}`)} style={{ '--cv-j': i } as CSSProperties}>
                          <time className="cv-tl-when" dateTime={new Date(s.at).toISOString()} title={formatDate(s.at)}>
                            {formatMonth(s.at)}
                          </time>
                          <span className="cv-tl-dot" aria-hidden />
                          <span className="cv-tl-what">
                            <strong>{s.title}</strong>
                            {s.detail ? <span>{s.detail}</span> : null}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </>
                ) : (
                  <p className="cv-muted">{failed ? 'Not read.' : 'Nothing on record yet.'}</p>
                ),
              5,
            )}
            {section('activity', 'Activity', parts.history, () =>
              history?.made ? (
                <ActivityChart history={history} name={label} />
              ) : (
                <p className="cv-muted">No transactions of its own yet.</p>
              ),
            )}
            {section('work', 'Work on QDN', parts.work, () =>
              works.length ? (
                <Shown items={works} max={8} className="cv-work" more={(n) => `Show ${n} more`}>
                  {(w) =>
                    'app' in w ? (
                      <WorkItem key={w.app} work={w} />
                    ) : (
                      <SiteItem key={`${w.kind}-${w.name}`} site={w} onOpen={canAskHub() ? open : null} />
                    )
                  }
                </Shown>
              ) : (
                <p className="cv-muted">Nothing published on QDN yet.</p>
              ),
            )}
            {section('connections', 'Connections', parts.history, () =>
              history?.peers.length ? (
                <ul className="cv-peers">
                  {history.peers.slice(0, 6).map((p) => (
                    <li key={p.address}>
                      <Peer address={p.address} count={p.count} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="cv-muted">No payments with other accounts yet.</p>
              ),
            )}
          </div>

          <aside className="cv-aside" aria-label="Details">
            <section className="cv-section" aria-labelledby={`${ids}-details`}>
              <h2 className="cv-section-title" id={`${ids}-details`}>
                Details
              </h2>
              <dl className="cv-details">
                <Detail k="Level" state={parts.account} v={standing ? String(standing.level) : ''} />
                <Detail k="Blocks minted" state={parts.account} v={standing ? formatCount(standing.blocksMinted) : ''} />
                <Detail
                  k="Transactions"
                  state={parts.history}
                  v={history ? `${formatCount(history.made)}${atLeast}` : ''}
                  title={capped ? 'At least this many: only the newest are read' : undefined}
                />
                <Detail k="Active days" state={parts.history} v={history ? `${formatCount(history.activeDays)}${atLeast}` : ''} />
                <Detail k="First seen" state={parts.history} v={firstSeen ? formatDate(firstSeen) : '–'} />
                <Detail
                  k="Last active"
                  state={parts.history}
                  v={history?.lastActive ? formatDate(history.lastActive) : '–'}
                  title={history?.lastActive ? agoWords(history.lastActive) : undefined}
                />
                <Detail k="Works on QDN" state={parts.work} v={work ? formatCount(workCount(work)) : ''} />
                <Detail k="Groups" state={parts.groups} v={groups ? formatCount(groups.length) : ''} />
              </dl>
            </section>
            {section('skills', 'Skills', parts.history, () =>
              skills.length ? (
                <ul className="cv-skills">
                  {skills.map((s, i) => (
                    <li
                      key={s.family}
                      style={{ '--cv-w': `${Math.max(2, (s.share / skills[0]!.share) * 100)}%`, '--cv-j': i } as CSSProperties}
                      className="cv-skill"
                    >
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
              ) : (
                <p className="cv-muted">No transactions yet.</p>
              ),
            )}
            {section('groups', 'Groups', parts.groups, () =>
              groups?.length ? (
                <Shown items={groups} max={12} className="cv-groups" more={(n) => `Show ${n} more`}>
                  {(g) => (
                    <li key={g.id} title={g.owner ? 'Owner' : g.admin ? 'Admin' : undefined}>
                      {g.name}
                    </li>
                  )}
                </Shown>
              ) : (
                <p className="cv-muted">Not in a group yet.</p>
              ),
            )}
          </aside>
        </div>
      </article>
      {photoOpen && name ? <PhotoView name={name} onClose={closePhoto} /> : null}
      {pinOpen ? (
        <PinDialog name={name} address={address} pin={pinned} onChange={setPin} onClose={() => setPinOpen(false)} />
      ) : null}
      <p className="visually-hidden" role="status">
        {loading ? '' : failed ? `Part of ${label}’s CV couldn’t be read.` : `${label}’s CV is ready.`}
      </p>
    </>
  );
}

/** Each line its own paragraph (the PDF keeps a paragraph's line breaks as they are here). */
function aboutLines(about: string): ReactNode {
  const lines = about.split('\n');
  return lines.map((line, i) =>
    line.trim() ? (
      <p key={i} className={cx(i > 0 && !lines[i - 1]!.trim() && 'is-after-gap')}>
        {line}
      </p>
    ) : null,
  );
}

/** A list's first items, and the rest on request. */
function Shown<T>({
  items,
  max,
  className,
  more,
  children,
}: {
  items: readonly T[];
  max: number;
  className: string;
  more: (n: number) => string;
  children: (item: T) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const rest = items.length - max;
  return (
    <>
      <ul className={className}>{(all ? items : items.slice(0, max)).map(children)}</ul>
      {rest > 0 ? (
        <button type="button" className="btn btn-text cv-show" onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : more(rest)}
        </button>
      ) : null}
    </>
  );
}

function Detail({ k, v, state, title }: { k: string; v: string; state: PartState; title?: string }) {
  return (
    <div className="cv-detail">
      <dt>{k}</dt>
      <dd title={title}>
        {state === 'done' ? v : state === 'failed' ? <span className="cv-muted">Not read</span> : <span className="skeleton cv-detail-wait" />}
      </dd>
    </div>
  );
}

function SiteItem({ site, onOpen }: { site: Site; onOpen: ((link: string) => void) | null }) {
  const body = (
    <>
      <Avatar name={site.name} size={28} className="cv-work-logo" />
      <span className="cv-work-text">
        <strong>{site.name}</strong>
        <span>
          {site.kind === 'Q-App' ? 'Q-App' : 'Website'}
          {site.since ? ` · since ${formatMonth(site.since)}` : ''}
        </span>
      </span>
    </>
  );
  if (!onOpen) {
    return (
      <li>
        <div className="cv-work-item">{body}</div>
      </li>
    );
  }
  const link = `qortal://${site.kind === 'Q-App' ? 'APP' : 'WEBSITE'}/${site.name}`;
  return (
    <li>
      <button type="button" className="cv-work-item" onClick={() => onOpen(link)} title={`Open ${site.name} in a new tab`}>
        {body}
        <Icon name="open" size={16} />
      </button>
    </li>
  );
}

function WorkItem({ work }: { work: AppWork }) {
  return (
    <li>
      <div className="cv-work-item">
        <Avatar name={work.logo ?? ''} size={28} className="cv-work-logo" />
        <span className="cv-work-text">
          <strong>{plural(work.count, work.one, work.many)}</strong>
          <span>
            {work.on}
            {work.since ? ` · since ${formatMonth(work.since)}` : ''}
          </span>
        </span>
      </div>
    </li>
  );
}

/** Someone the account trades payments with; opens their CV. */
function Peer({ address, count }: { address: string; count: number }) {
  const name = usePrimaryName(address) ?? '';
  const route = { page: 'cv', who: whoFor(name, address) } as const;
  const onClick = (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(route);
  };
  return (
    <a className="cv-peer" href={hrefOf(route)} onClick={onClick}>
      <Avatar name={name} size={36} className="cv-peer-avatar" />
      <span className="cv-peer-text">
        <span className="cv-peer-name">
          <Name>{name || shortAddress(address)}</Name>
        </span>
        <span className="cv-peer-meta">{plural(count, 'payment')}</span>
      </span>
    </a>
  );
}

/** The line a pen draws while the account is read; it never goes back, and fades when done. */
function InkLine({ cv, loading }: { cv: Cv; loading: boolean }) {
  const [gone, setGone] = useState(!loading);
  useEffect(() => {
    if (loading) return;
    const timer = window.setTimeout(() => setGone(true), 1_100);
    return () => window.clearTimeout(timer);
  }, [loading]);
  if (gone && !loading) return null;
  const { parts, readTx, readQdn } = cv;
  const tx = parts.history === 'reading' ? Math.min(30, Math.log10(readTx + 1) * 8) : 42;
  const qdn = parts.work === 'reading' ? Math.min(30, Math.log10(readQdn + 1) * 8) : 42;
  const percent = loading ? 6 + tx + qdn : 100;
  const caption = !loading
    ? 'Done.'
    : parts.history === 'reading'
      ? readTx
        ? `Reading transactions… ${formatCount(readTx)} so far`
        : 'Reading transactions…'
      : readQdn
        ? `Reading what they publish on QDN… ${formatCount(readQdn)} found`
        : 'Reading what they publish on QDN…';
  return (
    <div className={cx('cv-ink', !loading && 'is-done')} aria-hidden>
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
