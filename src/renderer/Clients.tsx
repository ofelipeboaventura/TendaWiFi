import { Directory } from './DeviceTools';
import { useMemo, useState } from 'react';
import { Cable, CircleUserRound, Laptop, Pencil, Search, ShieldBan, Smartphone, Wifi } from 'lucide-react';
import type { ChangePreview, ClientDevice, JsonValue, MeshNode } from '../shared/types';
import { Badge, Empty, Field, Modal, Rate, Spinner, StatusDot, formatDuration } from './components';
import type { Request } from './FeatureEditor';

function DeviceIcon({ device }: { device: ClientDevice }) {
  const name = device.name.toLowerCase();
  return (
    <div className={`device-icon ${device.blocked ? 'blocked' : ''}`}>
      {device.blocked ? (
        <ShieldBan size={20} />
      ) : /iphone|samsung|redmi|phone|android|galaxy/.test(name) ? (
        <Smartphone size={20} />
      ) : /pc|mac|desktop|notebook|laptop/.test(name) ? (
        <Laptop size={20} />
      ) : (
        <CircleUserRound size={20} />
      )}
    </div>
  );
}
export function ClientTable({
  devices,
  compact = false,
  onEdit,
}: {
  devices: ClientDevice[];
  compact?: boolean;
  onEdit: (device: ClientDevice) => void;
}) {
  return (
    <div className="table-scroll">
      <table className={`client-table ${compact ? 'compact-table' : ''}`}>
        <thead>
          <tr>
            <th>Dispositivo</th>
            {!compact && <th>Conexão</th>}
            <th>Download</th>
            <th>Upload</th>
            {!compact && <th>Status</th>}
            <th>
              <span className="sr-only">Gerenciar dispositivo</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {devices.map((device) => (
            <tr key={device.id}>
              <td>
                <div className="device-name-cell">
                  <DeviceIcon device={device} />
                  <div>
                    <strong>
                      {device.name || 'Dispositivo sem nome'}
                      {device.local && <span className="you-label">Você</span>}
                    </strong>
                    <span>{device.ip || device.mac}</span>
                    {!compact && <small>{device.mac}</small>}
                  </div>
                </div>
              </td>
              {!compact && (
                <td>
                  <div className="connection-cell">
                    <span>
                      {/wired|ethernet|wire|cabo/i.test(device.connection) &&
                      !/wifi|wireless/i.test(device.connection) ? (
                        <Cable size={13} />
                      ) : (
                        <Wifi size={13} />
                      )}
                      {device.connection || '—'}
                    </span>
                    <small>{device.nodeName || 'Roteador'}</small>
                  </div>
                </td>
              )}
              <td>
                <Rate bytes={device.download} direction="down" />
              </td>
              <td>
                <Rate bytes={device.upload} direction="up" />
              </td>
              {!compact && (
                <td>
                  <Badge tone={device.blocked ? 'red' : device.online ? 'green' : 'muted'}>
                    {device.blocked ? 'Bloqueado' : device.online ? 'Conectado' : 'Offline'}
                  </Badge>
                </td>
              )}
              <td>
                <button
                  className="icon-button"
                  aria-label={`Gerenciar ${device.name || device.mac}`}
                  onClick={() => onEdit(device)}
                >
                  <Pencil size={15} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!devices.length && (
        <Empty
          title="Nenhum dispositivo nesta lista"
          text="Os dispositivos aparecem aqui quando são identificados pelo roteador."
        />
      )}
    </div>
  );
}

export function ClientsPage({
  initialNode,
  devices,
  nodes,
  onEdit,
}: {
  initialNode: string;
  devices: ClientDevice[];
  nodes: MeshNode[];
  onEdit: (device: ClientDevice) => void;
}) {
  const [query, setQuery] = useState(''),
    [tab, setTab] = useState('online'),
    [node, setNode] = useState(initialNode);
  const tabs = [
    {
      id: 'online',
      label: 'Conectados',
      count: devices.filter((device) => device.online && !device.blocked).length,
    },
    { id: 'guest', label: 'Visitantes', count: devices.filter((device) => device.guest).length },
    {
      id: 'offline',
      label: 'Offline',
      count: devices.filter((device) => !device.online && !device.blocked).length,
    },
    { id: 'blocked', label: 'Bloqueados', count: devices.filter((device) => device.blocked).length },
    { id: 'all', label: 'Todos', count: devices.length },
  ];
  const filtered = useMemo(
    () =>
      devices.filter((device) => {
        const term = query.toLowerCase().trim(),
          match = !term || `${device.name} ${device.ip} ${device.mac}`.toLowerCase().includes(term);
        return (
          match &&
          (node === 'all' || device.nodeId === node) &&
          (tab === 'all' ||
            (tab === 'online' && device.online && !device.blocked) ||
            (tab === 'offline' && !device.online && !device.blocked) ||
            (tab === 'guest' && device.guest) ||
            (tab === 'blocked' && device.blocked))
        );
      }),
    [devices, query, tab, node],
  );
  return (
    <section className="card client-page">
      <div className="client-toolbar">
        <div className="search-box">
          <Search size={17} />
          <input
            aria-label="Buscar dispositivos"
            placeholder="Buscar por nome, IP ou MAC"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <select
          aria-label="Filtrar por nó Mesh"
          value={node}
          onChange={(event) => setNode(event.target.value)}
        >
          <option value="all">Todos os nós</option>
          {node !== 'all' && !nodes.some((n) => n.id === node) && (
            <option value={node}>Nó indisponível</option>
          )}
          {nodes.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </div>
      <div className="tabs">
        {tabs.map((item) => (
          <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>
            {item.label}
            <span>{item.count}</span>
          </button>
        ))}
      </div>
      <Directory devices={filtered} onEdit={onEdit} />
      <div className="table-caption">
        <StatusDot />
        {filtered.length} dispositivo{filtered.length !== 1 ? 's' : ''}
        <span>Última leitura disponível</span>
      </div>
    </section>
  );
}

export function ClientEditor({
  device,
  request,
  onClose,
  onPreview,
}: {
  device: ClientDevice;
  request: Request;
  onClose: () => void;
  onPreview: (preview: ChangePreview) => void;
}) {
  const [name, setName] = useState(device.name),
    [blocked, setBlocked] = useState(device.blocked),
    [uploadLimit, setUploadLimit] = useState<JsonValue>(device.uploadLimit),
    [downloadLimit, setDownloadLimit] = useState<JsonValue>(device.downloadLimit),
    [busy, setBusy] = useState(false);
  const changed =
    name !== device.name ||
    blocked !== device.blocked ||
    uploadLimit !== device.uploadLimit ||
    downloadLimit !== device.downloadLimit;
  const submit = async () => {
    setBusy(true);
    try {
      const preview = await request(
        window.tenda.prepareClientChange({
          mac: device.mac,
          nodeId: device.nodeId,
          ...(name !== device.name ? { name } : {}),
          ...(blocked !== device.blocked ? { blocked } : {}),
          ...(uploadLimit !== device.uploadLimit ? { uploadMbps: Number(uploadLimit) / 125 } : {}),
          ...(downloadLimit !== device.downloadLimit ? { downloadMbps: Number(downloadLimit) / 125 } : {}),
        }),
      );
      onClose();
      onPreview(preview);
    } catch {
      /* Validated error shown by application. */
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Gerenciar dispositivo" subtitle={device.mac} onClose={onClose}>
      <div className="modal-body">
        <div className="client-summary">
          <DeviceIcon device={device} />
          <div>
            <strong>{device.name || 'Dispositivo sem nome'}</strong>
            <span>
              {device.ip} · {device.nodeName}
            </span>
          </div>
          <Badge tone={device.online ? 'green' : 'muted'}>{device.online ? 'Conectado' : 'Offline'}</Badge>
        </div>
        <form
          id="client-form"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="form-grid">
            <Field
              definition={{ key: 'name', label: 'Nome do dispositivo', type: 'text', max: 63 }}
              value={name}
              onChange={(value) => setName(String(value))}
            />
            <Field
              definition={{
                key: 'blocked',
                label: 'Bloquear acesso à Internet',
                type: 'switch',
                description: device.local
                  ? 'Este é o dispositivo usado para acessar o painel.'
                  : 'Interrompe o acesso deste dispositivo à Internet.',
              }}
              value={blocked}
              onChange={(value) => setBlocked(Boolean(value))}
              disabled={device.local}
            />
            {(['download', 'upload'] as const).map((k) => (
              <label className="field" key={k}>
                Limite de {k} (Mbps)
                <input
                  type="number"
                  disabled={device.local}
                  min="0"
                  max="1024"
                  step=".008"
                  value={Number(k === 'download' ? downloadLimit : uploadLimit) / 125}
                  onChange={(e) =>
                    (k === 'download' ? setDownloadLimit : setUploadLimit)(Math.round(+e.target.value * 125))
                  }
                />
                <small>Zero desativa o limite. Mínimo de 0,512 Mbps.</small>
              </label>
            ))}
          </div>
        </form>
        <div className="detail-strip">
          <span>
            Conexão<strong>{device.connection || '—'}</strong>
          </span>
          <span>
            Tempo conectado<strong>{formatDuration(device.uptime)}</strong>
          </span>
        </div>
      </div>
      <div className="modal-footer">
        <button className="btn secondary" onClick={onClose} disabled={busy}>
          Cancelar
        </button>
        <button className="btn primary" form="client-form" type="submit" disabled={busy || !changed}>
          {busy ? <Spinner small /> : <Pencil size={15} />}Revisar alterações
        </button>
      </div>
    </Modal>
  );
}
