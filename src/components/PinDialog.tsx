import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { Owns, Snapshot } from '../lib/cv/snapshot';
import { formatCount } from '../lib/format';
import { errorText, isDecline } from '../lib/hub';
import { NOTHING, pictureOf } from '../lib/images';
import { cleanLinks, cleanUrl, LINK_TITLE_MAX, LINKS_MAX } from '../lib/links';
import { cleanPictureText, PICTURE_SLOTS, PICTURE_TEXT_MAX, readPicture, type CvPicture } from '../lib/pictures';
import { ABOUT_MAX, cleanAbout, publishPin, publishUnpin, type PinnedCv } from '../lib/pins';
import { QdnImage } from './Avatar';
import { Icon } from './Icon';
import { useToast } from './toastContext';

type Props = {
  name: string;
  address: string;
  pin: PinnedCv | null;
  /** The copy of the CV to save with it. */
  copy: Snapshot | null;
  /** The groups and names the account owns, when they were read. */
  owns: Owns;
  onChange: (pin: PinnedCv | null) => void;
  onClose: () => void;
};

/** `dataUrl`: chosen just now, not published yet. */
type EditedPicture = CvPicture & { dataUrl?: string };
type EditedLink = { id: number; title: string; url: string };

/** Write about yourself, add pictures and links, and pin your CV; change or unpin it later. */
export function PinDialog({ name, address, pin, copy, owns, onChange, onClose }: Props) {
  const [about, setAbout] = useState(pin?.about ?? '');
  const [pictures, setPictures] = useState<EditedPicture[]>(pin?.pictures ?? []);
  const [links, setLinks] = useState<EditedLink[]>(() => (pin?.links ?? []).map((l, id) => ({ id, ...l })));
  const [reading, setReading] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [step, setStep] = useState<'pinning' | 'unpinning' | null>(null);
  const [error, setError] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nextId = useRef(links.length);
  const toast = useToast();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const written = links.filter((l) => l.url.trim() || l.title.trim());
  const wrong = (l: EditedLink) => Boolean((l.url.trim() || l.title.trim()) && !cleanUrl(l.url));

  const run = async (what: 'pinning' | 'unpinning') => {
    setError('');
    if (what === 'pinning' && written.some(wrong)) {
      setChecked(true);
      // Once it is marked: the first one to put right.
      requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setStep(what);
    try {
      if (what === 'pinning') {
        const added = pictures.flatMap((p) => (p.dataUrl ? [{ slot: p.slot, dataUrl: p.dataUrl }] : []));
        const content = {
          about,
          links: written.map(({ title, url }) => ({ title, url })),
          // Published now, so given this moment for a start: publishPin dates the new ones.
          pictures: pictures.map(({ slot, at, text }) => ({ slot, at: at || Date.now(), text })),
          experience: pin?.experience ?? null,
          saved: copy,
        };
        onChange(await publishPin(name, address, content, pin, added, owns));
        toast(pin ? 'Saved. Others see the change in a few minutes.' : 'Your CV is pinned. Others see it in a few minutes.');
      } else {
        await publishUnpin(name, address);
        onChange(null);
        toast('Your CV is no longer pinned.');
      }
      onClose();
    } catch (e) {
      // Declined in Hub: everything stays, ready for another go.
      if (!isDecline(e)) setError(`Couldn’t publish it: ${errorText(e)}`);
      setStep(null);
    }
  };

  const choose = (slot: number) => async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // The same file can be chosen again after it was taken off.
    e.target.value = '';
    if (!file) return;
    setReading(slot);
    setError('');
    try {
      const dataUrl = await readPicture(file);
      setPictures((now) => {
        const before = now.find((p) => p.slot === slot);
        return [...now.filter((p) => p.slot !== slot), { slot, at: before?.at ?? 0, text: before?.text ?? '', dataUrl }].sort(
          (a, b) => a.slot - b.slot,
        );
      });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setReading(null);
    }
  };

  const shape = (p: readonly CvPicture[]) => JSON.stringify(p.map(({ slot, at, text }) => [slot, at, cleanPictureText(text)]));
  const same =
    pin !== null &&
    cleanAbout(about) === pin.about &&
    JSON.stringify(cleanLinks(written)) === JSON.stringify(pin.links) &&
    !written.some(wrong) &&
    !pictures.some((p) => p.dataUrl) &&
    shape(pictures) === shape(pin.pictures);
  const busy = step !== null;
  const changeLink = (id: number, change: Partial<EditedLink>) =>
    setLinks((now) => now.map((l) => (l.id === id ? { ...l, ...change } : l)));

  return (
    <dialog
      ref={dialogRef}
      className="dialog is-wide"
      aria-labelledby="pin-title"
      onClose={onClose}
      onCancel={(e) => {
        // A publish waiting in Hub can't be called back from here.
        if (busy) e.preventDefault();
      }}
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void run('pinning');
        }}
      >
        <h2 id="pin-title">{pin ? 'Your pinned CV' : 'Pin your CV'}</h2>
        <p className="dialog-lead">
          Anyone can pin their CV, minter or not. It’s listed for the whole community, and people looking for someone to nominate look
          there too.
        </p>

        <label className="field-label" htmlFor="pin-about">
          About yourself
        </label>
        <textarea
          id="pin-about"
          className="field-area"
          rows={6}
          maxLength={ABOUT_MAX}
          aria-describedby="pin-count pin-public"
          placeholder="Who you are, what you do on Qortal and what you’d like to add to it."
          value={about}
          disabled={busy}
          onChange={(e) => setAbout(e.target.value)}
        />
        <p className="field-count" id="pin-count">
          {formatCount(ABOUT_MAX - about.length)} characters left
        </p>

        <fieldset className="field-group" disabled={busy}>
          <legend>Pictures</legend>
          <p className="field-hint">Up to three. They’re made smaller, and details such as where a photo was taken are removed.</p>
          <div className="edit-pictures">
            {PICTURE_SLOTS.map((slot) => {
              const picture = pictures.find((p) => p.slot === slot);
              return (
                <div key={slot} className="edit-picture">
                  <label className="edit-drop">
                    {picture ? (
                      picture.dataUrl ? (
                        <img src={picture.dataUrl} alt="" />
                      ) : (
                        <QdnImage image={pictureOf(name, slot, picture.at)} stand={NOTHING} size={180} />
                      )
                    ) : (
                      <span>
                        <Icon name="addPhoto" size={26} />
                        {reading === slot ? 'Reading it…' : 'Add a picture'}
                      </span>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      className="visually-hidden"
                      aria-label={picture ? `Replace picture ${slot}` : `Add picture ${slot}`}
                      onChange={(e) => void choose(slot)(e)}
                    />
                  </label>
                  {picture ? (
                    <div className="edit-caption">
                      <input
                        className="field-input"
                        aria-label={`What picture ${slot} shows`}
                        placeholder="What it shows"
                        maxLength={PICTURE_TEXT_MAX}
                        value={picture.text}
                        onChange={(e) =>
                          setPictures((now) => now.map((p) => (p.slot === slot ? { ...p, text: e.target.value } : p)))
                        }
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Take picture ${slot} off`}
                        title="Take it off"
                        onClick={() => setPictures((now) => now.filter((p) => p.slot !== slot))}
                      >
                        <Icon name="trash" />
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="field-group" disabled={busy}>
          <legend>Links</legend>
          <p className="field-hint">Qortal links open in a new tab. Web links are copied, to paste into a browser.</p>
          {links.map((l, i) => (
            <div key={l.id} className="edit-link">
              <input
                className="field-input"
                aria-label={`Link ${i + 1}: name`}
                placeholder="Name"
                maxLength={LINK_TITLE_MAX}
                value={l.title}
                onChange={(e) => changeLink(l.id, { title: e.target.value })}
              />
              <input
                className="field-input"
                aria-label={`Link ${i + 1}: address`}
                aria-invalid={checked && wrong(l)}
                placeholder="qortal://… or example.org"
                autoCapitalize="none"
                spellCheck={false}
                value={l.url}
                onChange={(e) => changeLink(l.id, { url: e.target.value })}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove link ${i + 1}`}
                title="Remove it"
                onClick={() => setLinks((now) => now.filter((x) => x.id !== l.id))}
              >
                <Icon name="trash" />
              </button>
            </div>
          ))}
          {checked && written.some(wrong) ? (
            <p className="dialog-error" role="alert">
              {written.filter(wrong).length === 1 ? 'One link isn’t' : 'Some links aren’t'} complete. Use a qortal:// link or a web address.
            </p>
          ) : null}
          {links.length < LINKS_MAX ? (
            <button
              type="button"
              className="btn btn-text edit-add"
              onClick={() => setLinks((now) => [...now, { id: nextId.current++, title: '', url: '' }])}
            >
              <Icon name="add" />
              Add a link
            </button>
          ) : null}
        </fieldset>

        <p className="dialog-note" id="pin-public">
          All of this is published on QDN under {name}, with a copy of your CV as it is now, so anyone can read it. You can change or
          unpin it at any time, but copies of earlier versions and pictures may stay on the network. Each new picture has a fee of its
          own. Hub shows the total and asks you first.
        </p>
        {error ? (
          <p className="dialog-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="dialog-actions">
          {pin ? (
            <button type="button" className="btn btn-text dialog-unpin" disabled={busy} onClick={() => void run('unpinning')}>
              {step === 'unpinning' ? 'Waiting for Hub…' : 'Unpin'}
            </button>
          ) : null}
          <button type="button" className="btn btn-text" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || same || reading !== null}>
            {step === 'pinning' ? 'Waiting for Hub…' : pin ? 'Save changes' : 'Pin my CV'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
