import { expect, test } from 'vitest';
import { decimal, networkStatus } from '../src/shared/network-status';
import type { MonitoringState } from '../src/shared/monitoring';
const source = {
  status: 'collecting',
  sampledAt: 1000,
  nodes: [{ online: true }, { online: false }],
  overview: { internet: true },
  settings: { pollIntervalMs: 1000 },
} as MonitoringState;
test('Mesh parcial nunca fica verde', () => {
  expect(networkStatus(source, 1100).status).toBe('1 nó offline');
  expect(decimal(1.1)).toBe('1,10');
});
test('atualidade depende da coleta', () => {
  expect(networkStatus(source, 6000).live).toBe(false);
  expect(networkStatus({ ...source, status: 'paused' }, 1001).live).toBe(false);
  expect(networkStatus(null, 6000).tone).toBe('muted');
});
