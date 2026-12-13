import { z } from 'zod';
import { validateRouterHost } from './router/transport';
import { AppError } from './errors';
import { isIP } from 'node:net';
const name = z
  .string()
  .trim()
  .min(1)
  .max(50)
  .regex(/^[^\x00-\x1f\x7f]+$/);
export const key = z.string().regex(/^[a-f0-9]{64}$/);
export const network = z.strictObject({
  key,
  host: z.string().refine((v) => {
    try {
      return validateRouterHost(v) === v;
    } catch {
      return false;
    }
  }),
  name,
  last: z.number().int().positive(),
  model: z.string().max(80),
});
export const preset = z
  .strictObject({
    name,
    led: z.enum(['enable', 'disabled']).optional(),
    guests: z.boolean().optional(),
    limit: z.number().int().min(0).max(1000).optional(),
    meshButton: z.boolean().optional(),
  })
  .refine(
    (p) =>
      p.led !== undefined || p.guests !== undefined || p.limit !== undefined || p.meshButton !== undefined,
  );
export const networkChange = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('save'), name }),
  z.strictObject({ op: z.literal('remove'), key }),
]);
export function verifiedController(nodes: { id: string; primary: boolean }[]) {
  const roots = nodes.filter((n) => n.primary);
  const id = roots[0]?.id;
  if (
    roots.length !== 1 ||
    !id ||
    isIP(id) ||
    !/^[A-Za-z0-9:_-]{4,128}$/.test(id) ||
    /^(?:unknown|none|null|undefined|0+)$/i.test(id)
  )
    throw new AppError('UNSUPPORTED', 'Controlador sem identificação estável. Histórico isolado.');
  return id;
}
