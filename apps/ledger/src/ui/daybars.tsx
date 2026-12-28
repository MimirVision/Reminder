// One number a day as thin columns: the value stands on its column, the day under it. A table says the same to a
// screen reader. For a week or so of days; the charts on Home have axes and hover.
import type { ReactNode } from 'react';
import type { ISODate } from '../lib/dates';
import { formatDayShort, formatWeekdayShort } from '../lib/format';
import { cn } from './cn';

export interface DayBar {
  date: ISODate; value: number;
  /** A second line under the day: time in meetings, a holiday. */
  note?: ReactNode;
  /** Today, or the day to notice. */
  strong?: boolean;
}

export function DayBars({ days, caption, unit, height = 60, quiet }: {
  days: DayBar[]; caption: string; unit: string; height?: number;
  /** Only the strong day in full colour. */
  quiet?: boolean;
}) {
  const max = Math.max(1, ...days.map((d) => d.value));
  return (
    <>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }} aria-hidden>
        {days.map((d) => (
          <div key={d.date} className="min-w-0 text-center">
            <div className="flex flex-col items-center justify-end border-b border-line" style={{ height: height + 20 }}>
              {d.value > 0 && <span className="num mb-1 text-small leading-none font-medium text-ink-2">{d.value}</span>}
              {d.value > 0 && <span className={cn('w-1/2 max-w-7 rounded-t-[4px] bg-(--viz-1)', quiet && !d.strong && 'opacity-45')} style={{ height: Math.max(4, (d.value / max) * height) }} />}
            </div>
            <span className={cn('mt-2 block text-caption', d.strong ? 'font-semibold text-ink' : 'text-ink-3')}>{formatWeekdayShort(d.date)}</span>
            {d.note && <span className="num mt-0.5 block truncate px-0.5 text-micro text-ink-3">{d.note}</span>}
          </div>
        ))}
      </div>
      <div className="sr-only"><table>
        <caption>{caption}</caption>
        <thead><tr><th>Day</th><th>{unit}</th></tr></thead>
        <tbody>{days.map((d) => <tr key={d.date}><td>{formatDayShort(d.date)}</td><td>{d.value}{d.note && <> ({d.note})</>}</td></tr>)}</tbody>
      </table></div>
    </>
  );
}
