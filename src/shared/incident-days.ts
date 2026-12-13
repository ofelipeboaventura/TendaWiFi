import type { Incident } from './diagnosis';
import { civil, localTime } from './report-time';

// Adjacent ranges share a boundary. An instantaneous observation belongs only to its start day.
export function overlaps(e: Incident, from: number, to: number) {
  return e.start < to && (e.end > from || (e.start === e.end && e.start === from));
}

export function incidentMonth(events: Incident[], from: number, to: number, selected?: number) {
  const p = civil(Math.max(from, Math.min(to - 1, selected ?? to - 1)));
  const start = localTime(p.year, p.month, 1),
    next = localTime(p.year, p.month + 1, 1);
  const cells = [];
  let dayStart = start;
  for (let day = 1; dayStart < next && day <= 31; day++) {
    const dayEnd = localTime(p.year, p.month, day + 1);
    const left = Math.max(dayStart, from),
      right = Math.min(dayEnd, to);
    const count = left >= right ? null : events.reduce((n, e) => n + Number(overlaps(e, left, right)), 0);
    cells.push({ day, at: dayStart, left, right, count });
    dayStart = dayEnd;
  }
  return {
    start,
    offset: new Date(Date.UTC(p.year, p.month - 1, 1)).getUTCDay(),
    cells,
    previous: start > from ? start - 1 : null,
    next: next < to ? next : null,
  };
}
