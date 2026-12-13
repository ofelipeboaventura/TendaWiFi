import { test, expect } from 'vitest';
import { protect, recover } from '../src/main/protected-backup';
test('backup autenticado e vinculado ao firmware', async () => {
  const p = { passphrase: 'amostra-de-teste', model: 'RX27', firmware: '1' };
  const bytes = Buffer.alloc(128, 32),
    blob = await protect(bytes, p);
  expect(await recover(blob, p)).toEqual(bytes);
  await expect(recover(blob, { ...p, passphrase: 'diferente' })).rejects.toThrow();
  await expect(recover(blob, { ...p, firmware: '2' })).rejects.toThrow();
  blob[52] ^= 1;
  await expect(recover(blob, p)).rejects.toThrow();
});
