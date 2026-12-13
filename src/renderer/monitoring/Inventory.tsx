import { useEffect, useMemo, useState } from 'react';
import { Download, Search, X, Pencil } from 'lucide-react';
import type { ObservationQuery, InventoryDevice, DeviceReport } from '../../shared/observability';
import { volumeBytes } from '../../shared/observability';
import type { ClientDevice } from '../../shared/types';
import type { MonitoringPeriod, MonitoringState } from '../../shared/monitoring';
import type { Request } from '../FeatureEditor';
import { CardTitle, Empty, StatusDot, formatRate } from '../components';
import { basisLabel, byteLabel, RangePicker, stamp, VolumeCards } from './Consumption';
import { useObservation } from './observations';
import { useMonitoringHistory } from './store';
import { MonitorChart } from './MonitorChart';
const rate = (n: number) => {
  const value = formatRate(n);
  return value.number + ' ' + value.unit;
};
export function Inventory({
  state,
  period,
  request,
  onEdit,
}: {
  state: MonitoringState;
  period: MonitoringPeriod;
  request: Request;
  onEdit: (d: ClientDevice) => void;
}) {
  const [query, setQuery] = useState<ObservationQuery>({ range: 'today' }),
    [term, setTerm] = useState(''),
    [node, setNode] = useState('all'),
    [band, setBand] = useState('all'),
    [presence, setPresence] = useState('all'),
    [sort, setSort] = useState('download'),
    [selected, setSelected] = useState<string | null>(null),
    [page, setPage] = useState(0);
  const { report, error } = useObservation(query),
    live = useMemo(() => new Map(state.clients.map((d) => [d.mac, d])), [state.clients]);
  const devices = useMemo(() => {
    const rows = (report?.devices ?? []).map((d) => ({ ...d, live: live.get(d.mac) }));
    return rows
      .filter(
        (d) =>
          `${d.name} ${d.ip} ${d.mac} ${d.nodeName}`.toLowerCase().includes(term.toLowerCase()) &&
          (node === 'all' || (d.live?.nodeId ?? d.nodeId) === node) &&
          (band === 'all' || (d.live?.connection ?? d.connection) === band) &&
          (presence === 'all' ||
            (presence === 'online' && d.live?.online) ||
            (presence === 'offline' && !d.live?.online)),
      )
      .sort((a, b) =>
        sort === 'name'
          ? a.name.localeCompare(b.name)
          : sort === 'consumption'
            ? volumeBytes(a.volume) > volumeBytes(b.volume)
              ? -1
              : volumeBytes(a.volume) < volumeBytes(b.volume)
                ? 1
                : 0
            : (b.live?.online ? (sort === 'upload' ? b.live.upload : b.live.download) : 0) -
              (a.live?.online ? (sort === 'upload' ? a.live.upload : a.live.download) : 0),
      );
  }, [report?.devices, live, term, node, band, presence, sort]);
  const choose = (setter: (v: string) => void, value: string) => {
    setter(value);
    setPage(0);
  };
  return (
    <>
      <div className="monitor-table-toolbar">
        <RangePicker
          query={query}
          onChange={(q) => {
            setPage(0);
            setQuery(q);
          }}
        />
        <button
          className="btn secondary small"
          onClick={() => void request(window.tenda.exportObservation({ ...query, kind: 'inventory' }))}
          disabled={!report}
        >
          <Download size={15} />
          CSV de dispositivos
        </button>
      </div>
      {error && <div className="notice amber">{error}</div>}
      <section className="card">
        <div className="monitor-table-toolbar">
          <label className="search-box">
            <Search size={16} />
            <input
              aria-label="Buscar no inventário"
              placeholder="Nome, IP, MAC ou nó"
              value={term}
              onChange={(e) => choose(setTerm, e.target.value)}
            />
          </label>
          <select aria-label="Filtrar nó" value={node} onChange={(e) => choose(setNode, e.target.value)}>
            <option value="all">Todos os nós</option>
            {state.nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
          <select aria-label="Filtrar banda" value={band} onChange={(e) => choose(setBand, e.target.value)}>
            <option value="all">Todas as conexões</option>
            {[...new Set(state.clients.map((d) => d.connection))].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select
            aria-label="Filtrar presença"
            value={presence}
            onChange={(e) => choose(setPresence, e.target.value)}
          >
            <option value="all">Conhecidos</option>
            <option value="online">Conectados</option>
            <option value="offline">Desconectados</option>
          </select>
          <select
            aria-label="Ordenar inventário"
            value={sort}
            onChange={(e) => choose(setSort, e.target.value)}
          >
            <option value="download">Maior download</option>
            <option value="upload">Maior upload</option>
            <option value="consumption">Maior consumo</option>
            <option value="name">Nome</option>
          </select>
        </div>
        <div className="table-scroll">
          <table className="monitor-table">
            <thead>
              <tr>
                <th>Dispositivo</th>
                <th>Conexão / nó</th>
                <th>Download atual</th>
                <th>Upload atual</th>
                <th>Volume no período</th>
                <th>Participação</th>
              </tr>
            </thead>
            <tbody>
              {devices.slice(page * 50, page * 50 + 50).map((d) => (
                <tr key={d.mac}>
                  <td>
                    <button className="monitor-device-link" onClick={() => setSelected(d.mac)}>
                      <span>
                        <StatusDot online={d.live?.online ?? false} />
                        {d.live?.name ?? d.name}
                      </span>
                      <small>
                        {d.live?.ip ?? d.ip} · {d.mac}
                      </small>
                    </button>
                  </td>
                  <td>
                    {d.live?.connection ?? d.connection}
                    <small>
                      {d.live?.nodeName ?? d.nodeName}
                      {d.live?.ambiguous ? ' · roaming ambíguo' : ''}
                    </small>
                  </td>
                  <td className="orange-text">{d.live?.online ? rate(d.live.download) : '—'}</td>
                  <td className="blue-text">{d.live?.online ? rate(d.live.upload) : '—'}</td>
                  <td>
                    {d.volume.basis === 'unavailable' ? 'Indisponível' : byteLabel(volumeBytes(d.volume))}
                    <small>{basisLabel(d.volume)}</small>
                  </td>
                  <td>
                    {(() => {
                      const total = (report?.devices ?? []).reduce((n, v) => n + volumeBytes(v.volume), 0n);
                      return total > 0n
                        ? (Number((volumeBytes(d.volume) * 1000n) / total) / 10).toFixed(1) + '%'
                        : '—';
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!devices.length && (
          <Empty
            title="Nenhum dispositivo neste filtro"
            text="O inventário começa com os dispositivos observados nesta rede."
          />
        )}
        <div className="monitor-table-toolbar">
          <span>
            {devices.length} dispositivos · página {page + 1} · tráfego dos dispositivos pode incluir rede
            local
          </span>
          <button className="btn secondary small" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            Anterior
          </button>
          <button
            className="btn secondary small"
            disabled={(page + 1) * 50 >= devices.length}
            onClick={() => setPage((p) => p + 1)}
          >
            Próxima
          </button>
        </div>
      </section>
      <section className="card monitor-pad">
        <CardTitle
          title="Top 10 do período"
          subtitle={
            sort === 'consumption'
              ? 'Volume observado; inclui estimativas quando indicado'
              : sort === 'upload'
                ? 'Maiores velocidades de upload atuais'
                : 'Ordenação selecionada'
          }
        />
        <ol className="inventory-ranking">
          {devices.slice(0, 10).map((d) => (
            <li key={d.mac}>
              <button className="text-button" onClick={() => setSelected(d.mac)}>
                {d.name}
              </button>
              <span>
                {sort === 'consumption'
                  ? byteLabel(volumeBytes(d.volume))
                  : rate(d.live?.online ? (sort === 'upload' ? d.live.upload : d.live.download) : 0)}
              </span>
            </li>
          ))}
        </ol>
      </section>
      <p className="monitor-note">
        A participação compara somente o tráfego observado dos dispositivos. Não é uma divisão exata do
        consumo WAN. MACs privadas diferentes permanecem registros separados.
      </p>
      {selected && (
        <DeviceDrawer
          mac={selected}
          query={query}
          state={state}
          period={period}
          onClose={() => setSelected(null)}
          onEdit={onEdit}
        />
      )}
    </>
  );
}
export function DeviceDrawer({
  mac,
  query,
  state,
  period,
  onClose,
  onEdit,
}: {
  mac: string;
  query: ObservationQuery;
  state: MonitoringState;
  period: MonitoringPeriod;
  onClose: () => void;
  onEdit: (d: ClientDevice) => void;
}) {
  const [result, setResult] = useState<DeviceReport | null>(null),
    [error, setError] = useState('');
  const history = useMonitoringHistory({ period, deviceMac: mac });
  useEffect(() => {
    let disposed = false;
    void window.tenda.observationDevice({ ...query, deviceMac: mac }).then((r) => {
      if (disposed) return;
      if (r.ok) setResult(r.data);
      else setError(r.error.message);
    });
    return () => {
      disposed = true;
    };
  }, [mac, JSON.stringify(query)]);
  const current = state.clients.find((d) => d.mac === mac),
    d = result?.device;
  return (
    <div className="device-drawer-backdrop" onClick={onClose}>
      <aside
        className="device-drawer card"
        role="dialog"
        aria-modal="true"
        aria-label="Perfil do dispositivo"
        onClick={(e) => e.stopPropagation()}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'Tab') {
            const controls = [
              ...e.currentTarget.querySelectorAll<HTMLElement>(
                'button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex=\"0\"]',
              ),
            ];
            const first = controls[0],
              last = controls.at(-1);
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last?.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        <div className="monitor-table-toolbar">
          <div>
            <h2>{current?.name ?? d?.name ?? mac}</h2>
            <p>{mac}</p>
          </div>
          <button className="icon-button" aria-label="Fechar perfil" autoFocus onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {error ? (
          <p>{error}</p>
        ) : d && result ? (
          <>
            <dl className="inventory-details">
              {Object.entries({
                IP: current?.ip ?? d.ip,
                Conexão: current?.connection ?? d.connection,
                'Nó Mesh': current?.nodeName ?? d.nodeName,
                'Primeira observação': stamp(d.firstAt),
                'Última presença observada': stamp(d.lastAt),
                'Velocidade negociada':
                  (current?.negotiatedMbps ?? d.negotiatedMbps) != null
                    ? (current?.negotiatedMbps ?? d.negotiatedMbps) + ' Mbps'
                    : 'Indisponível',
                'RSSI informado': current?.rssi ?? d.rssi ?? 'Indisponível',
                Fabricante: 'Não informado pelo firmware',
                'Pico download': rate(d.peakDownload),
                'Pico upload': rate(d.peakUpload),
              }).map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <button className="btn secondary" disabled={!current} onClick={() => current && onEdit(current)}>
              <Pencil size={15} />
              Gerenciar nome, limites e bloqueio
            </button>
            <VolumeCards report={result.report} />
            <MonitorChart
              points={history?.points ?? []}
              period={period}
              live={state.status === 'collecting'}
            />
            <h3>Eventos do dispositivo</h3>
            <div className="monitor-events">
              {result.events.map((e) => (
                <article key={e.id}>
                  <strong>{e.message}</strong>
                  <time>{stamp(e.at)}</time>
                </article>
              ))}
              {!result.events.length && <p>Nenhum evento observado neste período.</p>}
            </div>
          </>
        ) : (
          <p>Carregando perfil…</p>
        )}
      </aside>
    </div>
  );
}
