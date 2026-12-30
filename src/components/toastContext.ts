import { createContext, useContext } from 'react';

export type Tone = 'info' | 'error';

export const ToastContext = createContext<(text: string, tone?: Tone) => void>(() => undefined);

export function useToast() {
  return useContext(ToastContext);
}
