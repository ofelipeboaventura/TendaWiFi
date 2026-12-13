export type Network = { key: string; host: string; name: string; last: number; model: string };
export interface Preset {
  name: string;
  led?: 'enable' | 'disabled';
  guests?: boolean;
  limit?: number;
  meshButton?: boolean;
}
export const qrEscape = (s: string) => s.replace(/[\\;,:"]/g, (x) => '\\' + x);
