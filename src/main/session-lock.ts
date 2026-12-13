import { safeStorage, app } from 'electron';
import { readFile, writeFile, rename, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes, createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from './errors';
import { validateRouterHost } from './router/transport';
const stored = z.strictObject({ host: z.string().max(15), password: z.string().min(1).max(63) });
const file = () => join(app.getPath('userData'), 'windows-credential.bin');
export class SessionLock {
  private key = randomBytes(32);
  private tag: Buffer | null = null;
  private failures: number[] = [];
  minutes = 0;
  private digest(p: string) {
    return createHmac('sha256', this.key).update(p).digest();
  }
  reset() {
    this.tag?.fill(0);
    this.key.fill(0);
    this.key = randomBytes(32);
    this.tag = null;
    this.minutes = 0;
  }
  begin(secret: string) {
    this.reset();
    this.tag = this.digest(secret);
  }
  verify(secret?: string) {
    const at = Date.now();
    this.failures = this.failures.filter((t) => at - t < 60000);
    if (this.failures.length >= 4)
      throw new AppError('LOCKED', 'Aguarde um minuto para verificar novamente.');
    if (!this.tag || !secret || !timingSafeEqual(this.tag, this.digest(secret))) {
      this.failures.push(at);
      throw new AppError('FORBIDDEN', 'Confirme a senha usada nesta sessão.');
    }
  }
  async save(input?: z.infer<typeof stored>) {
    if (input && !safeStorage.isEncryptionAvailable())
      throw new AppError('UNSUPPORTED', 'Proteção do Windows indisponível.');
    const next = file() + '.' + randomUUID();
    const value = input
      ? safeStorage.encryptString(JSON.stringify(stored.parse(input)))
      : Buffer.from('disabled');
    if (input) stored.parse(JSON.parse(safeStorage.decryptString(value)));
    await writeFile(next, value, { mode: 0o600, flag: 'wx', flush: true });
    await rename(next, file());
  }
  async load() {
    try {
      if ((await stat(file())).size > 16384) throw Error();
      const encrypted = await readFile(file());
      if (encrypted.equals(Buffer.from('disabled'))) return null;
      const config = stored.parse(JSON.parse(safeStorage.decryptString(encrypted)));
      validateRouterHost(config.host);
      return config;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw new AppError('LOCKED', 'Cofre indisponível. Entre manualmente.');
    }
  }
}
