import { useCallback, useEffect, useState } from 'react';
import { isWhole, type Peers } from './history';
import { readPeers } from './load';

export type Everyone = {
  /** Null until read. */
  all: Peers | null;
  failed: boolean;
  retry: () => void;
};

/** Everyone the account traded payments with, and the QORT: what the CV holds, or read now if that is a saved copy. */
export function useEveryone(address: string, history: Peers): Everyone {
  const [read, setRead] = useState<Peers | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const all = isWhole(history) ? history : read;
  const here = all !== null;

  useEffect(() => {
    if (here) return;
    const stop = new AbortController();
    readPeers(address, stop.signal).then(setRead, () => {
      if (!stop.signal.aborted) setFailed(true);
    });
    return () => stop.abort();
  }, [address, here, attempt]);

  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);
  return { all, failed, retry };
}
