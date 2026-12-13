import { scrypt, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { AppError } from './errors';
export interface Protection {
  passphrase: string;
  model: string;
  firmware: string;
}
const magic = Buffer.from('TENDA01\0');
function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 32, { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}
const aad = (p: Protection) => Buffer.from(JSON.stringify([p.model, p.firmware]));
export async function protect(data: Buffer, p: Protection) {
  const salt = randomBytes(16),
    iv = randomBytes(12),
    key = await derive(p.passphrase, salt);
  try {
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(aad(p));
    const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
    return Buffer.concat([magic, salt, iv, cipher.getAuthTag(), encrypted]);
  } finally {
    key.fill(0);
  }
}
export async function recover(data: Buffer, p: Protection) {
  const invalid = new AppError('VALIDATION', 'Backup incompatível, senha incorreta ou arquivo alterado.');
  if (data.length < 84 || !data.subarray(0, 8).equals(magic)) throw invalid;
  const key = await derive(p.passphrase, data.subarray(8, 24));
  let plain: Buffer | undefined;
  try {
    const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(24, 36));
    cipher.setAAD(aad(p));
    cipher.setAuthTag(data.subarray(36, 52));
    plain = cipher.update(data.subarray(52));
    cipher.final();
    return plain;
  } catch {
    plain?.fill(0);
    throw invalid;
  } finally {
    key.fill(0);
  }
}
