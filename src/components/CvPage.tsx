import { useEffect, useState } from 'react';
import { findAccount } from '../lib/names';
import { errorText } from '../lib/hub';
import type { Viewer } from '../lib/minters';
import { CvSheet } from './CvSheet';
import { Icon } from './Icon';
import { SearchBox } from './SearchBox';
import type { SectionId } from './sections';

type Found = { address: string } | { missing: true } | { error: string } | null;

/** Finds the account behind /cv/<who>. Give it `who` as its key. */
export function CvPage({
  who,
  viewer,
  asking,
  onSignIn,
  hidden,
  onHide,
}: {
  who: string;
  viewer: Viewer | null;
  asking: boolean;
  onSignIn: () => void;
  hidden: ReadonlySet<SectionId>;
  onHide: (hidden: ReadonlySet<SectionId>) => void;
}) {
  const [found, setFound] = useState<Found>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    findAccount(who, ctl.signal)
      .then((address) => setFound(address ? { address } : { missing: true }))
      .catch((e: unknown) => {
        if (!ctl.signal.aborted) setFound({ error: errorText(e) });
      });
    return () => ctl.abort();
  }, [who, attempt]);

  if (!found) {
    return (
      <p className="notice" role="status">
        Looking for {who}…
      </p>
    );
  }
  if ('address' in found) {
    return (
      <CvSheet
        key={found.address}
        address={found.address}
        viewer={viewer}
        asking={asking}
        onSignIn={onSignIn}
        hidden={hidden}
        onHide={onHide}
      />
    );
  }
  if ('error' in found) {
    return (
      <div className="notice" role="alert">
        <h1>Couldn’t look that up</h1>
        <p>{found.error}</p>
        <button
          type="button"
          className="btn btn-outlined"
          onClick={() => {
            setFound(null);
            setAttempt((n) => n + 1);
          }}
        >
          <Icon name="refresh" />
          Try again
        </button>
      </div>
    );
  }
  return (
    <div className="notice">
      <h1>No account called “{who}”</h1>
      <p>Check the spelling, or paste the account’s address.</p>
      <SearchBox large />
    </div>
  );
}
