import { useCallback, useEffect, useState } from 'react';
import { isWhole, type Peers } from './history';
import { readPeers } from './load';

export type Everyone = {
  /** Null until read. */
  all: Peers | null;
  failed: boolean;
  /** Reads them, unless they are here or on their way; again after a failure. */
  want: () => void;
};

/** Everyone the account traded payments with, and the QORT: what the CV holds, or read when wanted if that is a saved copy. */
export function useEveryone(address: string, history: Peers): Everyone {
  const [read, setRead] = useState<Peers | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const all = isWhole(history) ? history : read;
  const here = all !== null;

  useEffect(() => {
    if (here || !attempt) return;
    const stop = new AbortController();
    readPeers(address, stop.signal).then(setRead, () => {
      if (!stop.signal.aborted) setFailed(true);
    });
    return () => stop.abort();
  }, [address, here, attempt]);

  const want = useCallback(() => {
    if (attempt && !failed) return;
    setFailed(false);
    setAttempt(attempt + 1);
  }, [attempt, failed]);
  return { all, failed, want };
}
