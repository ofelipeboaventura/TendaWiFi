import { expect, test } from 'vitest';
import { cycle, initialRules, silent } from '../src/shared/usage';
import { due, rules } from '../src/main/speed';
import { localTime } from '../src/shared/report-time';
test('ciclo no último dia e ano bissexto', () => {
  expect(cycle(localTime(2024, 3, 10), 31)).toEqual({
    from: localTime(2024, 2, 29),
    end: localTime(2024, 3, 31),
  });
  expect(cycle(localTime(2026, 1, 1), 29).from).toBe(localTime(2025, 12, 29));
});
test('horário silencioso e teste diário deduplicado', () => {
  const at = localTime(2026, 2, 3, 23);
  expect(silent({ ...initialRules, quietStart: 22, quietEnd: 7 }, at)).toBe(true);
  expect(due({ limit: 50, hour: 23 }, at, at - 3600000)).toBe(false);
  expect(due({ limit: 50, hour: 23 }, at, 0)).toBe(true);
  expect(rules.safeParse({ ...initialRules, url: 'x' }).success).toBe(false);
});
