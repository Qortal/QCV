import { useCallback, useSyncExternalStore } from 'react';
import {
  avatarOf,
  groupAvatarOf,
  imageFailed,
  imageLoaded,
  imageSrc,
  imageState,
  letterTile,
  NO_AVATAR,
  subscribeImage,
  type ImageRef,
} from '../lib/images';

type Size = { size: number; className?: string };

/** A picture from QDN, or its stand-in until (or unless) there is one. */
export function QdnImage({
  image,
  stand,
  alt = '',
  size,
  className,
}: { image: ImageRef; stand: string; alt?: string } & Size) {
  const subscribe = useCallback((fn: () => void) => subscribeImage(image, fn), [image]);
  useSyncExternalStore(subscribe, () => imageState(image));
  const src = imageSrc(image);
  return (
    <img
      className={className}
      src={src ?? stand}
      // The PDF shows it when the picture can't be read.
      data-stand={stand}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onLoad={src ? () => imageLoaded(image) : undefined}
      onError={src ? () => imageFailed(image) : undefined}
    />
  );
}

/** A name's avatar, or its letter. Decoration: the name is beside it. */
export function Avatar({ name, ...rest }: { name: string } & Size) {
  return <QdnImage image={avatarOf(name)} stand={name ? letterTile(name) : NO_AVATAR} {...rest} />;
}

export function GroupAvatar({ group, ...rest }: { group: { id: number; name: string; ownerName: string } } & Size) {
  return <QdnImage image={groupAvatarOf(group.ownerName, group.id)} stand={letterTile(group.name)} {...rest} />;
}
