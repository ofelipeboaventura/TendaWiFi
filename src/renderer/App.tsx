import { Networks, Display } from './Networks';
import type { Network as SavedNetwork } from '../shared/networks';
import { Protection } from './Protection';
import { Usage } from './Usage';
import { MeshMap } from './DeviceTools';
import { Diagnostics } from './Diagnosis';
import { Home, Personalize } from './Home';
import { defaults, type Panel } from '../shared/panel';
import { Search, Maximize, PanelLeft } from 'lucide-react';
import { networkStatus } from '../shared/network-status';
import { version as appVersion } from '../../package.json';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowRight,
  Bell,
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock3,
  Globe2,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  Router,
  Settings2,
  ShieldCheck,
  Users,
  Wifi,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ApplyResult,
  ChangePreview,
  ClientDevice,
  ConnectionStatus,
  FeatureDefinition,
  MeshNode,
  Overview,
  Result,
} from '../shared/types';
import {
  Badge,
  CardTitle,
  Modal,
  Spinner,
  StatusDot,
  WifiMark,
} from './components';
import { FeatureGroup, type Request } from './FeatureEditor';
import { ClientEditor, ClientsPage } from './Clients';
import { LogsPage, Maintenance } from './Maintenance';
import { NodeDetail } from './NodeDetail';
import { Monitoring } from './Monitoring';
import type { MonitoringState } from '../shared/monitoring';
import { monitorStore, useMonitoringSelector } from './monitoring/store';

export type Page =
  | 'reports'
  | 'networks'
  | 'protection'
  | 'speed'
  | 'allowance'
  | 'notifications'
  | 'diagnose'
  | 'incidents'
  | 'settings'
  | 'overview'
  | 'monitoring'
  | 'mesh'
  | 'clients'
  | 'wifi'
  | 'network'
  | 'security'
  | 'system'
  | 'maintenance'
  | 'logs';
type Toast = { text: string; kind: 'error' | 'success' | 'info' };
const navigation: { id: Page; label: string; icon: ReactNode; description: string }[] = [
  {
    id: 'overview',
    label: 'Visão geral',
    icon: <LayoutDashboard size={19} />,
    description: 'Sua rede, em tempo real.',
  },
  {
    id: 'monitoring',
    label: 'Monitoramento',
    icon: <Activity size={19} />,
    description: 'Tráfego, qualidade e recursos da sua rede.',
  },
  {
    id: 'mesh',
    label: 'Rede Mesh',
    icon: <Network size={19} />,
    description: 'Cobertura e conexão entre os seus roteadores.',
  },
  {
    id: 'clients',
    label: 'Dispositivos',
    icon: <Users size={19} />,
    description: 'Acompanhe e gerencie quem se conecta à sua rede.',
  },
  { id: 'wifi', label: 'Wi-Fi', icon: <Wifi size={19} />, description: 'Redes sem fio, bandas e cobertura.' },
  {
    id: 'network',
    label: 'Internet e rede',
    icon: <Globe2 size={19} />,
    description: 'Conexão, endereçamento e serviços da rede.',
  },
  {
    id: 'security',
    label: 'Segurança',
    icon: <ShieldCheck size={19} />,
    description: 'Controle de acesso e proteção da sua rede.',
  },
  {
    id: 'system',
    label: 'Sistema',
    icon: <Settings2 size={19} />,
    description: 'Preferências de funcionamento do roteador.',
  },
  {
    id: 'maintenance',
    label: 'Manutenção',
    icon: <Wrench size={19} />,
    description: 'Backup, atualizações e cuidados com o equipamento.',
  },
  {
    id: 'logs',
    label: 'Registros',
    icon: <Activity size={19} />,
    description: 'Atividade e diagnóstico da rede.',
  },
  {
    id: 'diagnose',
    label: 'Diagnóstico',
    description: 'Evidências e orientações locais.',
    icon: <Activity size={19} />,
  },
  {
    id: 'incidents',
    label: 'Histórico de quedas',
    description: 'Estabilidade e interrupções observadas.',
    icon: <Clock3 size={19} />,
  },
  {
    id: 'speed',
    label: 'Teste de velocidade',
    description: 'Desempenho da conexão pelo computador.',
    icon: <Activity size={19} />,
  },
  {
    id: 'allowance',
    label: 'Franquia',
    description: 'Acompanhe o ciclo do seu plano.',
    icon: <ArrowDown size={19} />,
  },
  {
    id: 'notifications',
    label: 'Notificações',
    description: 'Eventos e alertas desta rede.',
    icon: <Bell size={19} />,
  },
  {
    id: 'protection',
    label: 'Proteção do painel',
    description: 'Cofre, bloqueio e revisão de segurança.',
    icon: <ShieldCheck size={19} />,
  },
  {
    id: 'networks',
    label: 'Minhas redes',
    description: 'Controladores, perfis locais e compartilhamento.',
    icon: <Network size={19} />,
  },
  {
    id: 'reports',
    label: 'Relatórios',
    description: 'Histórico de consumo e períodos consolidados.',
    icon: <Activity size={19} />,
  },
  {
    id: 'settings',
    label: 'Preferências',
    description: 'Aparência e personalização local desta rede.',
    icon: <Settings2 size={19} />,
  },
];
class ApiFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
const selectClientCount = (state: MonitoringState | null) => state?.overview?.clientCount ?? 0;
function SidebarClientBadge() {
  const count = useMonitoringSelector(selectClientCount);
  return <small>{count}</small>;
}

export function App() {
  const [time, setTime] = useState(Date.now);
  const [clientNode, setClientNode] = useState('all');
  useEffect(() => {
    const wake = () => setTime(Date.now());
    const timer = setInterval(wake, 1000);
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);
  const health = networkStatus(monitorStore.getSnapshot(), Math.max(Date.now(), time));
  const [target, selectTarget] = useState<SavedNetwork>(),
    [display, showDisplay] = useState(false);
  const pageRef = useRef<Page>('overview');
  const [maintenanceNodeId, setMaintenanceNodeId] = useState('');
  const [connection, setConnection] = useState<ConnectionStatus | null>(null),
    [initializing, setInitializing] = useState(true),
    [page, setPage] = useState<Page>('overview'),
    [sidebar, setSidebar] = useState(false),
    [overview, setOverview] = useState<Overview | null>(null),
    [clients, setClients] = useState<ClientDevice[]>([]),
    [nodes, setNodes] = useState<MeshNode[]>([]),
    [features, setFeatures] = useState<FeatureDefinition[]>([]),
    [selectedFeature, setSelectedFeature] = useState<string | null>(null),
    [selectedClient, setSelectedClient] = useState<ClientDevice | null>(null),
    [selectedNode, setSelectedNode] = useState<MeshNode | null>(null),
    [preview, setPreview] = useState<ChangePreview | null>(null),
    [applying, setApplying] = useState(false),
    [toast, setToast] = useState<Toast | null>(null),
    [offline, setOffline] = useState(false),
    [reloadKey, setReloadKey] = useState(0);
  const refreshRef = useRef<null | (() => Promise<void>)>(null),
    toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    lastError = useRef({ message: '', at: 0 });
  pageRef.current = page;
  const bridge = typeof window.tenda !== 'undefined';
  const notify = useCallback((text: string, kind: Toast['kind'] = 'error') => {
    setToast({ text, kind });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), kind === 'error' ? 9000 : 6500);
  }, []);
  const request: Request = useCallback(
    async <T,>(promise: Promise<Result<T>>): Promise<T> => {
      let result: Result<T>;
      try {
        result = await promise;
      } catch {
        notify('Não foi possível concluir a solicitação. Verifique a conexão e tente novamente.');
        throw new ApiFailure('INTERNAL', 'Falha na comunicação com o aplicativo.');
      }
      if (!result.ok) {
        if (result.error.code === 'AUTH') {
          setConnection(null);
          setOverview(null);
          setClients([]);
          setNodes([]);
          setFeatures([]);
          setPreview(null);
          setSelectedClient(null);
          setSelectedNode(null);
        }
        if (['OFFLINE', 'TIMEOUT'].includes(result.error.code)) setOffline(true);
        if (result.error.message !== lastError.current.message || Date.now() - lastError.current.at > 15000) {
          notify(result.error.message);
          lastError.current = { message: result.error.message, at: Date.now() };
        }
        throw new ApiFailure(result.error.code, result.error.message);
      }
      return result.data;
    },
    [notify],
  );
  useEffect(() => {
    if (!bridge) {
      setInitializing(false);
      return;
    }
    let live = true;
    window.tenda
      .connection()
      .then((result) => {
        if (!live) return;
        if (result.ok) {
          if (result.data.connected) setConnection(result.data);
        } else notify(result.error.message);
      })
      .catch(() => undefined)
      .finally(() => {
        if (live) setInitializing(false);
      });
    return () => {
      live = false;
    };
  }, [bridge]);
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (!connection?.connected || !bridge) return;
    let live = true;
    request(window.tenda.features())
      .then((result) => {
        if (live) setFeatures(result);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [connection?.connected, connection?.model, connection?.mode, bridge, request, reloadKey]);
  useEffect(() => {
    if (!connection?.connected || !bridge) return;
    let disposed = false;
    const update = (state: MonitoringState) => {
      if (disposed || !monitorStore.push(state)) return;
      state = monitorStore.getSnapshot()!;
      setOffline(state.status === 'offline');
      if (state.status === 'auth-required') {
        setConnection(null);
        setOverview(null);
        setClients([]);
        setNodes([]);
        setFeatures([]);
        setPreview(null);
        setSelectedClient(null);
        setSelectedNode(null);
        notify('Sua sessão expirou. Entre novamente para continuar.');
        return;
      }
      if (pageRef.current === 'monitoring') return;
      if (state.overview) {
        setOverview(state.overview);
        setClients(state.clients);
        setNodes(state.nodes);
      }
    };
    const unsubscribe = window.tenda.onMonitoringUpdate(update);
    request(window.tenda.monitoringStatus())
      .then(update)
      .catch(() => undefined);
    // Explicit readback after a write must remain a fresh router query.
    refreshRef.current = async () => {
      const result = await request(window.tenda.overview());
      if (!disposed) {
        setOverview(result);
        setClients(await request(window.tenda.clients()));
      }
    };
    return () => {
      disposed = true;
      unsubscribe();
      refreshRef.current = null;
      monitorStore.clear();
    };
  }, [connection?.connected, connection?.host, connection?.demo, bridge, request, notify]);

  const go = useCallback((id: Page, nodeId?: string) => {
    const snapshot = monitorStore.getSnapshot();
    if (snapshot?.overview) {
      setOverview(snapshot.overview);
      setClients(snapshot.clients);
      setNodes(snapshot.nodes);
    }
    if (id === 'clients') setClientNode(nodeId ?? 'all');
    if (id === 'maintenance') setMaintenanceNodeId(nodeId ?? '');
    setPage(id);
    setSidebar(false);
    setSelectedFeature(null);
  }, []);
  const connected = useCallback(
    (result: ConnectionStatus) => {
      showDisplay(false);
      selectTarget(undefined);
      setConnection(result);
      setOverview(null);
      setClients([]);
      setNodes([]);
      setOffline(false);
      setPage('overview');
      if (!result.demo) notify('Conexão com o roteador estabelecida.', 'success');
    },
    [notify],
  );
  const disconnect = useCallback(async () => {
    try {
      await request(window.tenda.disconnect());
      setConnection(null);
      setOverview(null);
      setClients([]);
      setNodes([]);
      setFeatures([]);
      setPreview(null);
      setOffline(false);
    } catch {
      /* Safe response is displayed. */
    }
  }, [request]);
  const showPreview = useCallback((value: ChangePreview) => setPreview(value), []);
  const closePreview = useCallback(() => {
    if (applying || !preview) return;
    const id = preview.id;
    setPreview(null);
    void window.tenda.cancelChange({ id }).catch(() => undefined);
  }, [applying, preview]);
  const apply = useCallback(
    async (password?: string) => {
      if (!preview || applying) return;
      setApplying(true);
      let result: ApplyResult;
      try {
        result = await request(window.tenda.applyChange({ id: preview.id, password }));
      } catch {
        setPreview(null);
        setReloadKey((key) => key + 1);
        notify(
          'A operação não foi confirmada. Atualize as configurações do roteador antes de tentar novamente.',
          'info',
        );
        setApplying(false);
        return;
      }
      setPreview(null);
      setReloadKey((key) => key + 1);
      if (result.reconnect) {
        let current: ConnectionStatus;
        try {
          current = await request(window.tenda.connection());
        } catch {
          setConnection(null);
          setOverview(null);
          setClients([]);
          setNodes([]);
          notify(
            'A rede ainda não respondeu após a alteração. Reconecte e confira o estado antes de tentar novamente.',
            'info',
          );
          setApplying(false);
          return;
        }
        if (!current.connected) {
          setConnection(null);
          setOverview(null);
          setClients([]);
          setNodes([]);
          notify(
            'A rede ainda não respondeu após a alteração. Reconecte e confira o estado antes de tentar novamente.',
            'info',
          );
          setApplying(false);
          return;
        }
        setConnection(current);
      }
      try {
        await refreshRef.current?.();
      } catch {
        notify(
          'O roteador voltou a responder, mas a leitura atualizada falhou. Confira os valores antes de repetir.',
          'info',
        );
        setApplying(false);
        return;
      }
      notify(
        result.uncertain
          ? `${result.message} O roteador voltou a responder; confira os valores antes de repetir.`
          : result.message,
        result.uncertain ? 'info' : 'success',
      );
      setApplying(false);
    },
    [applying, preview, request, notify],
  );
  const closeClient = useCallback(() => setSelectedClient(null), []),
    closeNode = useCallback(() => setSelectedNode(null), []);
  const selectNode = useCallback((node: MeshNode) => setSelectedNode(node), []);
  const snapshot = monitorStore.getSnapshot();
  const [panel, setPanel] = useState(defaults),
    [find, setFind] = useState(false),
    [query, setQuery] = useState('');
  const epoch = snapshot?.chart?.epoch;
  useEffect(() => {
    setPanel(defaults());
    setFind(false);
    setQuery('');
    if (!connection?.connected || !epoch) return;
    let live = true;
    void request(window.tenda.panelRead())
      .then((p) => {
        if (live) setPanel(p);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [connection?.connected, epoch, request]);
  const save = (p: Panel) => {
    void request(window.tenda.panelSave(p))
      .then((next) => {
        if (epoch === monitorStore.getSnapshot()?.chart?.epoch) setPanel(next);
      })
      .catch(() => {});
  };
  useEffect(() => {
    if (!connection?.connected) return;
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('[role=dialog]')) return;
      if (e.ctrlKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setFind(true);
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        void window.tenda.monitoringStatus().then((result) => {
          if (result.ok) monitorStore.push(result.data);
        });
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [connection?.connected]);
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!connection?.connected || !epoch || display) return;
    let live = true;
    const count = async () => {
      const r = await window.tenda.inbox();
      if (!r.ok || !live) return;
      const seen = new Set(r.data.read);
      setUnread(r.data.alerts.filter((a) => !seen.has(a.id)).length);
    };
    void count();
    const t = setInterval(count, 30000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [connection?.connected, page, epoch, display]);
  useEffect(() => {
    document.querySelector('.nav-item.active')?.scrollIntoView({ block: 'nearest' });
    window.scrollTo(0, 0);
  }, [page]);
  const pageInfo = navigation.find((item) => item.id === page)!;

  if (initializing)
    return (
      <main className="fatal-screen">
        <div className="brand-mark">t</div>
        <Spinner />
        <p>Preparando seu painel…</p>
      </main>
    );
  if (!connection?.connected)
    return (
      <>
        <Login
          key={target?.key}
          target={target}
          cancel={() => selectTarget(undefined)}
          bridge={bridge}
          request={request}
          onConnected={connected}
        />
        {toast && <ToastMessage toast={toast} onClose={() => setToast(null)} />}
      </>
    );
  if (display)
    return (
      <Display
        exit={() =>
          void window.tenda.leaveDisplay().then((r) => {
            if (r.ok) showDisplay(false);
          })
        }
      />
    );
  return (
    <div
      className={[
        'app-shell',
        panel.compact ? 'compact-ui' : '',
        panel.collapsed ? 'folded' : '',
        panel.private ? 'privacy' : '',
        'theme-' + panel.theme,
      ].join(' ')}
    >
      {sidebar && (
        <button className="sidebar-backdrop" aria-label="Fechar menu" onClick={() => setSidebar(false)} />
      )}
      <aside className={`sidebar ${sidebar ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-word">
            tenda<span>WiFi Desktop</span>
          </div>
          <Badge>LOCAL</Badge>
        </div>
        <div className="workspace">
          <div className="workspace-icon">
            <Router size={23} />
          </div>
          <div>
            <strong>{connection.model || 'RX27 Pro'}</strong>
            <span title={connection.demo ? 'Rede de demonstração' : connection.host}>
              <StatusDot online={!offline} />
              {connection.demo ? 'Rede de demonstração' : connection.host}
            </span>
          </div>
          <ChevronRight size={15} />
        </div>
        <nav aria-label="Navegação principal">
          {(
            [
              ['Principal', 'overview', 'monitoring', 'mesh', 'clients'],
              ['Inteligência', 'diagnose', 'incidents', 'speed', 'allowance', 'reports'],
              ['Configurações', 'wifi', 'network', 'security', 'system'],
              ['Gerenciamento', 'maintenance', 'protection', 'networks', 'notifications', 'logs', 'settings'],
            ] as const
          ).map(([group, ...pages]) => (
            <div key={group}>
              <div className="nav-caption settings-caption">{group.toUpperCase()}</div>
              {pages.map((id) => {
                const item = navigation.find((n) => n.id === id)!;
                return (
                  <button
                    className={'nav-item ' + (page === id ? 'active' : '')}
                    key={id}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={page === id ? 'page' : undefined}
                    onClick={() => go(id)}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                    {id === 'clients' && overview && <SidebarClientBadge />}
                    {id === 'notifications' && unread > 0 && <small>{unread}</small>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-privacy">
            <ShieldCheck size={19} />
            <div>
              <strong>Seu controle. Sua rede.</strong>
              <span>Gerenciamento pela rede local</span>
            </div>
          </div>
          <button className="disconnect-button" onClick={() => void disconnect()}>
            <LogOut size={17} />
            Encerrar sessão
          </button>
          <div className="sidebar-version">
            <span>WiFi Desktop</span>
            <span>v{appVersion}</span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button menu-button"
              aria-label="Abrir menu"
              onClick={() => setSidebar(true)}
            >
              <Menu size={21} />
            </button>
            <button
              className="icon-button fold"
              title="Recolher menu"
              onClick={() => save({ ...panel, collapsed: !panel.collapsed })}
            >
              <PanelLeft size={18} />
            </button>
            <span>Meu roteador</span>
            <ChevronRight size={12} />
            <strong>{pageInfo.label}</strong>
          </div>
          <div className="topbar-right">
            <button className="icon-button" aria-label="Notificações" onClick={() => go('notifications')}>
              <Bell size={17} />
              {unread > 0 && <small className="counter">{Math.min(unread, 99)}</small>}
            </button>
            <button className="btn secondary small" onClick={() => setFind(true)}>
              <Search size={15} />
              Ctrl K
            </button>
            <button
              className="icon-button"
              aria-label="Tela cheia"
              onClick={() =>
                void (
                  document.fullscreenElement
                    ? document.exitFullscreen()
                    : document.documentElement.requestFullscreen()
                ).catch(() => notify('Tela cheia indisponível'))
              }
            >
              <Maximize size={17} />
            </button>
            {connection.demo && <Badge tone="orange">DEMONSTRAÇÃO</Badge>}
            <span className={`live-connection ${offline ? 'disconnected' : ''}`}>
              <StatusDot online={!offline} />
              {offline ? 'Sem comunicação' : health.live ? 'Conectado localmente' : health.label}
            </span>
            <button
              className="icon-button"
              aria-label="Bloquear painel"
              onClick={() => void window.tenda.lockPanel()}
            >
              <ShieldCheck size={18} />
            </button>
          </div>
        </header>
        <main className="page-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                {page === 'overview' ? 'BEM-VINDO AO SEU PAINEL' : 'TENDA WIFI DESKTOP'}
              </div>
              <h1>
                {pageInfo.label}
                {page === 'overview' && <span className="heading-dot" />}
              </h1>
              <p>{pageInfo.description}</p>
            </div>
          </div>

          {offline && (
            <div className="notice danger-notice">
              <CircleAlert size={18} />
              <p>
                Não foi possível atualizar a rede. Os valores abaixo são da última consulta bem-sucedida.
                Verifique sua conexão com o roteador.
              </p>
            </div>
          )}
          {page === 'overview' &&
            (snapshot?.overview ? (
              <Home
                panel={panel}
                health={health}
                state={snapshot!}
                onPage={go}
                onClient={setSelectedClient}
                onNode={selectNode}
              />
            ) : (
              <DashboardSkeleton />
            ))}
          {(page === 'monitoring' || page === 'reports') && (
            <Monitoring
              key={page}
              initial={page === 'reports' ? 'reports' : 'overview'}
              request={request}
              onEdit={setSelectedClient}
            />
          )}
          {page === 'mesh' && <MeshPage nodes={nodes} onSelect={selectNode} />}
          {page === 'clients' && (
            <ClientsPage
              key={clientNode}
              initialNode={clientNode}
              devices={clients}
              nodes={nodes}
              onEdit={setSelectedClient}
            />
          )}
          {(['wifi', 'network', 'security', 'system'] as string[]).includes(page) && (
            <FeatureGroup
              group={page as FeatureDefinition['group']}
              definitions={features}
              selectedId={selectedFeature}
              onSelect={setSelectedFeature}
              request={request}
              onPreview={showPreview}
              reloadKey={reloadKey}
            />
          )}
          {page === 'maintenance' && (
            <Maintenance
              nodes={nodes}
              initialNodeId={maintenanceNodeId}
              connection={connection}
              request={request}
              onPreview={showPreview}
            />
          )}
          {page === 'logs' && <LogsPage request={request} reloadKey={reloadKey} />}
          {(page === 'diagnose' || page === 'incidents') && snapshot?.overview && (
            <Diagnostics s={snapshot} go={go} history={page === 'incidents'} />
          )}
          {['speed', 'allowance', 'notifications'].includes(page) && snapshot && (
            <Usage key={page} s={snapshot} go={go} page={page} />
          )}
          {page === 'protection' && <Protection demo={connection.demo} go={go} />}
          {page === 'networks' && (
            <Networks
              demo={connection.demo}
              hidden={panel.private}
              swap={(n) => {
                selectTarget(n);
                void disconnect();
              }}
              preview={showPreview}
              display={() =>
                void request(window.tenda.enterDisplay())
                  .then(() => showDisplay(true))
                  .catch(() => {})
              }
            />
          )}
          {page === 'settings' && <Personalize panel={panel} save={save} />}
          {find && (
            <Modal title="Buscar no painel" onClose={() => setFind(false)}>
              <div className="modal-body">
                <input
                  autoFocus
                  aria-label="Pesquisar"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {navigation
                  .filter((n) => (n.label + ' ' + n.description).toLowerCase().includes(query.toLowerCase()))
                  .map((n) => (
                    <button
                      key={n.id}
                      className="line"
                      onClick={() => {
                        go(n.id);
                        setFind(false);
                        setQuery('');
                      }}
                    >
                      {n.label}
                      {n.icon}
                    </button>
                  ))}
              </div>
            </Modal>
          )}
          <footer className="page-footer">
            <span>
              <ShieldCheck size={13} />
              Comunicação direta com o roteador
            </span>
            <span>
              {connection.model} <i />
              {connection.firmware || 'Firmware não informado'}
            </span>
          </footer>
        </main>
      </div>
      {toast && <ToastMessage toast={toast} onClose={() => setToast(null)} />}
      {selectedClient && (
        <ClientEditor
          device={selectedClient}
          request={request}
          onClose={closeClient}
          onPreview={showPreview}
        />
      )}
      {selectedNode && (
        <NodeDetail
          key={selectedNode.id}
          node={nodes.find((node) => node.id === selectedNode.id) ?? selectedNode}
          available={!offline && nodes.some((node) => node.id === selectedNode.id)}
          request={request}
          onClose={closeNode}
          onClients={() => go('clients', selectedNode.id)}
          onMaintenance={() => go('maintenance', selectedNode.id)}
          onPreview={showPreview}
        />
      )}
      {preview && (
        <PreviewDialog
          preview={preview}
          applying={applying}
          onClose={closePreview}
          demo={connection.demo}
          onApply={(password) => void apply(password)}
        />
      )}
    </div>
  );
}

function Login({
  target,
  cancel,
  bridge,
  request,
  onConnected,
}: {
  target?: SavedNetwork;
  cancel: () => void;
  bridge: boolean;
  request: Request;
  onConnected: (connection: ConnectionStatus) => void;
}) {
  const [remember, rememberMe] = useState(false);
  const [host, setHost] = useState(target?.host ?? '192.168.0.1'),
    [password, setPassword] = useState(''),
    [busy, setBusy] = useState<'connect' | 'demo' | ''>('');
  const connect = async (event: FormEvent) => {
    event.preventDefault();
    if (!bridge || busy) return;
    setBusy('connect');
    try {
      const current = password;
      setPassword('');
      onConnected(
        await request(
          window.tenda.connect({ host: host.trim(), password: current, remember, expected: target?.key }),
        ),
      );
    } catch {
      /* Error is shown centrally; password has been discarded. */
    } finally {
      setBusy('');
    }
  };
  const demo = async () => {
    setBusy('demo');
    setPassword('');
    try {
      onConnected(await request(window.tenda.demo()));
    } catch {
      /* Display validated response. */
    } finally {
      setBusy('');
    }
  };
  return (
    <main className="login-shell">
      <div className="login-brand">
        <span className="brand-word">
          tenda<span>WiFi Desktop</span>
        </span>
        <Badge>REDE LOCAL</Badge>
      </div>
      <section className="login-visual">
        <div className="login-visual-copy">
          <div className="eyebrow">MAIS CONTROLE. MAIS CONEXÃO.</div>
          <h1>
            Sua rede,
            <br />
            <span>do seu jeito.</span>
          </h1>
          <p>
            Um novo olhar para o seu roteador.
            <br />
            Acompanhe, configure e cuide de cada conexão.
          </p>
        </div>
        <WifiMark />
        <div className="login-visual-footer">
          <span>
            <Network size={16} />
            Mesh inteligente
          </span>
          <span>
            <ShieldCheck size={16} />
            Controle local
          </span>
          <span>
            <Activity size={16} />
            Em tempo real
          </span>
        </div>
      </section>
      <section className="login-panel">
        <div className="login-form-wrap">
          <div className="login-router-icon">
            <Router size={30} strokeWidth={1.6} />
          </div>
          <div className="eyebrow">SEU CENTRO DE CONEXÕES</div>
          <h2>Conecte seu roteador</h2>
          <p className="login-description">
            Use a senha de administração do seu Tenda para acessar o painel.
          </p>
          {bridge ? (
            <>
              <form onSubmit={(event) => void connect(event)}>
                {target && (
                  <button type="button" className="chip" onClick={cancel}>
                    Cancelar troca para {target.name}
                  </button>
                )}
                <label htmlFor="router-host">Endereço do roteador</label>
                <div className="input-with-icon">
                  <Globe2 size={17} />
                  <input
                    id="router-host"
                    readOnly={!!target}
                    value={host}
                    onChange={(event) => setHost(event.target.value)}
                    placeholder="192.168.0.1"
                    autoComplete="off"
                    spellCheck={false}
                    inputMode="decimal"
                    required
                    maxLength={15}
                    disabled={Boolean(busy)}
                  />
                </div>
                <label htmlFor="router-password">Senha de administração</label>
                <div className="input-with-icon">
                  <ShieldCheck size={17} />
                  <input
                    id="router-password"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Digite a senha do roteador"
                    autoComplete="current-password"
                    required
                    minLength={1}
                    maxLength={63}
                    disabled={Boolean(busy)}
                  />
                </div>
                <label className="login-security">
                  <input
                    style={{ width: 16, minHeight: 16 }}
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => rememberMe(e.target.checked)}
                  />
                  Lembrar e entrar automaticamente pelo Windows
                </label>
                <button className="btn primary full login-submit" disabled={Boolean(busy)} type="submit">
                  {busy === 'connect' ? <Spinner small /> : null}
                  {busy === 'connect' ? 'Conectando…' : 'Acessar meu painel'}
                  {busy !== 'connect' && <ArrowRight size={17} />}
                </button>
              </form>
              <div className="login-divider">
                <span>ou conheça o painel</span>
              </div>
              <button className="btn secondary full" onClick={() => void demo()} disabled={Boolean(busy)}>
                {busy === 'demo' ? <Spinner small /> : <LayoutDashboard size={17} />}Explorar demonstração
              </button>
              <div className="login-local-note">
                <CircleAlert size={15} />
                <p>
                  Conecte este computador à rede do roteador. A comunicação do equipamento utiliza HTTP na
                  rede local.
                </p>
              </div>
            </>
          ) : (
            <div className="notice amber bridge-missing">
              <CircleAlert size={20} />
              <div>
                <strong>Abra pelo aplicativo Windows</strong>
                <p>
                  O acesso ao roteador está disponível no executável Tenda WiFi Desktop. Esta página não
                  estabelece uma conexão sozinha.
                </p>
              </div>
            </div>
          )}
          <div className="login-compatible">
            <span className="compatibility-dot" />
            Desenvolvido para RX27 Pro · Firmware V16.03.28.20
          </div>
        </div>
        <div className="login-copyright">
          Tenda WiFi Desktop <span>Gerenciador independente para uso pessoal</span>
        </div>
      </section>
    </main>
  );
}

function DashboardSkeleton() {
  return (
    <div className="dashboard-skeleton">
      <div className="skeleton health-skeleton" />
      <div className="metrics-grid">
        {[0, 1, 2, 3].map((item) => (
          <div className="skeleton metric-skeleton" key={item} />
        ))}
      </div>
      <div className="skeleton large-skeleton">
        <Spinner />
        <span>Consultando sua rede…</span>
      </div>
    </div>
  );
}
function MeshPage({ nodes, onSelect }: { nodes: MeshNode[]; onSelect: (node: MeshNode) => void }) {
  return (
    <div className="mesh-page">
      <section className="card mesh-full">
        <CardTitle
          title="Como sua rede está conectada"
          subtitle="Selecione um roteador para ver mais informações"
          icon={<Network size={18} />}
          action={
            <Badge tone={nodes.some((n) => !n.online) ? 'orange' : nodes.length ? 'green' : 'muted'}>
              {nodes.filter((node) => node.online).length} de {nodes.length} online
            </Badge>
          }
        />
        <MeshMap nodes={nodes} onSelect={onSelect} />
      </section>
      <div className="mesh-node-grid">
        {nodes.map((node) => (
          <button className="card mesh-node-card" key={node.id} onClick={() => onSelect(node)}>
            <div className="mesh-node-top">
              <span className={`mesh-device-icon ${node.primary ? 'primary-node' : ''}`}>
                <Router size={27} />
              </span>
              <Badge tone={node.online ? 'green' : 'muted'}>
                <StatusDot online={node.online} />
                {node.online ? 'Online' : 'Offline'}
              </Badge>
            </div>
            <h3>{node.name}</h3>
            <p>{node.model || (node.primary ? 'Roteador principal' : 'Nó secundário')}</p>
            <div className="mesh-node-meta">
              <span>
                <Users size={14} />
                {node.clients} dispositivos
              </span>
              <span>{node.primary ? 'Principal' : node.quality || 'Mesh'}</span>
            </div>
            <div className="mesh-node-bottom">
              <span>{node.ip || 'Endereço não informado'}</span>
              <ArrowRight size={15} />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
function PreviewDialog({
  demo,
  preview,
  applying,
  onClose,
  onApply,
}: {
  preview: ChangePreview;
  applying: boolean;
  onClose: () => void;
  demo: boolean;
  onApply: (password?: string) => void;
}) {
  const [password, enter] = useState('');
  const [accepted, setAccepted] = useState(false),
    [typed, setTyped] = useState(''),
    [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const remaining = Math.max(0, Math.ceil((Date.parse(preview.expiresAt) - now) / 1000)),
    destructive = preview.risk === 'destructive';
  return (
    <Modal title={preview.title} subtitle="Confira a operação antes de aplicar ao roteador" onClose={onClose}>
      <div className="modal-body">
        <div className={`preview-risk ${destructive ? 'destructive' : ''}`}>
          <CircleAlert size={21} />
          <div>
            <strong>
              {destructive
                ? 'Esta operação remove ou substitui configurações'
                : preview.risk === 'disconnect'
                  ? 'A conexão com a rede pode ser interrompida'
                  : preview.risk === 'security'
                    ? 'Esta operação altera o acesso à rede'
                    : 'As alterações serão enviadas ao roteador'}
            </strong>
            <p>{preview.warning || 'Aplique somente após conferir os valores abaixo.'}</p>
          </div>
        </div>
        <ul className="preview-summary">
          {preview.summary.map((line, index) => (
            <li key={index}>
              <span>{String(index + 1).padStart(2, '0')}</span>
              <p>{line}</p>
            </li>
          ))}
        </ul>
        {destructive ? (
          <div className="field destructive-confirmation">
            <label htmlFor="destructive-confirm">Digite CONFIRMAR para continuar</label>
            <input
              id="destructive-confirm"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              disabled={applying}
            />
          </div>
        ) : (
          <label className="confirmation-check">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(event) => setAccepted(event.target.checked)}
              disabled={applying}
            />
            <span>Conferi os valores e quero aplicar esta operação.</span>
          </label>
        )}
        {!demo && (
          <label className="field">
            Confirme a senha desta sessão
            <input
              type="password"
              autoComplete="off"
              maxLength={63}
              value={password}
              onChange={(e) => enter(e.target.value)}
            />
          </label>
        )}
        <div className={`preview-expiry ${remaining === 0 ? 'red-text' : ''}`}>
          <Clock3 size={13} />
          {remaining
            ? `Revisão válida por ${remaining}s`
            : 'Esta revisão expirou. Feche e revise a operação novamente.'}
        </div>
      </div>
      <div className="modal-footer">
        <button className="btn secondary" onClick={onClose} disabled={applying}>
          Cancelar
        </button>
        <button
          className={`btn ${destructive ? 'danger' : 'primary'}`}
          onClick={() => onApply(demo ? undefined : password)}
          disabled={
            (!demo && !password) ||
            applying ||
            remaining === 0 ||
            (destructive ? typed !== 'CONFIRMAR' : !accepted)
          }
        >
          {applying ? <Spinner small /> : <Check size={16} />}
          {applying ? 'Aplicando…' : destructive ? 'Confirmar operação' : 'Confirmar e aplicar'}
        </button>
      </div>
    </Modal>
  );
}
function ToastMessage({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  return (
    <div className={`toast ${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'}>
      {toast.kind === 'error' ? (
        <CircleAlert size={19} />
      ) : toast.kind === 'success' ? (
        <CircleCheck size={19} />
      ) : (
        <Bell size={19} />
      )}
      <p>{toast.text}</p>
      <button className="icon-button" aria-label="Fechar aviso" onClick={onClose}>
        <X size={16} />
      </button>
    </div>
  );
}
