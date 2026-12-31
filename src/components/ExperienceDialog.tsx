import { useEffect, useMemo, useRef, useState } from 'react';
import {
  automatic,
  CHOICES_MAX,
  cleanChoices,
  everyStep,
  NOTE_MAX,
  type Choice,
  type ExperienceFacts,
  type Step,
  type StepKind,
} from '../lib/cv/experience';
import type { Owns, Snapshot } from '../lib/cv/snapshot';
import { cx } from '../lib/cx';
import { formatCount, formatDate, plural } from '../lib/format';
import { errorText, isDecline } from '../lib/hub';
import { publishPin, type PinnedCv } from '../lib/pins';
import { StepSign } from './CvParts';
import { useToast } from './toastContext';

type Props = {
  name: string;
  address: string;
  facts: ExperienceFacts;
  pin: PinnedCv | null;
  /** The copy of the CV to save with it. */
  copy: Snapshot | null;
  owns: Owns;
  /** How many transactions were read so far, while everything is read again; null when that is done. */
  reading: number | null;
  onChange: (pin: PinnedCv) => void;
  onClose: () => void;
};

const KINDS: readonly [StepKind, string][] = [
  ['milestone', 'Milestones'],
  ['site', 'Q-Apps and websites'],
  ['group', 'Groups you started'],
  ['asset', 'Q-Assets you created'],
  ['made', 'Your first in each app'],
  ['name', 'Names'],
];
/** Rows of one kind before "Show more". */
const FIRST = 8;

/** The owner chooses what the experience on their CV shows, and may add a line to each. */
export function ExperienceDialog({ name, address, facts, pin, copy, owns, reading, onChange, onClose }: Props) {
  const steps = useMemo(() => everyStep(facts), [facts]);
  const auto = useMemo(() => automatic(facts, steps), [facts, steps]);
  /** Null: QCV chooses. */
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(() => (pin?.experience ? new Set(pin.experience.map((c) => c.key)) : null));
  const [notes, setNotes] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries((pin?.experience ?? []).map((c) => [c.key, c.note])),
  );
  const [query, setQuery] = useState('');
  /** Only those chosen when this was pressed: one taken off stays in reach. */
  const [only, setOnly] = useState<ReadonlySet<string> | null>(null);
  const [opened, setOpened] = useState<ReadonlySet<StepKind>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const toast = useToast();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const on = chosen ?? auto;
  const shown = steps.filter((s) => on.has(s.key));
  const full = shown.length >= CHOICES_MAX;

  const toggle = (key: string) => {
    // Without those that are gone since, so that they don't count.
    const next = new Set(shown.map((s) => s.key));
    if (!next.delete(key)) next.add(key);
    setChosen(next);
  };
  const write = (key: string, note: string) => {
    setNotes((now) => ({ ...now, [key]: note }));
    if (!chosen) setChosen(new Set(shown.map((s) => s.key)));
  };

  const choices: Choice[] | null = chosen ? cleanChoices(shown.map((s) => ({ key: s.key, note: notes[s.key] ?? '' }))) : null;
  const sorted = (c: readonly Choice[] | null | undefined) => JSON.stringify([...(c ?? [])].map((x) => [x.key, x.note]).sort());
  const same = pin !== null && sorted(choices) === sorted(pin.experience);
  const none = chosen !== null && !choices;

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const { about = '', links = [], pictures = [] } = pin ?? {};
      onChange(await publishPin(name, address, { about, links, pictures, experience: choices, saved: copy }, pin, [], owns));
      toast(pin ? 'Saved. Others see the change in a few minutes.' : 'Your CV is pinned. Others see it in a few minutes.');
      onClose();
    } catch (e) {
      // Declined in Hub: everything stays, ready for another go.
      if (!isDecline(e)) setError(`Couldn’t publish it: ${errorText(e)}`);
      setSaving(false);
    }
  };

  const words = query.trim().toLowerCase();
  const fits = (s: Step) =>
    (!only || only.has(s.key) || on.has(s.key)) && (!words || `${s.title} ${s.detail ?? ''} ${notes[s.key] ?? ''}`.toLowerCase().includes(words));
  const found = steps.filter(fits);

  return (
    <dialog
      ref={dialogRef}
      className="dialog is-wide is-picker"
      aria-labelledby="pick-title"
      onClose={onClose}
      onCancel={(e) => {
        // A publish waiting in Hub can't be called back from here.
        if (saving) e.preventDefault();
      }}
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!same && !none && !saving) void save();
        }}
      >
        <h2 id="pick-title">Choose your experience</h2>
        <p className="dialog-lead">
          Tick up to {CHOICES_MAX} to show first, and add a line of your own if you like. The rest stays behind “Show more”.
        </p>
        <div className="pick-bar">
          <input
            type="search"
            className="field-input"
            aria-label="Search your activity"
            placeholder="Search your activity"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            // Enter would publish.
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          />
          <div className="segmented" role="group" aria-label="What to list">
            <button type="button" aria-pressed={!only} onClick={() => setOnly(null)}>
              All <span>{formatCount(steps.length)}</span>
            </button>
            <button type="button" aria-pressed={Boolean(only)} onClick={() => setOnly(new Set(on))}>
              Chosen <span>{shown.length}</span>
            </button>
          </div>
        </div>
        <p className="pick-state" role="status">
          {reading !== null
            ? `Looking for your newest activity… ${formatCount(reading)} transactions read.`
            : full && chosen
              ? `${CHOICES_MAX} chosen, the most there can be. Take one off to add another.`
              : chosen
                ? `${shown.length} of ${CHOICES_MAX} chosen.`
                : steps.every((s) => s.kind === 'name' || auto.has(s.key))
                  ? 'Automatic now: everything here but your other names.'
                  : 'Automatic now: milestones, newest work and biggest groups.'}
        </p>

        <div className="pick-list">
          {KINDS.map(([kind, title]) => {
            const all = found.filter((s) => s.kind === kind);
            if (kind === 'name') all.sort((a, b) => (b.works ?? 0) - (a.works ?? 0));
            if (!all.length) return null;
            const whole = opened.has(kind) || Boolean(words) || Boolean(only);
            const rows = whole ? all : all.filter((s, i) => i < FIRST || on.has(s.key));
            return (
              <section key={kind} aria-label={title}>
                <h3>{title}</h3>
                <ul>
                  {rows.map((s) => (
                    <li key={s.key} className={cx('pick-row', on.has(s.key) && 'is-on')}>
                      <label>
                        <input
                          type="checkbox"
                          checked={on.has(s.key)}
                          disabled={saving || (full && !on.has(s.key))}
                          onChange={() => toggle(s.key)}
                        />
                        <StepSign mark={s.mark} />
                        <span>
                          <strong>{s.title}</strong>
                          <span>
                            {formatDate(s.at)}
                            {s.detail ? ` · ${s.detail}` : ''}
                            {s.works ? ` · ${plural(s.works, 'publish', 'publishes')}` : ''}
                          </span>
                        </span>
                      </label>
                      {on.has(s.key) ? (
                        <input
                          className="field-input pick-note"
                          aria-label={`Your line about: ${s.title}`}
                          placeholder="Add a line of your own"
                          maxLength={NOTE_MAX}
                          value={notes[s.key] ?? ''}
                          disabled={saving}
                          onChange={(e) => write(s.key, e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>
                {rows.length < all.length ? (
                  <button type="button" className="btn btn-text pick-more" onClick={() => setOpened((now) => new Set(now).add(kind))}>
                    Show {all.length - rows.length} more
                  </button>
                ) : null}
              </section>
            );
          })}
          {found.length ? null : <p className="pick-none">{words ? 'Nothing found.' : 'Nothing chosen.'}</p>}
        </div>

        {error ? (
          <p className="dialog-error" role="alert">
            {error}
          </p>
        ) : null}
        <p className="dialog-note">
          {pin
            ? 'Saved in your pinned CV on QDN. Hub asks you first.'
            : 'This pins your CV, so it’s listed for the whole community. Hub asks you first.'}
        </p>
        <div className="dialog-actions">
          {chosen ? (
            <button type="button" className="btn btn-text pick-auto" disabled={saving} onClick={() => setChosen(null)}>
              Back to automatic
            </button>
          ) : null}
          <button type="button" className="btn btn-text" disabled={saving} onClick={() => dialogRef.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || same || none}>
            {saving ? 'Waiting for Hub…' : pin ? 'Save' : 'Pin my CV'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
