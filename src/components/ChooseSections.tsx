import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './Icon';
import { SECTIONS, type SectionId } from './sections';

export function ChooseSections({
  hidden,
  absent,
  onChange,
}: {
  hidden: ReadonlySet<SectionId>;
  /** Parts this CV doesn't have. */
  absent: readonly SectionId[];
  onChange: (hidden: ReadonlySet<SectionId>) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const toggle = (section: SectionId) => {
    const next = new Set(hidden);
    if (!next.delete(section)) next.add(section);
    onChange(next);
  };

  return (
    <div className="choose" ref={boxRef}>
      <button
        ref={buttonRef}
        type="button"
        className="btn btn-text"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="tune" />
        Sections
      </button>
      {open ? (
        <fieldset className="choose-panel" id={id}>
          <legend>Shown here and in the PDF</legend>
          {SECTIONS.filter(([section]) => !absent.includes(section)).map(([section, label]) => (
            <label key={section}>
              <input type="checkbox" checked={!hidden.has(section)} onChange={() => toggle(section)} />
              {label}
            </label>
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}
