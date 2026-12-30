import { useEffect, useRef } from 'react';
import type { ImageRef } from '../lib/images';
import { QdnImage } from './Avatar';
import { Icon } from './Icon';

type Props = {
  image: ImageRef;
  stand: string;
  /** What it is, for a screen reader. */
  label: string;
  /** Shown under it. */
  caption: string;
  /** An avatar is shown square; a picture whole. */
  whole?: boolean;
  onClose: () => void;
};

/** A picture full screen. A click anywhere, Esc or the button closes it. */
export function PhotoView({ image, stand, label, caption, whole = false, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div
      className="cv-photoview"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        // One control: Tab stays on it.
        if (e.key === 'Tab') e.preventDefault();
      }}
    >
      <span className="cv-photoview-frame">
        <QdnImage image={image} stand={stand} alt={label} size={560} className={whole ? 'cv-photoview-whole' : 'cv-photoview-img'} />
      </span>
      {caption ? <p className="cv-photoview-name">{caption}</p> : null}
      <button ref={closeRef} type="button" className="icon-btn cv-photoview-close" aria-label="Close the picture" onClick={onClose}>
        <Icon name="close" size={24} />
      </button>
    </div>
  );
}
