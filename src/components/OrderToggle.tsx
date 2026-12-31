import type { Order } from '../lib/cv/history';

/** Which connections come first. */
export function OrderToggle({ order, onOrder }: { order: Order; onOrder: (order: Order) => void }) {
  return (
    <div className="segmented" role="group" aria-label="Who comes first">
      <button type="button" aria-pressed={order === 'qort'} onClick={() => onOrder('qort')}>
        Most QORT
      </button>
      <button type="button" aria-pressed={order === 'payments'} onClick={() => onOrder('payments')}>
        Most payments
      </button>
    </div>
  );
}
