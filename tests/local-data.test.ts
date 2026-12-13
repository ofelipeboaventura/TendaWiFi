import { mkdtemp, rmdir, unlink, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { LocalData } from '../src/main/local-data';
import type { MonitoringCollector } from '../src/main/monitoring/collector';
import { defaults } from '../src/shared/panel';
import { blank } from '../src/shared/devices';
const mac = '02:00:00:11:22:33';
test('dados locais separados por controlador, expiração e demonstração efêmera', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tenda-profile-test-'));
  let id = '1:A',
    demo = false;
  const collector = {
    identity: () => id,
    assertIdentity: (i: string) => {
      if (i !== id) throw Error('changed');
    },
    snapshot: () => ({ clients: [{ mac }], demo }),
  } as unknown as MonitoringCollector;
  const local = new LocalData(directory, collector);
  try {
    await local.panel({ ...defaults(), theme: 'light' });
    await local.profiles({ ...blank(mac), alias: 'Relógio' });
    await expect(local.panel({ ...defaults(), wide: ['mesh', 'mesh'] })).rejects.toThrow();
    expect(() => local.profiles(blank('00:00:00:00:00:00'))).toThrow();
    id = '2:B';
    expect(await local.panel()).toEqual(defaults());
    expect(await local.profiles()).toHaveLength(0);
    const stale = local.panel({ ...defaults(), private: true });
    id = '3:A';
    await expect(stale).rejects.toThrow('changed');
    expect((await local.panel()).theme).toBe('light');
    const files = await readdir(directory);
    demo = true;
    id = '4:demo';
    await local.panel({ ...defaults(), collapsed: true });
    expect((await local.panel()).collapsed).toBe(true);
    id = '5:demo';
    expect((await local.panel()).collapsed).toBe(false);
    expect(await readdir(directory)).toEqual(files);
    await expect(local.measure(50)).rejects.toThrow();
  } finally {
    for (const file of await readdir(directory))
      if (/^[a-f0-9]{64}-(panel|profiles)\.json$/.test(file)) await unlink(join(directory, file));
    await rmdir(directory);
  }
});
