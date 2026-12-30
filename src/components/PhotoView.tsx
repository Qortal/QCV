import { useEffect, useRef } from 'react';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

/** The avatar full screen. A click anywhere, Esc or the button closes it. */
export function PhotoView({ name, onClose }: { name: string; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div
      className="cv-photoview"
      role="dialog"
      aria-modal="true"
      aria-label={`${name}'s avatar`}
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        // One control: Tab stays on it.
        if (e.key === 'Tab') e.preventDefault();
      }}
    >
      <span className="cv-photoview-frame">
        <Avatar name={name} size={560} className="cv-photoview-img" />
      </span>
      <p className="cv-photoview-name">{name}</p>
      <button ref={closeRef} type="button" className="icon-btn cv-photoview-close" aria-label="Close the avatar" onClick={onClose}>
        <Icon name="close" size={24} />
      </button>
    </div>
  );
}
