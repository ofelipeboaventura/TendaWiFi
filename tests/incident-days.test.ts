import { expect, it } from 'vitest';
import { incidentMonth, overlaps } from '../src/shared/incident-days';
import { localTime } from '../src/shared/report-time';
import { incidents } from '../src/shared/diagnosis';
const mid = localTime(2024, 3, 1);
const event = (start: number, end: number) => ({ start, end, kind: incidents[0], resolved: true });
it('counts a crossing once on each observed day, including leap day in Bahia', () => {
  const events = [event(mid - 100, mid + 5000), event(mid - 150, mid), event(mid, mid)];
  const march = incidentMonth(events, mid - 500, mid + 5010);
  expect(march.cells[0].count).toBe(2);
  expect(march.cells[1].count).toBeNull();
  expect(march.next).toBeNull();
  const feb = incidentMonth(events, mid - 500, mid + 5010, march.previous!);
  expect(feb.cells).toHaveLength(29);
  expect(feb.cells.at(-1)?.count).toBe(2);
  expect(feb.previous).toBeNull();
  expect(feb.next).toBe(mid);
  expect(feb.offset).toBe(4);
});
it('uses half-open intervals for CSV, calendar and report', () => {
  expect(overlaps(event(mid - 5, mid), mid, mid + 10)).toBe(false);
  expect(overlaps(event(mid, mid), mid, mid + 10)).toBe(true);
  expect(overlaps(event(mid + 10, mid + 20), mid, mid + 10)).toBe(false);
  expect(overlaps(event(mid - 5, mid + 20), mid, mid + 10)).toBe(true);
});
it('distinguishes dates outside a custom filter from empty dates and clamps month changes', () => {
  const month = incidentMonth([], mid + 500, mid + 3600000, mid - 1000);
  expect(month.cells[0]).toMatchObject({ count: 0, left: mid + 500, right: mid + 3600000 });
  expect(month.cells[1].count).toBeNull();
  expect(month.offset).toBe(5);
});
