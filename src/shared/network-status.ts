import type { MonitoringState } from './monitoring';
export function networkStatus(state: MonitoringState | null, now: number) {
  const at = state?.sampledAt,
    lost = state?.nodes.filter((n) => !n.online).length ?? 0;
  const live =
    !!at &&
    state?.status === 'collecting' &&
    now >= at &&
    now - at <= Math.max(3500, 1.5 * state.settings.pollIntervalMs);
  const label =
    state?.status === 'paused'
      ? 'Coleta pausada'
      : state?.status === 'offline'
        ? 'Sem comunicação'
        : !at
          ? 'Aguardando amostras'
          : !live
            ? 'Dados desatualizados'
            : 'Ao vivo';
  const status = !live
    ? label
    : !state?.overview?.internet
      ? 'Sem Internet'
      : lost
        ? lost + ' ' + (lost === 1 ? 'nó offline' : 'nós offline')
        : !state.nodes.length
          ? 'Aguardando topologia'
          : 'Rede saudável';
  const tone = !live
    ? state?.status === 'offline'
      ? 'red'
      : 'muted'
    : !state?.overview?.internet
      ? 'red'
      : lost
        ? 'orange'
        : state.nodes.length
          ? 'green'
          : 'muted';
  return { live, label, status, tone, at, lost };
}
export const clock = (value: number) => new Date(value).toLocaleTimeString('pt-BR');
export const decimal = (value: number, digits = 2) =>
  value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
