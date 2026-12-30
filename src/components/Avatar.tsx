import { useCallback, useState, useSyncExternalStore } from 'react';
import {
  avatarOf,
  groupAvatarOf,
  imageFailed,
  imageLoaded,
  imageSrc,
  imageState,
  letterTile,
  NO_AVATAR,
  plainTile,
  stillOf,
  subscribeImage,
  type ImageRef,
} from '../lib/images';

type Size = { size: number; className?: string };

/** A picture from QDN, or its stand-in until (or unless) there is one. `still`: one frame of it, when it moves. */
export function QdnImage({
  image,
  stand,
  alt = '',
  size,
  className,
  still,
}: { image: ImageRef; stand: string; alt?: string; still?: boolean } & Size) {
  const subscribe = useCallback((fn: () => void) => subscribeImage(image, fn), [image]);
  useSyncExternalStore(subscribe, () => imageState(image));
  const src = imageSrc(image);
  const [frame, setFrame] = useState<{ of: string; url: string } | null>(null);
  return (
    <img
      className={className}
      // It would move until it is all here.
      style={still && src && frame?.of !== src ? { visibility: 'hidden' } : undefined}
      src={(still && src && frame?.of === src ? frame.url : src) ?? stand}
      // The PDF shows it when the picture can't be read.
      data-stand={stand}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onLoad={
        src
          ? (e) => {
              imageLoaded(image);
              if (!still || frame?.of === src) return;
              setFrame({ of: src, url: stillOf(e.currentTarget, size) ?? src });
            }
          : undefined
      }
      onError={src ? () => imageFailed(image) : undefined}
    />
  );
}

/** A name's avatar, or its letter. Decoration: the name is beside it. */
export function Avatar({ name, ...rest }: { name: string } & Size) {
  return <QdnImage image={avatarOf(name)} stand={name ? letterTile(name) : NO_AVATAR} {...rest} />;
}

/** A name's avatar as a cover behind other things: blurred, and never moving. */
export function Cover({ name, size }: { name: string; size: number }) {
  return <QdnImage image={avatarOf(name)} stand={plainTile(name)} size={size} className="cv-cover-img" still />;
}

export function GroupAvatar({ group, ...rest }: { group: { id: number; name: string; ownerName: string } } & Size) {
  return <QdnImage image={groupAvatarOf(group.ownerName, group.id)} stand={letterTile(group.name)} {...rest} />;
}
