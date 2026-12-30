import { useCallback, useSyncExternalStore } from 'react';
import { avatarFailed, avatarLoaded, avatarSnapshot, avatarSrc, NO_AVATAR, subscribeAvatar } from '../lib/avatars';

/** A name's avatar from the node, or a placeholder until (or unless) there is one. Decoration: the name is beside it. */
export function Avatar({ name, size, className }: { name: string; size: number; className?: string }) {
  const subscribe = useCallback((fn: () => void) => subscribeAvatar(name, fn), [name]);
  useSyncExternalStore(subscribe, () => avatarSnapshot(name));
  const src = name ? avatarSrc(name) : null;
  return (
    <img
      className={className}
      src={src ?? NO_AVATAR}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onLoad={src ? () => avatarLoaded(name) : undefined}
      onError={src ? () => avatarFailed(name) : undefined}
    />
  );
}
