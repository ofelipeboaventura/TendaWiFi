import { request } from 'node:https';
import { performance } from 'node:perf_hooks';
import { z } from 'zod';
import { civil } from '../shared/report-time';
import type { Speed, Daily } from '../shared/usage';
import { AppError } from './errors';
export const budget = z.union([z.literal(50), z.literal(250)]);
const hour = z.number().int().min(0).max(23);
export const schedule = z.strictObject({ hour, limit: budget });
export const rules = z.strictObject({
  day: z.number().int().min(1).max(31),
  gb: z.number().min(0).max(1000000),
  quietStart: hour,
  quietEnd: hour,
  muteUntil: z.number().int().nonnegative(),
});
const metric = z.number().nonnegative();
export const speedSchema = z.strictObject({
  at: metric,
  download: metric,
  upload: metric,
  idle: metric,
  jitter: metric,
  loadedDown: metric,
  loadedUp: metric,
  limit: budget,
});
export const notices = z
  .array(z.strictObject({ at: metric, id: z.string().max(180), text: z.string().max(220) }))
  .max(1000);
export function due(daily: Daily, at: number, previous: number) {
  const now = civil(at),
    last = civil(previous);
  return (
    now.hour === daily.hour &&
    now.minute < 5 &&
    at - previous > 300000 &&
    (now.year !== last.year || now.month !== last.month || now.day !== last.day)
  );
}
// Only two fixed Cloudflare measurement routes. No browser session, cookies or redirects.
function measure(direction: 'ping' | 'up' | 'down', size: number, signal: AbortSignal) {
  return new Promise<number>((resolve, reject) => {
    const start = performance.now(),
      up = direction === 'up';
    const req = request(
      {
        hostname: 'speed.cloudflare.com',
        port: 443,
        method: up ? 'POST' : 'GET',
        path: up ? '/__up' : '/__down?bytes=' + size,
        headers: up
          ? { 'Content-Length': size, 'Content-Type': 'application/octet-stream' }
          : { 'Accept-Encoding': 'identity' },
        signal,
      },
      (res) => {
        let bytes = 0;
        res.on('error', reject);
        if (res.statusCode !== 200) {
          res.destroy();
          reject(Error());
          return;
        }
        res.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > (up ? 65536 : size)) res.destroy(Error());
        });
        res.on('end', () => {
          if ((!up && bytes !== size) || !res.complete) reject(Error());
          else resolve(Math.max(0.01, performance.now() - start));
        });
      },
    );
    req.on('error', reject);
    req.setTimeout(12000, () => req.destroy(Error()));
    req.end(up ? Buffer.alloc(size) : undefined);
  });
}
export async function runSpeed(limit: 50 | 250, controller: AbortController): Promise<Speed> {
  const timer = setTimeout(() => controller.abort(), 90000),
    signal = controller.signal;
  const ping = () => measure('ping', 1, signal);
  try {
    await ping();
    const times: number[] = [];
    for (let i = 0; i < 6; i++) times.push(await ping());
    const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
    const load = async (dir: 'up' | 'down') => {
      const size = limit === 50 ? 6000000 : 15000000,
        rounds = limit === 50 ? 4 : 8;
      const ms: number[] = [],
        lag: number[] = [];
      for (let i = 0; i < rounds; i++) {
        const [duration, under] = await Promise.all([measure(dir, size, signal), ping()]);
        ms.push(duration);
        lag.push(under);
      }
      return [(size * 0.008) / mean(ms), mean(lag)];
    };
    const [download, loadedDown] = await load('down'),
      [upload, loadedUp] = await load('up');
    return speedSchema.parse({
      at: Date.now(),
      limit,
      download,
      upload,
      loadedDown,
      loadedUp,
      idle: mean(times),
      jitter: mean(times.slice(1).map((n, i) => Math.abs(n - times[i]))),
    });
  } catch {
    throw new AppError(
      'OFFLINE',
      signal.aborted ? 'Teste cancelado ou tempo esgotado.' : 'Medição incompleta. Serviço indisponível.',
    );
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
