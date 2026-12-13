export const categories = [
  'Outro',
  'Computador',
  'Celular',
  'TV',
  'Console',
  'Câmera',
  'Casa inteligente',
  'Tablet',
] as const;
export type Profile = {
  mac: string;
  alias: string;
  room: string;
  owner: string;
  notes: string;
  favorite: boolean;
  known: boolean;
  category: (typeof categories)[number];
  goal: number;
  alerts: boolean;
};
export type Location = { x: number; y: number; node: string; room: string; dbm: number | null; at: number };
export type LocationInput = Omit<Location, 'at'>;
export function blank(mac: string): Profile {
  return {
    mac,
    alias: '',
    room: '',
    owner: '',
    notes: '',
    favorite: false,
    known: false,
    category: 'Outro',
    goal: 0,
    alerts: false,
  };
}
