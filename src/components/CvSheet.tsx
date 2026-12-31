import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { snapshotOf, useCv, type Cv, type PartState } from '../lib/cv/load';
import { experienceOf } from '../lib/cv/experience';
import { profileOf, skillsOf } from '../lib/cv/profile';
import { ownedNames } from '../lib/cv/owned';
import type { Owns } from '../lib/cv/snapshot';
import { useMinted } from '../lib/cv/useMinted';
import { newestFirst, workLink, type AppWork, type Site } from '../lib/cv/work';
import { cx } from '../lib/cx';
import { formatDate, shortAddress } from '../lib/format';
import { canAskHub, copyText, errorText, isDecline, openInHub, saveFile } from '../lib/hub';
import { avatarOf, letterTile, NO_AVATAR, pictureOf } from '../lib/images';
import { assetLink, canNominate, explorerLink, nominateLink, QORT_FROM_LEVEL, seesQort, type Viewer } from '../lib/minters';
import type { CvPicture } from '../lib/pictures';
import { publishPin, readPin, type PinnedCv } from '../lib/pins';
import { shareLink, whoFor } from '../lib/router';
import { ActivityChart } from './ActivityChart';
import { QdnImage } from './Avatar';
import { ChooseSections } from './ChooseSections';
import { ConnectionsWeb } from './ConnectionsWeb';
import { CvHead, CvStats } from './CvHead';
import { AboutText, AssetTile, GroupRow, InkLine, NameRow, Shown, Skills, Timeline, WorkTile } from './CvParts';
import { ExperienceDialog } from './ExperienceDialog';
import { Icon } from './Icon';
import { LinkCard } from './LinkCard';
import { PhotoView } from './PhotoView';
import { PinDialog } from './PinDialog';
import type { SectionId } from './sections';
import { useToast } from './toastContext';
import { WorkList } from './WorkList';

type Props = {
  address: string;
  viewer: Viewer | null;
  /** Hub is being asked who is there. */
  asking: boolean;
  onSignIn: () => void;
  hidden: ReadonlySet<SectionId>;
  onHide: (hidden: ReadonlySet<SectionId>) => void;
};

const ownsOf = (cv: Cv): Owns => ({ groups: cv.groups?.filter((g) => g.owner) ?? null, names: cv.owned });

/** An account's CV. Give it the address as its key: each account starts afresh. */
export function CvSheet({ address, viewer, asking, onSignIn, hidden, onHide }: Props) {
  const mine = viewer?.address === address;
  const [pin, setPin] = useState<PinnedCv | null | 'reading' | 'failed'>('reading');
  const pinned = typeof pin === 'object' ? pin : null;
  const read = useCv(address, pin === 'reading' ? 'reading' : (pinned?.saved ?? null));
  const { cv, loading, failed, savedAt, refreshing, retry, readNow, fresh } = read;
  // What was read just now is already the copy others see: nothing to save.
  const justSaved = Boolean(mine && fresh?.readAt && pinned?.saved && pinned.saved.at >= fresh.readAt);
  const shownAt = justSaved ? pinned!.saved!.at : savedAt;
  const { name, parts, history, groups, work, holdings } = cv;
  const qort = seesQort(viewer);
  const minted = useMinted(cv, qort);
  const label = name || shortAddress(address);
  const toast = useToast();
  const ids = useId();
  const paperRef = useRef<HTMLElement>(null);
  const photoRef = useRef<HTMLButtonElement>(null);
  const [photo, setPhoto] = useState<'avatar' | CvPicture | null>(null);
  const [items, setItems] = useState<AppWork | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [pdfStep, setPdfStep] = useState<'making' | 'saving' | null>(null);
  const [saveStep, setSaveStep] = useState<'reading' | 'hub' | null>(null);

  useEffect(() => {
    document.title = `${label} · QCV`;
    return () => {
      document.title = 'QCV';
    };
  }, [label]);

  useEffect(() => {
    const ctl = new AbortController();
    readPin(address, ctl.signal)
      .then((found) => {
        if (!ctl.signal.aborted) setPin(found);
      })
      .catch(() => {
        if (!ctl.signal.aborted) setPin('failed');
      });
    return () => ctl.abort();
  }, [address]);

  const profile = useMemo(() => profileOf(cv), [cv]);
  const { steps, all } = useMemo(() => experienceOf(cv, pinned?.experience ?? null), [cv, pinned]);
  const skills = useMemo(() => (history ? skillsOf(history) : []), [history]);
  const works = useMemo(() => (work ? newestFirst(work) : []), [work]);
  const owned = ownedNames(cv.owned ?? [], history?.names ?? [], name, work?.byName);
  const links = pinned?.links ?? [];
  const pictures = pinned?.pictures ?? [];

  const copy = useCallback(
    (text: string, done: string) =>
      void copyText(text).then((ok) => (ok ? toast(done) : toast('Couldn’t copy it.', 'error'))),
    [toast],
  );

  const openLink = (link: string) =>
    void openInHub(link).catch((e: unknown) => {
      if (!isDecline(e)) toast(`Couldn’t open it: ${errorText(e)}`, 'error');
    });
  const open = canAskHub() ? openLink : null;

  const openWork = (w: Site | AppWork): (() => void) | null => {
    if ('kind' in w) return open && (() => open(`qortal://${w.kind === 'Q-App' ? 'APP' : 'WEBSITE'}/${w.name}`));
    const link = workLink(w);
    // No page for a person in that app: what they made is listed here.
    return link ? open && (() => open(link)) : () => setItems(w);
  };

  const savePdf = async () => {
    const paper = paperRef.current;
    if (!paper || pdfStep) return;
    setPdfStep('making');
    try {
      const { cvPdfFilename, makeCvPdf } = await import('../lib/pdf/cvPdf');
      const pdf = await makeCvPdf(paper, { label, address, savedAt });
      const filename = cvPdfFilename(label);
      setPdfStep('saving');
      if (await saveFile(pdf, filename)) toast(`Saved “${filename}”.`);
    } catch (e) {
      if (!isDecline(e)) toast(`Couldn’t save the PDF: ${errorText(e)}`, 'error');
    } finally {
      setPdfStep(null);
    }
  };

  /** Its owner chooses from everything there is, so what the saved copy lacks is read behind the list. */
  const choose = () => {
    setChoosing(true);
    if (!fresh && !refreshing) readNow();
  };

  /** Publishes the pin again with this copy of the CV in it. */
  const saveCopy = useCallback(
    async (from: Cv) => {
      if (!pinned) return;
      setSaveStep('hub');
      try {
        setPin(await publishPin(from.name, address, { ...pinned, saved: snapshotOf(from) }, pinned, [], ownsOf(from)));
        toast('Saved. Others see this version in a few minutes.');
      } catch (e) {
        if (!isDecline(e)) toast(`Couldn’t save it: ${errorText(e)}`, 'error');
      } finally {
        setSaveStep(null);
      }
    },
    [address, pinned, toast],
  );
  const update = () => {
    if (fresh) {
      void saveCopy(fresh);
      return;
    }
    setSaveStep('reading');
    readNow();
  };
  // The new read is in: on to Hub with it.
  useEffect(() => {
    if (saveStep !== 'reading') return;
    if (fresh && cv.named && parts.groups !== 'reading' && parts.names !== 'reading') void saveCopy(fresh);
    else if (failed) setSaveStep(null);
  }, [saveStep, fresh, failed, cv.named, parts.groups, parts.names, saveCopy]);

  const closePhoto = useCallback(() => {
    setPhoto(null);
    photoRef.current?.focus({ preventScroll: true });
  }, []);

  const section = (id: SectionId, title: string, state: PartState, body: () => ReactNode, wait = 3, act: ReactNode = null) => (
    <section className={`cv-section is-${id}`} aria-labelledby={`${ids}-${id}`} hidden={hidden.has(id)}>
      <h2 className="cv-section-title" id={`${ids}-${id}`}>
        {title}
      </h2>
      {act}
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
  const absent: SectionId[] = [
    ...(pinned?.about ? [] : ['about' as const]),
    ...(pictures.length ? [] : ['pictures' as const]),
    ...(links.length ? [] : ['links' as const]),
  ];
  const aside = (['links', 'skills', 'names', 'groups'] as const).some((id) => !hidden.has(id) && !absent.includes(id));

  return (
    <>
      <article ref={paperRef} className="cv-paper" aria-busy={loading || undefined}>
        <CvHead
          cv={cv}
          label={label}
          loading={loading}
          photoRef={photoRef}
          onPhoto={() => setPhoto('avatar')}
          onCopyAddress={() => copy(address, 'Address copied.')}
          onExplorer={open && (() => open(explorerLink(address)))}
        >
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
              <button type="button" className="btn btn-outlined" onClick={() => setPinOpen(true)} disabled={loading || saveStep !== null}>
                <Icon name="pin" />
                {pinned ? 'Edit my pinned CV' : 'Pin my CV'}
              </button>
            ) : null}
            {pinned && cv.standing && !cv.standing.minter && canNominate(viewer) ? (
              <button type="button" className="btn btn-outlined" onClick={() => openLink(nominateLink(address))}>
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
            {name && !mine && open ? (
              <button type="button" className="btn btn-text" onClick={() => open(`qortal://APP/Q-Mail/to/${encodeURIComponent(name)}`)}>
                <Icon name="mail" />
                Q-Mail
              </button>
            ) : null}
            <ChooseSections hidden={hidden} absent={absent} onChange={onHide} />
          </div>
          {mine && cv.named && !name ? (
            <p className="cv-muted cv-screen">You need a registered name to pin your CV. You can get one in Hub.</p>
          ) : null}
        </CvHead>

        <CvStats cv={cv} minted={qort ? minted : null} onRead={savedAt && !refreshing ? readNow : null} />
        {qort ? (
          <p className="cv-qort cv-screen">
            Only MINTER members at level {QORT_FROM_LEVEL} or above see the QORT figures. QORT minted is worked out from the balance and every
            transaction.
          </p>
        ) : !viewer && canAskHub() ? (
          <p className="cv-qort cv-screen">
            MINTER members at level {QORT_FROM_LEVEL} or above also see QORT held and minted.{' '}
            <button type="button" onClick={onSignIn} disabled={asking}>
              {asking ? 'Waiting for Hub…' : 'Sign in'}
            </button>
          </p>
        ) : null}

        {/* A CV that opens from its saved copy, and what its owner or a reader can do about its age. */}
        {pinned && !loading && (shownAt || (mine && fresh)) ? (
          <div className="cv-saved cv-screen">
            <Icon name="history" size={18} />
            <p>
              {shownAt
                ? mine
                  ? `This is the copy you saved on ${formatDate(shownAt)}. It’s what others see.${
                      name && !history?.firstName ? ' It’s from before QCV dated all your names: update it to add them.' : ''
                    }`
                  : `Saved by ${label} on ${formatDate(shownAt)}. Level, blocks minted, Q-Assets, names and groups are from now.`
                : pinned.saved
                  ? `This is your CV now. Others see the copy from ${formatDate(pinned.saved.at)}.`
                  : 'Your pinned CV has no saved copy yet. Save this one and it opens at once for everyone.'}
            </p>
            {justSaved ? null : mine ? (
              <button type="button" className="btn btn-outlined" onClick={update} disabled={saveStep !== null}>
                <Icon name="refresh" />
                {saveStep === 'reading' ? 'Reading it again…' : saveStep === 'hub' ? 'Waiting for Hub…' : savedAt ? 'Update it' : 'Save this version'}
              </button>
            ) : (
              <button type="button" className="btn btn-text" onClick={readNow} disabled={refreshing}>
                <Icon name="refresh" />
                {refreshing ? 'Reading it again…' : 'Read it again now'}
              </button>
            )}
          </div>
        ) : null}

        <InkLine cv={refreshing ? read.progress : cv} busy={loading || refreshing} />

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

        <div className={cx('cv-cols', !aside && 'is-single')}>
          <div className="cv-main">
            {pinned?.about
              ? section('about', 'About', 'done', () => (
                  <>
                    <AboutText text={pinned.about} />
                    <p className="cv-more">In their own words. Pinned {formatDate(pinned.pinnedAt)}.</p>
                  </>
                ))
              : pin === 'failed'
                ? section('about', 'About', 'failed', () => null)
                : null}
            {pictures.length
              ? section('pictures', 'Pictures', 'done', () => (
                  <ul className={`cv-pictures has-${pictures.length}`}>
                    {pictures.map((p) => (
                      <li key={p.slot}>
                        <button type="button" onClick={() => setPhoto(p)} aria-label={`Show full screen: ${p.text || `picture ${p.slot}`}`}>
                          <QdnImage
                            image={pictureOf(pinned!.name, p.slot, p.at)}
                            stand={PICTURE_WAITING}
                            alt={p.text}
                            size={640}
                          />
                        </button>
                        {p.text ? <p>{p.text}</p> : null}
                      </li>
                    ))}
                  </ul>
                ))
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
              // What its owner chose is in the pin.
              pin === 'reading' ? 'reading' : overall,
              () =>
                steps.length ? (
                  <Timeline steps={steps} all={all} />
                ) : (
                  <p className="cv-muted">{failed ? 'Not read.' : 'Nothing on record yet.'}</p>
                ),
              5,
              mine && name && typeof pin === 'object' && overall === 'done' ? (
                <button type="button" className="btn btn-text cv-section-act cv-screen" onClick={choose} disabled={saveStep !== null}>
                  <Icon name="tune" />
                  Choose what’s shown
                </button>
              ) : null,
            )}
            {section('activity', 'Activity', parts.history, () =>
              history?.made ? (
                <ActivityChart history={history} name={label} />
              ) : (
                <p className="cv-muted">No transactions of its own yet.</p>
              ),
            )}
            {section('work', 'Published on QDN', parts.work, () =>
              works.length ? (
                <Shown items={works} max={10} className="cv-work">
                  {(w) => <WorkTile key={'kind' in w ? `${w.kind}-${w.name}` : w.app} work={w} onOpen={openWork(w)} />}
                </Shown>
              ) : (
                <p className="cv-muted">Nothing published on QDN yet.</p>
              ),
            )}
            {section('holdings', 'Q-Assets', parts.holdings, () =>
              holdings?.assets.length ? (
                <Shown items={holdings.assets} max={6} className="cv-work">
                  {(a) => <AssetTile key={a.id} asset={a} onOpen={open && (() => open(assetLink(address, a.id)))} />}
                </Shown>
              ) : (
                <p className="cv-muted">No Q-Assets now.</p>
              ),
            )}
            {section('connections', 'Connections', parts.history, () =>
              history?.peers.length ? (
                <ConnectionsWeb history={history} address={address} name={name} label={label} />
              ) : (
                <p className="cv-muted">No payments with other accounts yet.</p>
              ),
            )}
          </div>

          {aside ? (
            <aside className="cv-aside" aria-label="Links, skills, names and groups">
              {links.length
                ? section('links', 'Links', 'done', () => (
                    <ul className="cv-links">
                      {links.map((l) => (
                        <li key={l.url}>
                          <LinkCard link={l} onOpen={open} onCopy={copy} />
                        </li>
                      ))}
                    </ul>
                  ))
                : null}
              {section('skills', 'Skills', parts.history, () =>
                skills.length ? <Skills skills={skills} /> : <p className="cv-muted">No transactions yet.</p>,
              )}
              {section('names', 'Names', parts.names, () =>
                owned.length ? (
                  <Shown items={owned} max={5} className="cv-groups">
                    {(n) => <NameRow key={n.name} owned={n} primary={n.name === name} />}
                  </Shown>
                ) : (
                  <p className="cv-muted">No registered name.</p>
                ),
              )}
              {section('groups', 'Groups', parts.groups, () =>
                groups?.length ? (
                  <Shown items={groups} max={10} className="cv-groups">
                    {(g) => <GroupRow key={g.id} group={g} />}
                  </Shown>
                ) : (
                  <p className="cv-muted">Not in a group yet.</p>
                ),
              )}
            </aside>
          ) : null}
        </div>
      </article>
      {photo === 'avatar' ? (
        <PhotoView
          image={avatarOf(name)}
          stand={name ? letterTile(name) : NO_AVATAR}
          label={`${name}'s avatar`}
          caption={name}
          onClose={closePhoto}
        />
      ) : photo && pinned ? (
        <PhotoView
          image={pictureOf(pinned.name, photo.slot, photo.at)}
          stand={PICTURE_WAITING}
          label={photo.text || `${name}'s picture ${photo.slot}`}
          caption={photo.text}
          whole
          onClose={closePhoto}
        />
      ) : null}
      {items && history ? (
        <WorkList key={items.app} address={address} who={label} work={items} history={history} onOpen={open} onClose={() => setItems(null)} />
      ) : null}
      {pinOpen ? (
        <PinDialog
          name={name}
          address={address}
          pin={pinned}
          copy={fresh ? snapshotOf(fresh) : (pinned?.saved ?? null)}
          owns={ownsOf(cv)}
          onChange={setPin}
          onClose={() => setPinOpen(false)}
        />
      ) : null}
      {choosing ? (
        <ExperienceDialog
          name={name}
          address={address}
          facts={cv}
          pin={pinned}
          copy={fresh ? snapshotOf(fresh) : (pinned?.saved ?? null)}
          owns={ownsOf(cv)}
          reading={refreshing ? read.progress.readTx : null}
          onChange={setPin}
          onClose={() => setChoosing(false)}
        />
      ) : null}
      <p className="visually-hidden" role="status">
        {loading ? '' : failed ? `Part of ${label}’s CV couldn’t be read.` : `${label}’s CV is ready.`}
      </p>
    </>
  );
}

/** Until a picture arrives. */
const PICTURE_WAITING = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 40"><rect width="64" height="40" fill="#8a94a6" opacity=".28"/>' +
    '<path d="M22 28h20l-6.4-8.6-5 6.4-3.4-4z" fill="#8a94a6"/><circle cx="25" cy="15" r="2.4" fill="#8a94a6"/></svg>',
)}`;
