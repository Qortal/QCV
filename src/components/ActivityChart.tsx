import { useState } from 'react';
import { cx } from '../lib/cx';
import { formatCount, formatMonth, plural } from '../lib/format';
import type { History } from '../lib/cv/history';
import { periodsOf } from '../lib/cv/profile';

const UTC_MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
const EACH = { month: 'a month', quarter: 'a quarter', year: 'a year' } as const;

type Unit = keyof typeof EACH;

/** "Mar 2024", "Jan – Mar 2024", "2024". */
function periodName(unit: Unit, start: number, end: number): string {
  const year = new Date(start).getUTCFullYear();
  if (unit === 'year') return String(year);
  const first = UTC_MONTH.format(start);
  return unit === 'month' ? `${first} ${year}` : `${first} – ${UTC_MONTH.format(end - 1)} ${year}`;
}

/** What the account did over time: one column of transactions for each month, quarter or year. */
export function ActivityChart({ history, name }: { history: History; name: string }) {
  const [at, setAt] = useState<number | null>(null);
  const { unit, periods } = periodsOf(history);
  const most = Math.max(...periods.map((p) => p.count));
  const peak = periods.findIndex((p) => p.count === most);
  const n = periods.length;
  // A year's label sits where the year starts; the ones that would touch are skipped.
  const years: { year: number; left: number }[] = [];
  periods.forEach((p, i) => {
    const year = new Date(p.start).getUTCFullYear();
    const left = (i / n) * 100;
    if (years.at(-1)?.year === year) return;
    const before = years.at(-1);
    if (before && left - before.left < 13) {
      // The first year may be a month or two long: the next one is the better label.
      if (years.length === 1) years[0] = { year, left };
      return;
    }
    if (left <= 94) years.push({ year, left });
  });
  const shown = at === null ? undefined : periods[at];
  const middle = at === null ? 0 : ((at + 0.5) / n) * 100;

  return (
    <>
      <p className="chart-title">Transactions {EACH[unit]}</p>
      <div className="chart" onPointerLeave={() => setAt(null)}>
        <div
          className="chart-plot"
          role="img"
          aria-label={`${name}'s transactions ${EACH[unit]}, ${formatMonth(periods[0]!.start)} to now. The most: ${formatCount(most)} in ${periodName(unit, periods[peak]!.start, periods[peak]!.end)}.`}
        >
          {periods.map((p, i) => (
            <div
              key={p.start}
              className={cx('chart-slot', i < 2 && 'is-first', i > n - 3 && n > 4 && 'is-last')}
              onPointerEnter={() => setAt(i)}
            >
              {p.count ? (
                <div className="chart-bar" style={{ '--h': `max(2px, ${(p.count / most) * 100}%)` } as React.CSSProperties}>
                  {i === peak ? <span className="chart-peak">{formatCount(p.count)}</span> : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
        <div className="chart-axis" aria-hidden>
          {years.map((y) => (
            <span key={y.year} style={{ left: `${y.left}%` }}>
              {y.year}
            </span>
          ))}
        </div>
        {shown ? (
          <div
            className="chart-tip"
            aria-hidden
            style={{ left: `${middle}%`, translate: middle < 20 ? '0 0' : middle > 80 ? '-100% 0' : '-50% 0' }}
          >
            <strong>{plural(shown.count, 'transaction')}</strong>
            {periodName(unit, shown.start, shown.end)}
          </div>
        ) : null}
        <table className="visually-hidden">
          <caption>Transactions {EACH[unit]}</caption>
          <tbody>
            {periods
              .filter((p) => p.count > 0)
              .map((p) => (
                <tr key={p.start}>
                  <th scope="row">{periodName(unit, p.start, p.end)}</th>
                  <td>{formatCount(p.count)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
