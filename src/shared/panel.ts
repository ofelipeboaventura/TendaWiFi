export const cards = [
  'traffic',
  'mesh',
  'top',
  'events',
  'usage',
  'resources',
  'dns',
  'uptime',
  'wifi',
  'links',
] as const;
export type CardId = (typeof cards)[number];
export interface Panel {
  theme: 'dark' | 'light' | 'auto';
  compact: boolean;
  collapsed: boolean;
  private: boolean;
  order: CardId[];
  hidden: CardId[];
  wide: CardId[];
}
export const defaults = (): Panel => ({
  theme: 'dark',
  compact: false,
  collapsed: false,
  private: false,
  order: [...cards],
  hidden: [],
  wide: [],
});
