/** Another account on a CV: its name, a link to its CV, and how many payments there were. */
import type { MouseEvent } from 'react';
import { formatAmount, formatCount, plural, shortAddress } from '../format';
import { usePrimaryName } from '../names';
import { hrefOf, navigate, whoFor } from '../router';
import { sideOf, weightOf, type Peer } from './history';

export function usePerson(address: string) {
  const name = usePrimaryName(address) ?? '';
  const route = { page: 'cv', who: whoFor(name, address) } as const;
  return {
    name,
    shown: name || shortAddress(address),
    link: {
      href: hrefOf(route),
      onClick: (e: MouseEvent) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(route);
      },
    },
  };
}

/** "12 payments", or both ways: "8 in, 4 out". */
export function peerWords(p: Peer): string {
  return sideOf(p) === 'both' ? `${formatCount(p.received)} in, ${formatCount(p.sent)} out` : plural(p.count, 'payment');
}

/** The QORT that went either way, short enough for the chart: "3,692 QORT". */
export function peerTotal(p: Peer): string {
  const total = weightOf(p, 'qort');
  return total ? `${total < 100 ? formatAmount(total) : formatCount(Math.round(total))} QORT` : 'no QORT';
}

/** The QORT that went each way there was a payment; null until it is known. */
export function peerQort(p: Peer): { way: 'received' | 'sent'; amount: string }[] | null {
  if (!p.qort) return null;
  const amount = (n: number) => (n ? `${formatAmount(n)} QORT` : 'no QORT');
  return [
    ...(p.received ? [{ way: 'received' as const, amount: amount(p.qort.in) }] : []),
    ...(p.sent ? [{ way: 'sent' as const, amount: amount(p.qort.out) }] : []),
  ];
}
