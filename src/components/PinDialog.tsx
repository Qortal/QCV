import { useEffect, useRef, useState } from 'react';
import { errorText, isDecline } from '../lib/hub';
import { formatCount } from '../lib/format';
import { ABOUT_MAX, cleanAbout, publishPin, publishUnpin, type PinnedCv } from '../lib/pins';
import { useToast } from './toastContext';

type Props = {
  name: string;
  address: string;
  pin: PinnedCv | null;
  onChange: (pin: PinnedCv | null) => void;
  onClose: () => void;
};

/** Write about yourself and pin your CV; change or unpin it later. */
export function PinDialog({ name, address, pin, onChange, onClose }: Props) {
  const [about, setAbout] = useState(pin?.about ?? '');
  const [step, setStep] = useState<'pinning' | 'unpinning' | null>(null);
  const [error, setError] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const toast = useToast();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const run = async (what: 'pinning' | 'unpinning') => {
    setStep(what);
    setError('');
    try {
      if (what === 'pinning') {
        onChange(await publishPin(name, address, about, pin));
        toast(pin ? 'Saved. Others see the change in a few minutes.' : 'Your CV is pinned. Others see it in a few minutes.');
      } else {
        await publishUnpin(name, address);
        onChange(null);
        toast('Your CV is no longer pinned.');
      }
      onClose();
    } catch (e) {
      // Declined in Hub: the text stays, ready for another go.
      if (!isDecline(e)) setError(`Couldn’t publish it: ${errorText(e)}`);
      setStep(null);
    }
  };

  const same = pin !== null && cleanAbout(about) === pin.about;
  const left = ABOUT_MAX - about.length;

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby="pin-title"
      onClose={onClose}
      onCancel={(e) => {
        // A publish waiting in Hub can't be called back from here.
        if (step) e.preventDefault();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run('pinning');
        }}
      >
        <h2 id="pin-title">{pin ? 'Your pinned CV' : 'Pin your CV'}</h2>
        <p className="dialog-lead" id="pin-lead">
          Pinned CVs are where Minter Admins and minters at level 5 or above look for people to nominate.
        </p>
        <label className="field-label" htmlFor="pin-about">
          About yourself
        </label>
        <textarea
          id="pin-about"
          className="field-area"
          rows={8}
          maxLength={ABOUT_MAX}
          aria-describedby="pin-count pin-public"
          placeholder="Who you are, what you do on Qortal and what you’d like to add to it."
          value={about}
          disabled={step !== null}
          onChange={(e) => setAbout(e.target.value)}
        />
        <p className="field-count" id="pin-count">
          {formatCount(left)} characters left
        </p>
        <p className="dialog-note" id="pin-public">
          Your text is published on QDN under {name}, so anyone can read it. You can change or unpin it at any time, but copies of
          earlier versions may stay on the network. Hub shows the fee and asks you first.
        </p>
        {error ? (
          <p className="dialog-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="dialog-actions">
          {pin ? (
            <button type="button" className="btn btn-text dialog-unpin" disabled={step !== null} onClick={() => void run('unpinning')}>
              {step === 'unpinning' ? 'Waiting for Hub…' : 'Unpin'}
            </button>
          ) : null}
          <button type="button" className="btn btn-text" disabled={step !== null} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={step !== null || same}>
            {step === 'pinning' ? 'Waiting for Hub…' : pin ? 'Save changes' : 'Pin my CV'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
