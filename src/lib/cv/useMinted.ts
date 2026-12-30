import { useCallback, useEffect, useState } from 'react';
import type { HistoryCounter } from './history';
import type { Cv } from './load';
import { readMinted } from './minted';

export type Minted = {
  /** 'waiting': its transactions haven't all been read yet. */
  state: 'waiting' | 'reading' | 'done' | 'failed';
  /** Null when it can't be told. */
  qort: number | null;
  retry: () => void;
};

/** QORT minted, worked out from the transactions the CV was made from once a reader who may see it is there. */
export function useMinted(cv: Cv, wanted: boolean): Minted {
  const { address, counter, capped } = cv;
  const [got, setGot] = useState<{ from: HistoryCounter; qort: number | null; failed: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!wanted || !counter || capped) return;
    const ctl = new AbortController();
    const set = (qort: number | null, failed: boolean) => {
      if (!ctl.signal.aborted) setGot({ from: counter, qort, failed });
    };
    readMinted(address, counter, ctl.signal)
      .then((qort) => set(qort, false))
      .catch(() => set(null, true));
    return () => ctl.abort();
  }, [address, counter, capped, wanted, attempt]);

  const retry = useCallback(() => {
    setGot(null);
    setAttempt((n) => n + 1);
  }, []);
  const mine = got && got.from === counter ? got : null;
  return {
    state: capped ? 'done' : !counter ? 'waiting' : !mine ? 'reading' : mine.failed ? 'failed' : 'done',
    qort: mine?.qort ?? null,
    retry,
  };
}
