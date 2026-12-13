import { expect, test } from 'vitest';
import { verifiedController, networkChange, preset } from '../src/main/networks';
import { qrEscape } from '../src/shared/networks';
test('não vincula perfis pelo endereço de rede', () => {
  expect(() => verifiedController([{ id: '192.168.0.1', primary: true }])).toThrow();
  expect(() =>
    verifiedController([
      { id: 'node1', primary: true },
      { id: 'node2', primary: true },
    ]),
  ).toThrow();
  expect(verifiedController([{ id: 'ABCD1234', primary: true }])).toBe('ABCD1234');
  expect(networkChange.safeParse({ op: 'save', name: 'Casa', host: '10.0.0.2' }).success).toBe(false);
});
test('predefinições são fechadas e QR trata separadores', () => {
  expect(preset.safeParse({ name: 'Casa', led: 'enable', password: 'x' }).success).toBe(false);
  expect(qrEscape('a;b:c')).toBe('a\\;b\\:c');
});
