import { test, expect } from 'vitest';
import { clientChangeSchema } from '../src/main/service';
import { profileSchema, pointSchema, dimensions } from '../src/main/devices';
import { blank } from '../src/shared/devices';
test('recusa medidas inválidas e perfis manipulados', () => {
  expect(dimensions(Buffer.alloc(42), false)).toBeNull();
  expect(pointSchema.safeParse({ dbm: 20, x: 15, y: 50, node: '', room: 'A' }).success).toBe(false);
  expect(profileSchema.safeParse({ ...blank('AA:BB:CC:11:22:33'), admin: true }).success).toBe(false);
});
test('conversão de Mbps com limites no processo principal', () => {
  const input = { mac: '02:00:00:00:50:10', nodeId: 'a', uploadMbps: 4 };
  expect(clientChangeSchema.parse(input).uploadLimit).toBe(500);
  expect(clientChangeSchema.safeParse({ ...input, uploadMbps: 0.4 }).success).toBe(false);
  expect(clientChangeSchema.safeParse({ ...input, uploadLimit: 8 }).success).toBe(false);
});
