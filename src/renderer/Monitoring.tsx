import { memo, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Bell,
  Check,
  CircleAlert,
  Clock3,
  Cpu,
  Database,
  Download,
  Globe2,
  HardDrive,
  Network,
  Pause,
  Play,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  monitoringPeriods,
  type MonitorEvent,
  type MonitoringHistory,
  type MonitoringPeriod,
  type MonitoringState,
  type MonitorPoint,
  type MonitorSettings,
  type QualityMetric,
} from '../shared/monitoring';
import { Badge, CardTitle, Empty, Modal, StatusDot, formatDuration, formatRate } from './components';
import type { Request } from './FeatureEditor';
import './monitoring.css';
import './monitoring/professional.css';
import { Consumption } from './monitoring/Consumption';
import { Reports, Insights } from './monitoring/Reports';
import { OverviewWidgets } from './monitoring/Widgets';
import { WifiMesh, DnsQuality } from './monitoring/WifiMesh';
import { Inventory } from './monitoring/Inventory';
import type { ClientDevice } from '../shared/types';
import { MonitorResources } from './monitoring/Resources';
import { MonitorChart } from './monitoring/MonitorChart';
export { MonitorChart } from './monitoring/MonitorChart';
import { useMonitoringHistory, useMonitoringSelector } from './monitoring/store';
const selectState = (state: MonitoringState | null) => state;
const EMPTY_POINTS: MonitorPoint[] = [];

type Tab =
  | 'reports'
  | 'wifiMesh'
  | 'consumption'
  | 'overview'
  | 'devices'
  | 'quality'
  | 'resources'
  | 'events';
const periods: Record<MonitoringPeriod, string> = {
  '1m': '1 min',
  '5m': '5 min',
  '15m': '15 min',
  '1h': '1 hora',
  '24h': '24 horas',
  '7d': '7 dias',
  '30d': '30 dias',
};
const tabs: { id: Tab; name: string; icon: ReactNode }[] = [
  { id: 'overview', name: 'Visão geral', icon: <Activity size={15} /> },
  { id: 'consumption', name: 'Consumo', icon: <Database size={15} /> },
  { id: 'devices', name: 'Dispositivos', icon: <Users size={15} /> },
  { id: 'quality', name: 'Qualidade', icon: <Globe2 size={15} /> },
  { id: 'wifiMesh', name: 'Wi-Fi/Mesh', icon: <Network size={15} /> },
  { id: 'resources', name: 'Recursos', icon: <Cpu size={15} /> },
  { id: 'reports', name: 'Relatórios', icon: <Database size={15} /> },
  { id: 'events', name: 'Eventos', icon: <Bell size={15} /> },
];
const decimal = (n: number | null | undefined, suffix = '') =>
  n == null || !Number.isFinite(n)
    ? '—'
    : `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${suffix}`;
const rate = (n: number) => {
  const r = formatRate(n);
  return `${r.number} ${r.unit}`;
};
const volume = (s: string | null | undefined) => {
  if (s == null) return 'Indisponível';
  const n = Number(s);
  return n >= 1e12 ? decimal(n / 1e12, ' TB') : n >= 1e9 ? decimal(n / 1e9, ' GB') : decimal(n / 1e6, ' MB');
};
const date = (n: number) =>
  new Date(n).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

export function Monitoring({
  initial = 'overview',
  request,
  onEdit,
}: {
  initial?: Tab;
  request: Request;
  onEdit: (d: ClientDevice) => void;
}) {
  const state = useMonitoringSelector(selectState);
  const [tab, setTab] = useState<Tab>(initial),
    [period, setPeriod] = useState<MonitoringPeriod>('5m'),
    [search, setSearch] = useState(''),
    [selectedMac, setSelectedMac] = useState<string | undefined>(),
    [settingsOpen, setSettingsOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [sort, setSort] = useState('download'),
    [eventCategory, setEventCategory] = useState('all');
  const history = useMonitoringHistory({
    period,
    ...(tab === 'devices' && selectedMac ? { deviceMac: selectedMac } : {}),
  });
  const [, checkFreshness] = useState(0);
  useEffect(() => {
    if (state?.sampledAt == null || state.status !== 'collecting' || document.hidden) return;
    const delay = state.sampledAt + Math.max(3500, 1.5 * state.settings.pollIntervalMs) + 1 - Date.now();
    if (delay <= 0) return;
    const timer = setTimeout(() => checkFreshness((n) => n + 1), delay);
    return () => clearTimeout(timer);
  }, [state?.sampledAt, state?.status]);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const overview = state?.overview,
    summary = history?.summary,
    stale =
      state?.sampledAt == null ||
      Date.now() - state.sampledAt > Math.max(3500, 1.5 * state.settings.pollIntervalMs),
    paused = state?.status === 'paused';
  const eventMap = useMemo(
    () =>
      new Map(
        [...(history?.events ?? []), ...(state?.recentEvents ?? [])]
          .filter(
            (e) =>
              e.at >=
              Date.now() -
                {
                  '1m': 60000,
                  '5m': 300000,
                  '15m': 900000,
                  '1h': 3600000,
                  '24h': 86400000,
                  '7d': 604800000,
                  '30d': 2592000000,
                }[period],
          )
          .map((e) => [e.id, e]),
      ),
    [history?.events, state?.recentEvents, period],
  );
  const events = useMemo(
    () =>
      [...eventMap.values()]
        .sort((a, b) => b.at - a.at)
        .filter(
          (e) =>
            (eventCategory === 'all' || e.category === eventCategory) &&
            `${e.message} ${e.target ?? ''}`
              .toLowerCase()
              .includes(tab === 'events' ? search.toLowerCase() : ''),
        ),
    [eventMap, eventCategory, tab, search],
  );
  const historicalDevices = history?.devices;
  const devices = useMemo(() => {
    const current = new Map((state?.clients ?? []).map((d) => [d.mac, d])),
      past = new Map((historicalDevices ?? []).map((d) => [d.mac, d]));
    return [...new Set([...current.keys(), ...past.keys()])]
      .map((mac) => ({ mac, live: current.get(mac), historic: past.get(mac) }))
      .filter((d) =>
        (
          (d.live?.name ?? d.historic?.name ?? '') +
          ' ' +
          d.mac +
          ' ' +
          (d.live?.ip ?? '') +
          ' ' +
          (d.live?.nodeName ?? '')
        )
          .toLowerCase()
          .includes(search.toLowerCase()),
      )
      .sort((a, b) =>
        sort === 'name'
          ? (a.live?.name ?? a.historic?.name ?? '').localeCompare(b.live?.name ?? b.historic?.name ?? '')
          : sort === 'consumption'
            ? Number(BigInt(b.historic?.downloadBytes ?? '0') - BigInt(a.historic?.downloadBytes ?? '0'))
            : (b.live?.online ? (sort === 'upload' ? b.live.upload : b.live.download) : 0) -
              (a.live?.online ? (sort === 'upload' ? a.live.upload : a.live.download) : 0),
      );
  }, [state?.clients, historicalDevices, search, sort]);
  if (!state)
    return (
      <Empty
        title="Preparando o monitoramento"
        text="As primeiras amostras aparecerão assim que o roteador responder."
      />
    );
  const selected = state.clients.find((d) => d.mac === selectedMac),
    selectedHistoric = historicalDevices?.find((d) => d.mac === selectedMac);
  const pause = async () => {
    setBusy(true);
    try {
      await request(window.tenda.monitoringPause({ paused: !paused }));
    } catch {
      /* central notification */
    } finally {
      setBusy(false);
    }
  };
  const exportData = async () => {
    setBusy(true);
    try {
      await request(
        window.tenda.exportMonitoring({
          period,
          kind:
            tab === 'events'
              ? 'events'
              : tab === 'devices'
                ? 'devices'
                : tab === 'quality'
                  ? 'quality'
                  : tab === 'resources'
                    ? 'resources'
                    : 'traffic',
          ...(tab === 'devices' && selectedMac ? { deviceMac: selectedMac } : {}),
        }),
      );
    } catch {
      /* central notification */
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="monitoring-page">
      <section className="monitor-toolbar">
        <div className="monitor-status">
          <span className={`monitor-live ${stale || paused ? 'muted' : ''}`}>
            <StatusDot online={!stale && !paused} />
            {paused ? 'Coleta pausada' : stale ? 'Dados desatualizados' : 'Monitoramento ativo'}
          </span>
          <span>Coleta local · agregados de até 24 meses</span>
        </div>
        <div className="monitor-controls">
          <select
            aria-label="Período de monitoramento"
            value={period}
            onChange={(e) => setPeriod(e.target.value as MonitoringPeriod)}
          >
            {monitoringPeriods.map((p) => (
              <option key={p} value={p}>
                {periods[p]}
              </option>
            ))}
          </select>
          <button className="btn secondary small" disabled={busy} onClick={() => void pause()}>
            {paused ? <Play size={14} /> : <Pause size={14} />}
            {paused ? 'Retomar' : 'Pausar'}
          </button>
          <button
            className="btn secondary small"
            disabled={busy || !history || history.partial}
            onClick={() => void exportData()}
          >
            <Download size={14} />
            CSV
          </button>
          <button
            className="icon-button monitor-config"
            aria-label="Configurar monitoramento"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings2 size={18} />
          </button>
        </div>
      </section>
      <div className="monitor-tabs" role="tablist" aria-label="Áreas do monitoramento">
        {tabs.map((t) => (
          <button
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'active' : ''}
            key={t.id}
            onClick={() => {
              setTab(t.id);
              setSearch('');
            }}
          >
            {t.icon}
            {t.name}
            {t.id === 'events' && state.recentEvents.some((e) => e.state === 'opened') && <i />}
          </button>
        ))}
      </div>
      {(stale || paused) && (
        <div className="notice amber">
          <Clock3 size={17} />
          <p>
            {paused
              ? 'A coleta está pausada. Este intervalo ficará sem amostras.'
              : `Última coleta válida: ${state.sampledAt ? date(state.sampledAt) : 'aguardando resposta'}. Os valores anteriores foram preservados.`}
          </p>
        </div>
      )}
      {(!state.storage.healthy || state.storage.message) && (
        <div className="notice amber">
          <Database size={17} />
          <p>{state.storage.message}</p>
        </div>
      )}
      {tab === 'overview' && (
        <OverviewWidgets
          request={request}
          widgets={{
            summary: (
              <div className="monitor-metrics">
                <Stat
                  icon={<ArrowDown />}
                  label="Download agora"
                  value={rate(overview?.download ?? 0)}
                  note={`Pico no período: ${rate(summary?.peakDownload ?? 0)}`}
                  tone="orange"
                />
                <Stat
                  icon={<ArrowUp />}
                  label="Upload agora"
                  value={rate(overview?.upload ?? 0)}
                  note={`Pico no período: ${rate(summary?.peakUpload ?? 0)}`}
                  tone="blue"
                />
                <Stat
                  icon={<ShieldCheck />}
                  label="Disponibilidade observada"
                  value={decimal(summary?.availability, '%')}
                  note={`${summary?.samples ?? 0} amostras válidas no período`}
                  tone="green"
                />
                <Stat
                  icon={<Users />}
                  label="Conexões na rede"
                  value={String(state.clients.filter((d) => d.online).length)}
                  note={`${state.nodes.filter((n) => n.online).length} nós Mesh online`}
                  tone="purple"
                />
              </div>
            ),
            traffic: (
              <section className="card">
                <CardTitle
                  icon={<Activity size={18} />}
                  title="Tráfego da Internet"
                  subtitle="Velocidades da interface WAN, sem tráfego local somado"
                  action={<ChartLegend />}
                />
                <MonitorChart
                  period={period}
                  live={state.status === 'collecting'}
                  points={history?.points ?? EMPTY_POINTS}
                />
                <div className="monitor-detail-stats">
                  <span>
                    Média download (1 min)<b>{rate(state.trafficWindows?.minute.download ?? 0)}</b>
                  </span>
                  <span>
                    Média download (5 min)<b>{rate(state.trafficWindows?.fiveMinutes.download ?? 0)}</b>
                  </span>
                  <span>
                    Média download<b>{rate(summary?.meanDownload ?? 0)}</b>
                  </span>
                  <span>
                    Média upload (1 min)<b>{rate(state.trafficWindows?.minute.upload ?? 0)}</b>
                  </span>
                  <span>
                    Média upload (5 min)<b>{rate(state.trafficWindows?.fiveMinutes.upload ?? 0)}</b>
                  </span>
                  <span>
                    Média upload<b>{rate(summary?.meanUpload ?? 0)}</b>
                  </span>
                  <span>
                    Pico download<b>{rate(summary?.peakDownload ?? 0)}</b>
                  </span>
                  <span>
                    Pico upload<b>{rate(summary?.peakUpload ?? 0)}</b>
                  </span>
                </div>
              </section>
            ),
            capacity: (
              <div className="monitor-two">
                <Consumption request={request} compact />
                <section className="card monitor-pad">
                  <CardTitle
                    icon={<Network size={18} />}
                    title="Utilização do link"
                    subtitle="Comparação com a velocidade contratada"
                  />
                  <Utilization
                    name="Download"
                    rate={overview?.download ?? 0}
                    capacity={state.settings.downloadMbps}
                  />
                  <Utilization
                    name="Upload"
                    rate={overview?.upload ?? 0}
                    capacity={state.settings.uploadMbps}
                  />
                  {state.settings.downloadMbps === null && (
                    <button className="text-button" onClick={() => setSettingsOpen(true)}>
                      Informar velocidades contratadas
                      <Settings2 size={14} />
                    </button>
                  )}
                </section>
              </div>
            ),
            insights: <Insights state={state} />,
            events: (
              <section className="card">
                <CardTitle
                  icon={<Bell size={17} />}
                  title="Eventos recentes"
                  action={
                    <button className="text-button" onClick={() => setTab('events')}>
                      Ver todos
                    </button>
                  }
                />
                <EventList events={events.slice(0, 5)} />
              </section>
            ),
          }}
        />
      )}
      {tab === 'consumption' && <Consumption request={request} />}
      {tab === 'devices' && <Inventory state={state} period={period} request={request} onEdit={onEdit} />}
      {tab === 'quality' && (
        <>
          <DnsQuality state={state} />
          <div className="notice">
            <Globe2 size={17} />
            <p>
              Medições feitas deste computador, com sondas ICMP a cada 5 segundos. Uma sonda sem resposta não
              comprova queda da Internet. Falhas locais do helper não contam como perda de pacotes.
            </p>
          </div>
          <div className="monitor-quality-grid">
            {[
              state.overview ? state.nodes.find((n) => n.primary)?.ip || 'Roteador' : 'Roteador',
              '1.1.1.1',
              '8.8.8.8',
            ].map((target, i) => {
              const q =
                (history?.quality.length ? history.quality : state.quality).find(
                  (q) => q.target === target,
                ) ?? (i === 0 ? state.quality[0] : undefined);
              return (
                <QualityCard
                  key={target}
                  title={i === 0 ? 'Roteador local' : i === 1 ? 'Cloudflare' : 'Google'}
                  target={target}
                  metric={q}
                />
              );
            })}
          </div>
          {!state.probeAvailable && (
            <p className="monitor-note">
              {state.demo
                ? 'A demonstração usa amostras sintéticas e não executa sondas externas.'
                : 'Aguardando sondas. Se ICMP estiver bloqueado ou o helper indisponível, as métricas podem não estar disponíveis.'}
            </p>
          )}
          <section className="card">
            <CardTitle
              icon={<Activity size={17} />}
              title="Latência observada"
              subtitle="Sonda para 1.1.1.1 · milissegundos"
            />
            <MonitorChart
              period={period}
              live={
                state.status !== 'paused' &&
                state.status !== 'auth-required' &&
                (state.probeAvailable || state.demo)
              }
              points={EMPTY_POINTS}
              latencySamples={history?.chart?.latency}
              kind="latency"
            />
          </section>
        </>
      )}
      {tab === 'reports' && <Reports request={request} />}
      {tab === 'wifiMesh' && <WifiMesh state={state} />}
      {tab === 'resources' && <MonitorResources state={state} history={history} live={!paused && !stale} />}
      {tab === 'events' && (
        <section className="card">
          <div className="monitor-table-toolbar">
            <label className="search-box">
              <Search size={16} />
              <input
                aria-label="Buscar evento"
                placeholder="Buscar nos eventos"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <select
              aria-label="Filtrar categoria de evento"
              value={eventCategory}
              onChange={(e) => setEventCategory(e.target.value)}
            >
              <option value="all">Todas as categorias</option>
              <option value="connection">Conexão</option>
              <option value="quality">Qualidade</option>
              <option value="resources">Recursos</option>
              <option value="collector">Coleta</option>
              <option value="storage">Histórico</option>
            </select>
          </div>
          <EventList events={events} />
        </section>
      )}
      <div className="monitor-bottom-note">
        <ShieldCheck size={13} />
        <span>
          Coleta continua pela bandeja enquanto o Windows estiver ativo. Sair encerra a monitoração.
        </span>
        <span>
          {history?.partial
            ? 'Exibindo leituras recentes; aguardando o historico'
            : history?.summary.firstAt
              ? `Dados desde ${date(history.summary.firstAt)}`
              : 'Histórico iniciado neste computador'}
        </span>
      </div>
      {settingsOpen && (
        <MonitorSettingsDialog initial={state.settings} onClose={closeSettings} request={request} />
      )}
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  note,
  tone,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  note: string;
  tone: string;
}) {
  return (
    <section className={`card monitor-stat ${tone}`}>
      <div>
        <span className={`metric-icon ${tone}`}>{icon}</span>
        <span>{label}</span>
      </div>
      <strong>{value}</strong>
      <p>{note}</p>
    </section>
  );
}
function ChartLegend() {
  return (
    <div className="chart-legend">
      <span>
        <i className="legend-line orange" />
        Download
      </span>
      <span>
        <i className="legend-line blue" />
        Upload
      </span>
    </div>
  );
}
function Utilization({
  name,
  rate: bytes,
  capacity,
}: {
  name: string;
  rate: number;
  capacity: number | null;
}) {
  const percent = capacity ? ((bytes * 8) / (capacity * 1e6)) * 100 : null;
  return (
    <div className="monitor-utilization">
      <div>
        <span>{name}</span>
        <strong>{percent === null ? 'Capacidade não informada' : decimal(percent, '%')}</strong>
      </div>
      <div className="monitor-meter">
        <i style={{ width: `${Math.min(100, percent ?? 0)}%` }} />
      </div>
      <small>
        {rate(bytes)}
        {capacity ? ` de ${capacity} Mbps contratados` : ''}
      </small>
    </div>
  );
}
const QualityCard = memo(function QualityCard({
  title,
  target,
  metric: q,
}: {
  title: string;
  target: string;
  metric?: QualityMetric;
}) {
  return (
    <section className="card monitor-pad monitor-quality">
      <div className="monitor-quality-title">
        <Globe2 size={18} />
        <div>
          <h3>{title}</h3>
          <span>{target}</span>
        </div>
        <Badge tone={q?.received ? 'green' : 'muted'}>
          {q?.samples ? `${q.received}/${q.samples}` : 'Sem amostras'}
        </Badge>
      </div>
      <strong>
        {decimal(q?.mean)}
        <small> ms</small>
      </strong>
      <span>Latência média</span>
      <dl>
        <div>
          <dt>p95</dt>
          <dd>{decimal(q?.p95, ' ms')}</dd>
        </div>
        <div>
          <dt>Variação</dt>
          <dd>{decimal(q?.jitter, ' ms')}</dd>
        </div>
        <div>
          <dt>Perda ICMP</dt>
          <dd>{decimal(q?.loss, '%')}</dd>
        </div>
      </dl>
    </section>
  );
});
const EventList = memo(function EventList({ events }: { events: MonitorEvent[] }) {
  if (!events.length)
    return (
      <Empty title="Nenhum evento neste período" text="Incidentes e recuperações serão registrados aqui." />
    );
  return (
    <div className="monitor-events">
      {events.map((e) => (
        <article className={`monitor-event ${e.severity}`} key={e.id}>
          <span className="monitor-event-icon">
            {e.state === 'resolved' ? (
              <Check size={16} />
            ) : e.severity === 'info' ? (
              <Clock3 size={16} />
            ) : (
              <CircleAlert size={16} />
            )}
          </span>
          <div>
            <strong>{e.message}</strong>
            <span>
              {e.target && `${e.target} · `}
              {e.state === 'resolved' ? 'Recuperação' : e.state === 'opened' ? 'Incidente' : 'Registro'}
              {e.durationMs != null && ` · duração ${formatDuration(e.durationMs / 1000)}`}
            </span>
          </div>
          <time>{date(e.at)}</time>
        </article>
      ))}
    </div>
  );
});

function MonitorSettingsDialog({
  initial,
  onClose,
  request,
}: {
  initial: MonitorSettings;
  onClose: () => void;
  request: Request;
}) {
  const [value, setValue] = useState({ ...initial }),
    [busy, setBusy] = useState(false),
    [clearing, setClearing] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await request(window.tenda.monitoringSaveSettings(value));
      onClose();
    } catch {
      /* central notification */
    } finally {
      setBusy(false);
    }
  };
  const clearHistory = async () => {
    setClearing(true);
    try {
      const result = await request(window.tenda.monitoringClearHistory());
      if (result.cleared) onClose();
    } catch {
      /* Main process displays the safe error. */
    } finally {
      setClearing(false);
    }
  };
  const numberField = (key: keyof MonitorSettings, label: string, optional = false, max = 100) => (
    <label className="monitor-setting" key={key}>
      <span>{label}</span>
      <input
        type="number"
        min={optional ? 0.1 : 0.1}
        max={max}
        step="any"
        placeholder={optional ? 'Não informado' : ''}
        value={value[key] == null ? '' : Number(value[key])}
        onChange={(e) =>
          setValue((previous) => ({
            ...previous,
            [key]: optional && e.target.value === '' ? null : Number(e.target.value),
          }))
        }
        disabled={busy}
      />
    </label>
  );
  return (
    <Modal
      title="Preferências de monitoramento"
      subtitle="Configuração local; não altera o roteador"
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="modal-body monitor-settings">
          <h3>Velocidade contratada</h3>
          <p>Use a velocidade do seu plano, não a velocidade negociada da porta Ethernet.</p>
          {numberField('downloadMbps', 'Download contratado (Mbps)', true, 100000)}
          {numberField('uploadMbps', 'Upload contratado (Mbps)', true, 100000)}
          <h3>Frequência e consumo</h3>
          <label className="monitor-setting">
            <span>Intervalo do tráfego</span>
            <select
              aria-label="Intervalo da coleta"
              value={value.pollIntervalMs}
              onChange={(e) =>
                setValue((v) => ({
                  ...v,
                  pollIntervalMs: Number(e.target.value) as MonitorSettings['pollIntervalMs'],
                }))
              }
            >
              {[1000, 2000, 3000, 5000].map((ms) => (
                <option key={ms} value={ms}>
                  {ms / 1000} segundo(s)
                </option>
              ))}
            </select>
          </label>
          <label className="monitor-check">
            <input
              type="checkbox"
              checked={value.estimateConsumption}
              onChange={(e) => setValue((v) => ({ ...v, estimateConsumption: e.target.checked }))}
            />
            Permitir estimativas identificadas de consumo
          </label>
          <StartupPreference request={request} />
          <h3>Coleta de recursos</h3>
          <label className="monitor-check">
            <input
              type="checkbox"
              checked={value.resourceDiagnosticsEnabled}
              disabled={busy}
              onChange={(e) => setValue((v) => ({ ...v, resourceDiagnosticsEnabled: e.target.checked }))}
            />
            Coletar recursos por diagnóstico
          </label>
          <p>Executa o diagnóstico completo a cada 5 minutos. Não altera as configurações da rede.</p>
          <h3>Alertas locais</h3>
          <label className="monitor-check">
            <input
              type="checkbox"
              checked={value.anomalyAlerts}
              onChange={(e) => setValue((v) => ({ ...v, anomalyAlerts: e.target.checked }))}
            />
            Anomalias de tráfego (exige sete dias de referência)
          </label>
          <label className="monitor-check">
            <input
              type="checkbox"
              checked={value.newDeviceAlerts}
              onChange={(e) => setValue((v) => ({ ...v, newDeviceAlerts: e.target.checked }))}
            />
            Novos dispositivos
          </label>
          <label className="monitor-check">
            <input
              type="checkbox"
              checked={value.nodeAlerts}
              onChange={(e) => setValue((v) => ({ ...v, nodeAlerts: e.target.checked }))}
            />
            Instabilidade dos nós Mesh
          </label>
          <label className="monitor-check">
            <input
              type="checkbox"
              checked={value.alerts}
              onChange={(e) => setValue((v) => ({ ...v, alerts: e.target.checked }))}
            />
            Registrar incidentes por limite
          </label>
          <label className="monitor-check">
            <input
              type="checkbox"
              checked={value.muted}
              onChange={(e) => setValue((v) => ({ ...v, muted: e.target.checked }))}
            />
            Silenciar notificações do Windows
          </label>
          {numberField('latencyMs', 'Latência máxima (ms)', false, 10000)}
          {numberField('lossPercent', 'Perda ICMP máxima (%)')}
          {numberField('saturationPercent', 'Utilização máxima do link (%)')}
          <p>
            Latência e saturação exigem 30 segundos. Perda usa 5 minutos e pelo menos 30 sondas. CPU e memória
            pontuais não acionam alertas de uso contínuo por 60 segundos. Notificações repetidas são agrupadas
            por 5 minutos.
          </p>
          <h3>Histórico local</h3>
          <p>
            O histórico fica neste computador. A limpeza remove os dados do roteador selecionado e preserva as
            preferências locais.
          </p>
          <button
            className="btn danger"
            type="button"
            disabled={busy || clearing}
            onClick={() => void clearHistory()}
          >
            <Trash2 size={15} />
            {clearing ? 'Aguardando confirmação…' : 'Apagar histórico deste roteador'}
          </button>
        </div>
        <div className="modal-footer">
          <button className="btn secondary" type="button" onClick={onClose} disabled={busy || clearing}>
            Cancelar
          </button>
          <button className="btn primary" type="submit" disabled={busy || clearing}>
            <Check size={15} />
            {busy ? 'Salvando…' : 'Salvar preferências'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function StartupPreference({ request }: { request: Request }) {
  const [state, setState] = useState({ enabled: false, supported: false }),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let disposed = false;
    void window.tenda.desktopStartup().then((r) => {
      if (!disposed && r.ok) setState(r.data);
    });
    return () => {
      disposed = true;
    };
  }, []);
  return (
    <label className="monitor-check">
      <input
        type="checkbox"
        disabled={busy || !state.supported}
        checked={state.enabled}
        onChange={(e) => {
          setBusy(true);
          void request(window.tenda.desktopSetStartup({ enabled: e.target.checked }))
            .then(setState)
            .catch(() => undefined)
            .finally(() => setBusy(false));
        }}
      />
      Iniciar na bandeja com o Windows {state.supported ? '' : '(disponível no portátil)'}
    </label>
  );
}
