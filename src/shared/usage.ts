import { civil, localTime } from './report-time';
export function cycle(at: number, day: number) {
  const p = civil(at);
  const date = (m: number) =>
    localTime(p.year, m, Math.min(day, new Date(Date.UTC(p.year, m, 0)).getUTCDate()));
  const month = at < date(p.month) ? p.month - 1 : p.month;
  return { from: date(month), end: date(month + 1) };
}
export type Speed = {
  at: number;
  download: number;
  upload: number;
  idle: number;
  jitter: number;
  loadedDown: number;
  loadedUp: number;
  limit: 50 | 250;
};
export type Rules = { day: number; gb: number; quietStart: number; quietEnd: number; muteUntil: number };
export const initialRules: Rules = { day: 1, gb: 0, quietStart: 0, quietEnd: 0, muteUntil: 0 };
export interface Daily {
  hour: number;
  limit: 50 | 250;
}
export interface Inbox {
  rules: Rules;
  read: string[];
  speeds: Speed[];
  daily: Daily | null;
  running: boolean;
  alerts: { id: string; at: number; text: string }[];
}
export function silent(r: Rules, at: number) {
  const h = civil(at).hour,
    a = r.quietStart,
    b = r.quietEnd;
  return r.muteUntil > at || (a <= b ? h >= a && h < b : h >= a || h < b);
}
