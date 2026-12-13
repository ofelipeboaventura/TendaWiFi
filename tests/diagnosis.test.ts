import { expect, test } from 'vitest';
import { Observer } from '../src/main/diagnosis';
import { defaultMonitorSettings, type MonitoringState } from '../src/shared/monitoring';
const sample = (at: number, internet = true) =>
  ({
    status: 'collecting',
    sampledAt: at,
    settings: defaultMonitorSettings,
    overview: { internet, uptime: at / 1000 },
    quality: [{}, { lastAt: at, lastLatency: 10, loss: 0 }],
    nodes: [{ online: true }],
    resources: [],
  }) as unknown as MonitoringState;
test('confirma três leituras e encerra na segunda recuperação', () => {
  const o = new Observer();
  for (let t = 1000; t <= 3000; t += 1000) o.observe(sample(t, false), t);
  expect(o.report([], 3000).open[0].start).toBe(1000);
  expect(o.observe(sample(4000), 4000)).toEqual([]);
  expect(o.observe(sample(5000), 5000)[0].end).toBe(4000);
  expect(o.report([], 5000).score).toBeNull();
});
test('cobertura mínima, pausa e lacunas', () => {
  const o = new Observer();
  for (let t = 1000; t <= 900000; t += 1000) o.observe(sample(t), t);
  expect(o.report([], 900000).score).toBe(100);
  expect(o.observe(sample(999000), 999000)[0].kind).toBe('Coleta interrompida');
  expect(o.report([], 999000).score).toBeNull();
});
