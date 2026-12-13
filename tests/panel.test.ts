import { expect, test } from 'vitest';
import { panelSchema, scopeKey } from '../src/main/local-data';
import { defaults } from '../src/shared/panel';
test('layout fechado por rede', () => {
  const p = defaults();
  expect(panelSchema.parse(p)).toEqual(p);
  for (const invalid of [
    { ...p, url: 'x' },
    { ...p, order: [] },
    { ...p, wide: ['mesh', 'mesh'] },
  ])
    expect(panelSchema.safeParse(invalid).success).toBe(false);
  expect(scopeKey('1:a')).toBe(scopeKey('2:a'));
  expect(scopeKey('1:a')).not.toBe(scopeKey('1:b'));
});
