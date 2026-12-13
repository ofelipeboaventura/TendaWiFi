export const incidents = [
  'Internet indisponível',
  'Sem comunicação local',
  'Instabilidade Mesh',
  'Falha DNS',
  'Qualidade degradada',
  'Coleta interrompida',
  'Reinicialização observada',
] as const;
export interface Incident {
  kind: (typeof incidents)[number];
  start: number;
  end: number;
  resolved: boolean;
}
export interface Diagnosis {
  score: number | null;
  coverage: number;
  missing: string[];
  events: Incident[];
  at: number;
  open: Incident[];
}
