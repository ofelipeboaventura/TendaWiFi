import { clock, decimal } from '../shared/network-status';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  LoaderCircle,
  Router,
  ShieldCheck,
  Wifi,
  X,
} from 'lucide-react';
import type { FieldDefinition, JsonValue, MeshNode } from '../shared/types';

export function Spinner({ small = false }: { small?: boolean }) {
  return <LoaderCircle size={small ? 16 : 22} className="spin" aria-label="Carregando" />;
}
export function Empty({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Router size={28} />
      </div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}
export function StatusDot({ online = true }: { online?: boolean }) {
  return <span className={`status-dot ${online ? 'online' : 'offline'}`} />;
}
export function Badge({ children, tone = 'muted' }: { children: ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
export function CardTitle({
  icon,
  title,
  subtitle,
  action,
}: {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="card-heading">
      <div className="card-title-wrap">
        {icon && <span className="card-title-icon">{icon}</span>}
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}
export function formatRate(bytes: number) {
  const bits = Math.max(0, Number.isFinite(bytes) ? bytes : 0) * 8;
  return bits >= 1e9
    ? { number: decimal(bits / 1e9, 2), unit: 'Gbps' }
    : bits >= 1e6
      ? { number: decimal(bits / 1e6, 2), unit: 'Mbps' }
      : { number: decimal(bits / 1e3, 1), unit: 'Kbps' };
}
export function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const days = Math.floor(seconds / 86400),
    hours = Math.floor((seconds % 86400) / 3600),
    minutes = Math.floor((seconds % 3600) / 60);
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}min` : `${minutes} min`;
}
export function formatBytes(bytes: number) {
  return bytes >= 1048576 ? `${decimal(bytes / 1048576, 1)} MB` : `${decimal(bytes / 1024, 1)} KB`;
}
export function timeLabel(date: string) {
  const value = new Date(date);
  return Number.isNaN(value.getTime())
    ? '—'
    : value.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
export function Rate({ bytes, direction }: { bytes: number; direction?: 'up' | 'down' }) {
  const rate = formatRate(bytes);
  return (
    <span className={`rate-value ${direction ?? ''}`}>
      {direction === 'up' ? <ArrowUp size={12} /> : direction === 'down' ? <ArrowDown size={12} /> : null}
      {rate.number}
      <small>{rate.unit}</small>
    </span>
  );
}

export function Modal({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const titleId = useId(),
    container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const el = container.current;
    el?.querySelector<HTMLElement>('input,button,select,textarea,[tabindex="0"]')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(
        el?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
        ) ?? [],
      ).filter((item) => item.offsetParent !== null);
      if (!focusable.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0],
        last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={container}
        className={`modal ${wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="modal-heading">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-button" aria-label="Fechar janela" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({
  definition: field,
  value,
  onChange,
  disabled = false,
  compact = false,
}: {
  definition: FieldDefinition;
  value: JsonValue | undefined;
  onChange: (value: JsonValue) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const id = useId(),
    helpId = `${id}-help`;
  const shared = {
    id,
    disabled: disabled || field.readonly,
    'aria-describedby': field.description ? helpId : undefined,
    required: field.required,
  };
  return (
    <div className={`field ${compact ? 'compact' : ''} ${field.type === 'switch' ? 'switch-field' : ''}`}>
      <div className="field-label">
        <label htmlFor={id}>
          {field.label}
          {field.required && !field.readonly && <span className="required-dot"> *</span>}
        </label>
        {field.description && <p id={helpId}>{field.description}</p>}
      </div>
      {field.type === 'switch' ? (
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={Boolean(value)}
          aria-label={field.label}
          disabled={shared.disabled}
          className={`switch ${value ? 'checked' : ''}`}
          onClick={() => onChange(!value)}
        >
          <span>{value ? <Check size={11} /> : null}</span>
        </button>
      ) : field.type === 'select' ? (
        <div className="select-wrap">
          <select
            {...shared}
            value={value === null || value === undefined ? '' : String(value)}
            onChange={(e) => onChange(e.target.value)}
          >
            {!field.options?.some((option) => option.value === String(value)) && (
              <option value={value == null ? '' : String(value)}>
                {value == null || value === '' ? 'Selecione' : String(value)}
              </option>
            )}
            {field.options?.map((option) => (
              <option value={option.value} key={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </div>
      ) : field.type === 'textarea' ? (
        <textarea
          {...shared}
          rows={4}
          value={value == null ? '' : String(value)}
          maxLength={field.max}
          placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          {...shared}
          autoComplete={field.type === 'password' ? 'new-password' : 'off'}
          spellCheck={false}
          type={field.type === 'password' ? 'password' : field.type === 'number' ? 'number' : 'text'}
          min={field.type === 'number' ? field.min : undefined}
          max={field.type === 'number' ? field.max : undefined}
          minLength={field.type !== 'number' ? field.min : undefined}
          maxLength={field.type !== 'number' ? field.max : undefined}
          value={value == null ? '' : String(value)}
          placeholder={field.placeholder ?? (field.type === 'password' ? 'Deixe em branco para manter' : '')}
          onChange={(e) =>
            onChange(
              field.type === 'number'
                ? e.target.value === ''
                  ? ''
                  : Number(e.target.value)
                : e.target.value,
            )
          }
        />
      )}
    </div>
  );
}

export function TrafficChart({ points }: { points: { at: number; upload: number; download: number }[] }) {
  const width = 720,
    height = 162,
    max = Math.max(1, ...points.flatMap((p) => [p.upload, p.download]));
  const path = (key: 'upload' | 'download') =>
    points
      .map(
        (p, i) =>
          `${i ? 'L' : 'M'}${((i / Math.max(1, points.length - 1)) * width).toFixed(2)},${(height - (p[key] / max) * (height - 16) - 8).toFixed(2)}`,
      )
      .join(' ');
  return (
    <div className="traffic-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Velocidades nas últimas amostras"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="trafficGradient" x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="#ff864a" stopOpacity=".22" />
            <stop offset="1" stopColor="#ff864a" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((n) => (
          <line
            key={n}
            x1="0"
            x2={width}
            y1={n * height}
            y2={n * height}
            stroke="#293345"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
        ))}
        {points.length > 1 && (
          <>
            <path d={`${path('download')} L${width},${height} L0,${height} Z`} fill="url(#trafficGradient)" />
            <path
              d={path('download')}
              fill="none"
              stroke="#ff864a"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <path d={path('upload')} fill="none" stroke="#71a6ff" strokeWidth="2" strokeLinejoin="round" />
          </>
        )}
      </svg>
      <div className="chart-x">
        {points.length < 2 ? (
          <span>Aguardando amostras…</span>
        ) : (
          <>
            <span>{clock(points[0].at)}</span>
            <span>{clock(points.at(-1)!.at)}</span>
          </>
        )}
      </div>
    </div>
  );
}

export function Topology({ nodes, onSelect }: { nodes: MeshNode[]; onSelect?: (node: MeshNode) => void }) {
  if (!nodes.length)
    return (
      <Empty title="Nenhum nó encontrado" text="A topologia aparecerá após a próxima consulta ao roteador." />
    );
  const position = new Map<string, { x: number; y: number }>(),
    levels = new Map<number, MeshNode[]>(),
    byId = new Map(nodes.map((node) => [node.id, node]));
  const depth = (node: MeshNode, visited = new Set<string>()): number => {
    if (!node.parentId || node.primary || visited.has(node.id)) return 0;
    const parent = byId.get(node.parentId);
    if (!parent) return 1;
    visited.add(node.id);
    return Math.min(5, 1 + depth(parent, visited));
  };
  for (const node of nodes) {
    const level = depth(node);
    levels.set(level, [...(levels.get(level) ?? []), node]);
  }
  const levelCount = Math.max(...levels.keys()) + 1,
    height = Math.max(270, levelCount * 104 + 10);
  for (const [level, group] of levels)
    group.forEach((node, i) =>
      position.set(node.id, { x: (760 * (i + 1)) / (group.length + 1), y: 42 + level * 104 }),
    );
  return (
    <div className="topology">
      <svg viewBox={`0 0 760 ${height}`} role="img" aria-label={`Topologia Mesh com ${nodes.length} nós`}>
        {nodes.map((node) => {
          const child = position.get(node.id)!,
            parent = node.parentId ? position.get(node.parentId) : undefined;
          return parent ? (
            <path
              key={`link-${node.id}`}
              d={`M${parent.x},${parent.y + 24} V${child.y - 34} H${child.x} V${child.y - 24}`}
              fill="none"
              stroke={node.online ? '#3c705f' : '#394252'}
              strokeWidth="1.5"
              strokeDasharray="5 5"
            />
          ) : null;
        })}
        {nodes.map((node) => {
          const p = position.get(node.id)!;
          return (
            <g
              key={node.id}
              className="topology-node"
              transform={`translate(${p.x},${p.y})`}
              role={onSelect ? 'button' : undefined}
              tabIndex={onSelect ? 0 : undefined}
              aria-label={`${node.name}, ${node.online ? 'online' : 'offline'}, ${node.clients} dispositivos`}
              onClick={() => onSelect?.(node)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect?.(node);
                }
              }}
            >
              <rect
                x="-27"
                y="-24"
                width="54"
                height="48"
                rx="14"
                fill={node.primary ? '#352c27' : '#1c3030'}
                stroke={node.primary ? '#f18149' : node.online ? '#3b7667' : '#3d4554'}
              />
              <g
                stroke={node.primary ? '#ff9b68' : node.online ? '#6cceb0' : '#6c7585'}
                fill="none"
                strokeWidth="1.6"
              >
                <rect x="-12" y="4" width="24" height="9" rx="2" />
                <path d="M-9,4V-10 M9,4V-10 M-5,-11Q0,-16 5,-11 M-2,-7Q0,-9 2,-7" />
                <circle cx="6" cy="8.5" r=".7" />
              </g>
              <circle
                cx="22"
                cy="-20"
                r="9"
                fill={node.online ? '#58cda1' : '#697487'}
                stroke="#171e2b"
                strokeWidth="3"
              />
              <text x="0" y="43" textAnchor="middle" fill="#e7edf5" fontSize="12" fontWeight="600">
                {node.name.length > 23 ? `${node.name.slice(0, 22)}…` : node.name}
              </text>
              <text x="0" y="59" textAnchor="middle" fill="#8c9aaf" fontSize="10.5">
                {node.primary
                  ? 'Roteador principal'
                  : `${node.clients} ${node.clients === 1 ? 'dispositivo' : 'dispositivos'} · ${node.quality || 'Mesh'}`}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="topology-legend">
        <span>
          <i className="legend-dot green" />
          Online
        </span>
        <span>
          <i className="legend-dot" />
          Offline
        </span>
        <span className="topology-note">
          <ShieldCheck size={12} />
          Rede local
        </span>
      </div>
    </div>
  );
}

export function WifiMark() {
  return (
    <div className="wifi-orbit">
      <span className="orbit orbit-one" />
      <span className="orbit orbit-two" />
      <span className="orbit orbit-three" />
      <div>
        <Wifi size={46} strokeWidth={1.5} />
      </div>
      <i className="orbit-dot dot-one" />
      <i className="orbit-dot dot-two" />
      <i className="orbit-dot dot-three" />
    </div>
  );
}
