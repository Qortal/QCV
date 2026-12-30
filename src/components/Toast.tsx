import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { cx } from '../lib/cx';
import { ToastContext, type Tone } from './toastContext';

const SHOWN_MS = 5_000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<{ text: string; tone: Tone; id: number } | null>(null);
  const timer = useRef(0);
  const toast = useCallback((text: string, tone: Tone = 'info') => {
    window.clearTimeout(timer.current);
    setMessage((last) => ({ text, tone, id: (last?.id ?? 0) + 1 }));
    timer.current = window.setTimeout(() => setMessage(null), SHOWN_MS);
  }, []);
  const value = useMemo(() => toast, [toast]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div role="status" aria-live="polite">
        {message ? (
          <div key={message.id} className={cx('toast', message.tone === 'error' && 'is-error')}>
            {message.text}
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}
