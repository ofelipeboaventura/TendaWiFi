import { z } from 'zod';
import { categories } from '../shared/devices';

const label = z
  .string()
  .trim()
  .max(63)
  .regex(/^[^\x00-\x1f\x7f]*$/);
export const mac = z.string().regex(/^(?:[A-F0-9]{2}:){5}[A-F0-9]{2}$/);
export const profileSchema = z.strictObject({
  mac,
  alias: label,
  room: label,
  owner: label,
  category: z.enum(categories),
  notes: z.string().trim().max(500),
  favorite: z.boolean(),
  known: z.boolean(),
  goal: z.number().min(0).max(100000),
  alerts: z.boolean(),
});
export const pointSchema = z
  .strictObject({
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    node: z.string().max(128),
    room: label.min(1),
    dbm: z.number().int().min(-120).max(-1).nullable(),
  })
  .refine((p) => !!p.node === (p.dbm === null));
export const mapSchema = z
  .array(z.strictObject({ ...pointSchema.shape, at: z.number().int().nonnegative() }))
  .max(300);
export const imageInput = z.strictObject({
  mac: mac.optional(),
  operation: z.enum(['get', 'choose', 'clear']),
});
export function dimensions(buf: Buffer, jpeg: boolean) {
  if (!jpeg) {
    if (
      buf.length < 24 ||
      buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      buf.toString('ascii', 12, 16) !== 'IHDR'
    )
      return null;
    return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  }
  if (buf[0] !== 255 || buf[1] !== 216) return null;
  let at = 2;
  while (at + 9 < buf.length && buf[at] === 255) {
    const kind = buf[at + 1],
      n = buf.readUInt16BE(at + 2);
    if (n < 2 || kind === 218) return null;
    if ([192, 193, 194].includes(kind)) return [buf.readUInt16BE(at + 7), buf.readUInt16BE(at + 5)];
    at += 2 + n;
  }
  return null;
}
