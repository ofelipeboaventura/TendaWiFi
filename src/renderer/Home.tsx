import { Score } from './Diagnosis';
import { useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Users,
  Activity,
  Network,
  ChevronRight,
  Globe2,
  Clock3,
  Settings2,
  Maximize2,
  Cpu,
  Wifi,
  BarChart3,
  Bell,
  Star,
} from 'lucide-react';
import { Badge, CardTitle, Modal, Topology, formatRate } from './components';
import { MonitorChart } from './monitoring/MonitorChart';
import { useMonitoringHistory } from './monitoring/store';
import { useObservation } from './monitoring/observations';
import { byteLabel, basisLabel } from './monitoring/Consumption';
import { volumeBytes } from '../shared/observability';
import type { MonitoringPeriod, MonitoringState } from '../shared/monitoring';
import type { ClientDevice, MeshNode } from '../shared/types';
import { clock, decimal, networkStatus } from '../shared/network-status';
import { defaults, type CardId, type Panel } from '../shared/panel';
import type { Page } from './App';
export const names: Record<CardId, string> = {
  traffic: 'Tráfego da Internet',
  mesh: 'Topologia Mesh',
  top: 'Maior tráfego agora',
  events: 'Eventos recentes',
  usage: 'Consumo mensal',
  resources: 'Recursos do roteador',
  dns: 'Tempo de resposta DNS',
  uptime: 'Disponibilidade observada',
  wifi: 'Redes Wi-Fi',
  links: 'Atalhos',
};
export type Settings = { panel: Panel; save: (next: Panel) => void };
export function Personalize({ panel, save }: Settings) {
  const move = (i: number, d: number) => {
    const order = [...panel.order];
    order.splice(i + d, 0, ...order.splice(i, 1));
    save({ ...panel, order });
  };
  const toggle = (k: 'wide' | 'hidden', id: CardId) =>
    save({ ...panel, [k]: panel[k].includes(id) ? panel[k].filter((x) => x !== id) : [...panel[k], id] });
  return (
    <section className="card sheet">
      <h2>Aparência e painel</h2>
      <div className="tools">
        <label>
          Tema{' '}
          <select
            value={panel.theme}
            onChange={(e) => save({ ...panel, theme: e.target.value as Panel['theme'] })}
          >
            <option value="dark">Escuro</option>
            <option value="light">Claro</option>
            <option value="auto">Sistema</option>
          </select>
        </label>
        {(['compact', 'collapsed', 'private'] as const).map((k, i) => (
          <label key={k}>
            <input type="checkbox" checked={panel[k]} onChange={() => save({ ...panel, [k]: !panel[k] })} />
            {['Compacto', 'Recolher menu', 'Privacidade'][i]}
          </label>
        ))}
      </div>
      {panel.order.map((id, i) => (
        <div key={id} className="line">
          <label>
            <input
              type="checkbox"
              checked={!panel.hidden.includes(id)}
              onChange={() => toggle('hidden', id)}
            />
            {names[id]}
          </label>
          <div className="tools">
            <button className="btn secondary small" onClick={() => toggle('wide', id)}>
              {panel.wide.includes(id) ? 'Largura total' : 'Meia largura'}
            </button>
            {[-1, 1].map((d) => (
              <button
                key={d}
                className="btn secondary small"
                aria-label={(d === 1 ? 'Descer ' : 'Subir ') + names[id]}
                disabled={!panel.order[i + d]}
                onClick={() => move(i, d)}
              >
                {d === 1 ? '↓' : '↑'}
              </button>
            ))}
          </div>
        </div>
      ))}
      <button className="btn secondary" onClick={() => save({ ...defaults(), private: panel.private })}>
        Restaurar painel
      </button>
    </section>
  );
}
function Spark({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return (
    <svg aria-hidden="true" viewBox="0 0 100 22" preserveAspectRatio="none" className="spark">
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
        points={values
          .map((v, i) => [(i * 100) / Math.max(1, values.length - 1), 21 - (19 * v) / max].join(','))
          .join(' ')}
      />
    </svg>
  );
}
export function Home({
  state: s,
  onPage: go,
  onNode,
  onClient,
  panel,
  health,
}: {
  state: MonitoringState;
  onPage: (p: Page) => void;
  onNode: (n: MeshNode) => void;
  onClient: (c: ClientDevice) => void;
  panel: Panel;
  health: ReturnType<typeof networkStatus>;
}) {
  const [period, periodTo] = useState<MonitoringPeriod>('5m'),
    [zoom, setZoom] = useState(false);
  const history = useMonitoringHistory({ period }),
    { report } = useObservation({ range: 'month' }),
    o = s.overview!;
  const active = s.clients
    .filter((c) => c.online)
    .sort((a, b) => b.upload + b.download - a.download - a.upload);
  const down = formatRate(o.download),
    up = formatRate(o.upload),
    latency = s.quality.find((q) => q.target === '1.1.1.1');
  const points = history?.points ?? [],
    resource = s.resources.find((r) => r.current);
  const [selection, select] = useState<{ from: number; to: number }>();
  const visible = selection ? points.filter((p) => p.at >= selection.from && p.at <= selection.to) : points;
  const chart = (
    <>
      <div className="tools">
        {(['1m', '5m', '15m', '1h', '24h', '7d', '30d'] as const).map((p) => (
          <button
            key={p}
            className="chip"
            aria-pressed={period === p}
            onClick={() => {
              periodTo(p);
              select(undefined);
            }}
          >
            {p}
          </button>
        ))}
        <button className="icon-button" aria-label="Expandir gráfico" onClick={() => setZoom(true)}>
          <Maximize2 size={16} />
        </button>
      </div>
      {points.length < 2 && <p>Aguardando amostras…</p>}
      <MonitorChart
        sync={zoom ? 'detail' : 'home'}
        window={selection}
        events={history?.events}
        period={period}
        live={health.live}
        points={points}
      />
      <div className="line">
        <span className="orange-text">↓ Download</span>
        <span className="blue-text">↑ Upload</span>
        <span>{decimal(history?.summary.coverage ?? 0, 1)}% de cobertura</span>
      </div>
    </>
  );
  const rows = (items: [string, ReactNode][]) =>
    items.map(([name, value], i) => (
      <div key={i} className="line">
        <span>{name}</span>
        <b>{value}</b>
      </div>
    ));
  const blocks: Record<CardId, [ReactNode, ReactNode, Page]> = {
    traffic: [<Activity />, chart, 'monitoring'],
    mesh: [<Network />, <Topology nodes={s.nodes} onSelect={onNode} />, 'mesh'],
    top: [
      <BarChart3 />,
      active.slice(0, 5).map((c) => {
        const v = formatRate(c.upload + c.download);
        return (
          <button className="line" key={c.id} onClick={() => onClient(c)}>
            <span className="personal">{c.name || c.mac}</span>
            <b>
              {v.number} {v.unit}
            </b>
          </button>
        );
      }),
      'clients',
    ],
    events: [
      <Bell />,
      s.recentEvents.length ? (
        s.recentEvents.slice(0, 5).map((e) => (
          <div className="line" key={e.id}>
            <span className="personal">{e.message}</span>
            <time>{clock(e.at)}</time>
          </div>
        ))
      ) : (
        <p>Nenhum evento recente.</p>
      ),
      'monitoring',
    ],
    usage: [
      <BarChart3 />,
      report
        ? rows([
            ['Total', report.totals.basis === 'unavailable' ? '—' : byteLabel(volumeBytes(report.totals))],
            ['Origem', basisLabel(report.totals)],
            ['Cobertura', decimal(report.coverage, 1) + '%'],
            [
              'Variação anterior',
              report.comparison?.percent == null ? '—' : decimal(report.comparison.percent) + '%',
            ],
          ])
        : 'Aguardando dados',
      'monitoring',
    ],
    resources: [
      <Cpu />,
      rows([
        ['CPU', resource?.cpu == null ? '—' : resource.cpu + '%'],
        ['Memória', resource?.memory == null ? '—' : resource.memory + '%'],
        ['Diagnóstico', resource?.sampledAt ? clock(resource.sampledAt) : 'Aguardando'],
      ]),
      'monitoring',
    ],
    dns: [
      <Globe2 />,
      s.extraQuality?.length
        ? rows(
            s.extraQuality
              .filter((q) => q.kind === 'dns')
              .slice(-2)
              .map((q) => [q.target, q.latency === null ? '—' : decimal(q.latency) + ' ms']),
          )
        : 'Aguardando sondas',
      'monitoring',
    ],
    uptime: [
      <Clock3 />,
      rows([
        ['Período', period],
        [
          'Internet',
          history?.summary.availability == null ? '—' : decimal(history.summary.availability) + '%',
        ],
        ['Nós disponíveis', s.nodes.filter((n) => n.online).length + ' / ' + s.nodes.length],
      ]),
      'monitoring',
    ],
    wifi: [
      <Wifi />,
      rows(
        ['2,4 GHz', '5 GHz', '6 GHz'].map((x, i) => [
          x,
          <span className="personal">{o.wifiNames[i] || '—'}</span>,
        ]),
      ),
      'wifi',
    ],
    links: [
      <Star />,
      <div className="tools">
        {(['wifi', 'clients', 'maintenance', 'network'] as const).map((k, i) => (
          <button className="btn secondary small" key={k} onClick={() => go(k)}>
            {['Wi-Fi', 'Dispositivos', 'Manutenção', 'Internet'][i]}
          </button>
        ))}
      </div>,
      'settings',
    ],
  };
  return (
    <div className="home">
      <section className={'network-health ' + health.tone}>
        <Score s={s} />
        <div>
          <strong>{health.status}</strong>
          <span>{health.at ? 'Última leitura às ' + clock(health.at) : health.label}</span>
        </div>
        <Badge tone={health.tone}>{health.label}</Badge>
        <button className="btn secondary small" onClick={() => go('diagnose')}>
          Diagnosticar
        </button>
        <button className="icon-button" aria-label="Personalizar painel" onClick={() => go('settings')}>
          <Settings2 size={18} />
        </button>
      </section>
      <div className="metrics-grid">
        {(
          [
            [
              <ArrowDown />,
              'Download',
              down.number,
              down.unit,
              'orange',
              points.map((p) => p.download),
              'monitoring',
            ],
            [<ArrowUp />, 'Upload', up.number, up.unit, 'blue', points.map((p) => p.upload), 'monitoring'],
            [
              <Activity />,
              'Latência externa',
              latency?.lastLatency == null ? '—' : decimal(latency.lastLatency, 1),
              'ms',
              'green',
              history?.chart?.latency.flatMap((p) => (p.value == null ? [] : [p.value])) ?? [],
              'monitoring',
            ],
            [
              <Users />,
              'Dispositivos',
              active.length,
              active.filter((c) => c.guest).length +
                (active.filter((c) => c.guest).length === 1 ? ' visitante' : ' visitantes'),
              'purple',
              [],
              'clients',
            ],
          ] as const
        ).map(([icon, label, value, unit, tone, values, page]) => (
          <button className={'card metric-card ' + tone} key={label} onClick={() => go(page)}>
            <div className="metric-top">
              <span className={'metric-icon ' + tone}>{icon}</span>
              {label}
            </div>
            <div className="metric-number">
              {value}
              <small>{unit}</small>
            </div>
            {values.length > 1 && <Spark values={values.slice(-90)} />}
          </button>
        ))}
      </div>
      <div className="home-grid">
        {panel.order
          .filter((k) => !panel.hidden.includes(k))
          .map((k) => (
            <section key={k} className={'card home-block ' + (panel.wide.includes(k) ? 'span-all' : '')}>
              <CardTitle
                title={names[k]}
                icon={blocks[k][0]}
                action={
                  <button
                    className="icon-button"
                    aria-label={'Abrir ' + names[k]}
                    onClick={() => go(blocks[k][2])}
                  >
                    <ChevronRight size={17} />
                  </button>
                }
              />
              {blocks[k][1]}
            </section>
          ))}
      </div>
      {zoom && (
        <Modal
          wide
          title="Tráfego da Internet"
          onClose={() => {
            setZoom(false);
            select(undefined);
          }}
        >
          <div className="modal-body">
            {chart}
            <div className="tools">
              <button
                className="chip"
                disabled={visible.length < 4}
                onClick={() =>
                  select({ from: visible[Math.floor(visible.length / 2)].at, to: visible.at(-1)!.at })
                }
              >
                Ampliar metade recente
              </button>
              <button className="chip" onClick={() => select(undefined)}>
                Restaurar
              </button>
              <button
                className="chip"
                onClick={() => void window.tenda.exportMonitoring({ period, kind: 'traffic' })}
              >
                CSV do período
              </button>
            </div>
            {visible.length > 1 && (
              <>
                <label>
                  Início do recorte
                  <input
                    type="range"
                    min={0}
                    max={points.length - 2}
                    value={Math.max(0, points.indexOf(visible[0]))}
                    onChange={(e) => select({ from: points[+e.target.value].at, to: points.at(-1)!.at })}
                  />
                </label>
                {(['download', 'upload'] as const).map((k) => {
                  const samples = visible.map((p) => p[k] * 8e-6);
                  return (
                    <p key={k}>
                      {k} · mín. {decimal(Math.min(...samples))} · média{' '}
                      {decimal(samples.reduce((a, b) => a + b, 0) / samples.length)} · máx.{' '}
                      {decimal(Math.max(...samples))} Mbps
                    </p>
                  );
                })}
              </>
            )}
            <h3>Latência · marcadores verticais indicam eventos</h3>
            <MonitorChart
              sync="detail"
              window={selection}
              events={history?.events}
              kind="latency"
              period={period}
              live={health.live}
              latencySamples={history?.chart?.latency}
              points={points}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
