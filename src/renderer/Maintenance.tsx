import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpToLine,
  Check,
  Download,
  FileCheck2,
  FileUp,
  KeyRound,
  ListRestart,
  Network,
  Plus,
  Power,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type {
  ActionRequest,
  AuditEntry,
  ChangePreview,
  ConnectionStatus,
  MaintenanceStatus,
  MeshNode,
  SelectedFile,
} from '../shared/types';
import { withMaintenanceTarget } from '../shared/types';
import { Badge, CardTitle, Empty, Field, Spinner, formatBytes, timeLabel } from './components';
import type { Request } from './FeatureEditor';

export function Maintenance({
  nodes,
  initialNodeId = '',
  connection,
  request,
  onPreview,
}: {
  nodes: MeshNode[];
  initialNodeId?: string;
  connection: ConnectionStatus;
  request: Request;
  onPreview: (preview: ChangePreview) => void;
}) {
  const [nodeId, setNodeId] = useState(initialNodeId),
    [busy, setBusy] = useState(''),
    [file, setFile] = useState<SelectedFile | null>(null),
    [serial, setSerial] = useState(''),
    [oldPassword, setOldPassword] = useState(''),
    [newPassword, setNewPassword] = useState(''),
    [confirmPassword, setConfirmPassword] = useState('');
  const [passphrase, keyInput] = useState(''),
    [message, show] = useState('');
  const secure = async (save: boolean) => {
    if (busy || passphrase.length < 12) return;
    setBusy('protected');
    show('');
    keyInput('');
    try {
      if (save) {
        const r = await request(window.tenda.backup({ passphrase }));
        show(r.saved ? 'Backup protegido salvo.' : 'Cancelado.');
      } else {
        setFile(null);
        setFile(await request(window.tenda.selectFile({ kind: 'configuration', passphrase })));
      }
    } catch {
    } finally {
      setBusy('');
    }
  };
  const [status, setStatus] = useState<MaintenanceStatus>({ firmware: [], discovered: [] });
  useEffect(() => {
    let stopped = false,
      running = false,
      timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      if (running || stopped) return;
      running = true;
      const started = performance.now();
      let failed = false;
      try {
        const result = await request(window.tenda.maintenanceStatus());
        if (!stopped) setStatus(result);
      } catch {
        failed = true; /* Preserve last confirmed maintenance state. */
      } finally {
        running = false;
        if (!stopped)
          timer = setTimeout(
            () => {
              void poll();
            },
            document.hidden || failed ? 15000 : Math.max(0, 1000 - (performance.now() - started)),
          );
      }
    };
    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [request]);
  const selectedNode = nodeId
    ? nodes.find((node) => node.id === nodeId)
    : (nodes.find((node) => node.primary) ?? nodes[0]);
  const selectedFirmware = status.firmware.find((item) => item.nodeId === selectedNode?.id);
  const action = async (input: ActionRequest) => {
    if (
      ['reboot', 'reset', 'firmware', 'checkFirmware', 'upgradeOnline'].includes(input.action) &&
      !selectedNode
    )
      return;
    setBusy(input.action);
    try {
      onPreview(await request(window.tenda.prepareAction(withMaintenanceTarget(input, selectedNode?.id))));
      if (input.action === 'changePassword') {
        setOldPassword('');
        setNewPassword('');
        setConfirmPassword('');
      }
    } catch {
      /* Application displays safe backend error. */
    } finally {
      setBusy('');
    }
  };
  const select = async (kind: SelectedFile['kind']) => {
    setBusy(`select-${kind}`);
    try {
      setFile(await request(window.tenda.selectFile({ kind })));
    } catch {
      /* Application displays error. */
    } finally {
      setBusy('');
    }
  };
  const backup = async () => {
    setBusy('backup');
    try {
      await request(window.tenda.backup());
    } catch {
      /* Application displays error. */
    } finally {
      setBusy('');
    }
  };
  const actionButton = (
    name: string,
    icon: React.ReactNode,
    label: string,
    handler: () => void,
    danger = false,
  ) => (
    <button
      className={`btn ${danger ? 'danger-outline' : 'secondary'}`}
      disabled={
        Boolean(busy) ||
        (['reboot', 'reset', 'checkFirmware'].includes(name) && !selectedNode) ||
        (['reboot', 'reset'].includes(name) && !selectedNode?.online)
      }
      onClick={handler}
    >
      {busy === name ? <Spinner small /> : icon}
      {label}
    </button>
  );
  return (
    <div className="maintenance-page">
      <div className="notice">
        <ShieldAlert size={18} />
        <p>
          As ações de manutenção podem desconectar dispositivos. Revise a operação antes de confirmar e
          mantenha o roteador ligado durante atualizações.
        </p>
      </div>
      <section className="card target-card">
        <div className="card-title-wrap">
          <span className="card-title-icon">
            <Network size={19} />
          </span>
          <div>
            <h2>Equipamento selecionado</h2>
            <p>Escolha o nó para ações que permitem seleção individual.</p>
          </div>
        </div>
        <select
          aria-label="Equipamento para manutenção"
          value={nodeId || selectedNode?.id || ''}
          onChange={(event) => setNodeId(event.target.value)}
        >
          {nodeId && !selectedNode && (
            <option value={nodeId} disabled>
              Nó selecionado indisponível
            </option>
          )}
          {nodes.map((node) => (
            <option value={node.id} key={node.id}>
              {node.name}
              {node.primary ? ' · Principal' : ''}
            </option>
          ))}
        </select>
      </section>
      <div className="maintenance-grid">
        <section className="card maintenance-card">
          <div className="action-card-icon blue">
            <Power size={23} />
          </div>
          <h2>Reiniciar equipamento</h2>
          <p>
            Reinicia o nó selecionado. As configurações são preservadas, mas a conexão ficará indisponível
            durante a reinicialização.
          </p>
          {actionButton('reboot', <Power size={15} />, 'Reiniciar', () => void action({ action: 'reboot' }))}
        </section>
        <section className="card maintenance-card">
          <div className="action-card-icon green">
            <Radio size={23} />
          </div>
          <h2>Otimizar a malha</h2>
          <p>
            Solicita ao roteador a otimização da rede Mesh. Os dispositivos podem trocar de nó durante a
            operação.
          </p>
          {actionButton(
            'meshOptimize',
            <Network size={15} />,
            'Otimizar rede',
            () => void action({ action: 'meshOptimize' }),
          )}
        </section>
        <section className="card maintenance-card">
          <div className="action-card-icon orange">
            <Download size={23} />
          </div>
          <h2>Cópia de segurança</h2>
          <p>
            Salve uma cópia das configurações do roteador principal. O arquivo pode conter senhas: guarde-o em
            um local protegido.
          </p>
          {actionButton('backup', <Download size={15} />, 'Salvar backup', () => void backup())}
        </section>
      </div>
      <div className="maintenance-two">
        <section className="card form-card">
          <CardTitle
            title="Atualização de firmware"
            subtitle={`${connection.model} · ${connection.firmware || 'Versão não informada'}`}
            icon={<ArrowUpToLine size={19} />}
          />
          <p className="section-copy">
            Consulte novas versões ou selecione um firmware oficial compatível com o equipamento. O envio só
            começa após a confirmação.
          </p>
          {status.firmware.length > 0 && (
            <div className="firmware-status-list">
              {status.firmware.map((item) => (
                <div key={item.nodeId}>
                  <div>
                    <strong>{item.name}</strong>
                    <span>{item.current || 'Versão atual não informada'}</span>
                  </div>
                  <div>
                    <Badge tone={item.available ? 'orange' : 'muted'}>
                      {item.status === 'detecting'
                        ? 'Verificando…'
                        : item.status === 'upgrading'
                          ? 'Atualizando…'
                          : item.available
                            ? 'Nova versão'
                            : item.latest
                              ? 'Verificado'
                              : 'Não consultado'}
                    </Badge>
                    {item.latest && <small>{item.latest}</small>}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="button-group wrap">
            {actionButton(
              'checkFirmware',
              <Search size={15} />,
              'Verificar versões',
              () => void action({ action: 'checkFirmware' }),
            )}
            <button
              className="btn secondary"
              disabled={
                Boolean(busy) || !selectedFirmware?.available || selectedFirmware.status === 'upgrading'
              }
              onClick={() => void action({ action: 'upgradeOnline' })}
            >
              {busy === 'upgradeOnline' ? <Spinner small /> : <Download size={15} />}Atualizar online
            </button>
            <button
              className="btn secondary"
              disabled={Boolean(busy) || selectedNode?.primary === false}
              onClick={() => void select('firmware')}
            >
              {busy === 'select-firmware' ? <Spinner small /> : <FileUp size={15} />}Selecionar .bin
            </button>
          </div>
          {selectedNode?.primary === false && (
            <p className="inline-hint">
              A atualização por arquivo está disponível para o roteador principal. Para este nó, consulte as
              versões online.
            </p>
          )}
          {file?.kind === 'firmware' && (
            <SelectedFileCard
              file={file}
              onRemove={() => setFile(null)}
              onApply={() => void action({ action: 'firmware', fileId: file.id })}
              disabled={Boolean(busy) || selectedNode?.primary === false}
              label="Revisar atualização"
            />
          )}
        </section>
        <section className="card form-card">
          <CardTitle
            title="Restaurar configurações"
            subtitle="Recuperar uma cópia de segurança"
            icon={<RotateCcw size={19} />}
          />
          <p className="section-copy">
            A restauração substitui as configurações atuais e pode alterar o endereço de acesso, as redes
            Wi-Fi e a senha do roteador.
          </p>
          {actionButton(
            'select-configuration',
            <FileUp size={15} />,
            'Selecionar backup .cfg',
            () => void select('configuration'),
          )}
          {file?.kind === 'configuration' && (
            <SelectedFileCard
              file={file}
              onRemove={() => setFile(null)}
              onApply={() => void action({ action: 'restore', fileId: file.id })}
              disabled={Boolean(busy)}
              label="Revisar restauração"
            />
          )}
        </section>
      </div>
      <div className="maintenance-two">
        <section className="card form-card">
          <CardTitle
            title="Adicionar nó Mesh"
            subtitle="Expanda a cobertura da sua rede"
            icon={<Plus size={19} />}
          />
          <p className="section-copy">
            Ligue o novo nó perto do roteador principal. Você pode solicitar uma busca ou informar o número de
            série do equipamento.
          </p>
          <Field
            definition={{
              key: 'serial',
              label: 'Número de série do novo nó',
              type: 'text',
              max: 64,
              placeholder: 'Informe o número de série',
            }}
            value={serial}
            onChange={(value) => setSerial(String(value))}
          />
          {status.discovered.length > 0 && (
            <div className="discovered-nodes">
              <span>Nós encontrados</span>
              {status.discovered.map((item) => (
                <button
                  type="button"
                  className={serial === item.serial ? 'selected' : ''}
                  key={item.serial}
                  onClick={() => setSerial(item.serial)}
                >
                  <Radio size={16} />
                  <div>
                    <strong>{item.name || 'Novo nó Mesh'}</strong>
                    <small>{item.serial}</small>
                  </div>
                  {serial === item.serial ? <Check size={14} /> : <Plus size={14} />}
                </button>
              ))}
            </div>
          )}
          <div className="button-group wrap">
            {actionButton(
              'meshScan',
              <Search size={15} />,
              'Buscar nós',
              () => void action({ action: 'meshScan' }),
            )}
            <button
              className="btn secondary"
              disabled={Boolean(busy) || !serial.trim()}
              onClick={() => void action({ action: 'meshAdd', nodeSerial: serial.trim() })}
            >
              {busy === 'meshAdd' ? <Spinner small /> : <Plus size={15} />}Adicionar por série
            </button>
          </div>
        </section>
        <section className="card form-card">
          <CardTitle
            title="Senha de administração"
            subtitle="Acesso ao painel do roteador"
            icon={<KeyRound size={19} />}
          />
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void action({ action: 'changePassword', oldPassword, newPassword, confirmPassword });
            }}
          >
            <div className="password-fields">
              <Field
                definition={{
                  key: 'oldPassword',
                  label: 'Senha atual',
                  type: 'password',
                  required: true,
                  max: 32,
                  placeholder: 'Senha de acesso atual',
                }}
                value={oldPassword}
                onChange={(value) => setOldPassword(String(value))}
              />
              <Field
                definition={{
                  key: 'newPassword',
                  label: 'Nova senha',
                  type: 'password',
                  required: true,
                  max: 32,
                  placeholder: 'Digite uma nova senha',
                }}
                value={newPassword}
                onChange={(value) => setNewPassword(String(value))}
              />
              <Field
                definition={{
                  key: 'confirmPassword',
                  label: 'Confirmar nova senha',
                  type: 'password',
                  required: true,
                  max: 32,
                  placeholder: 'Repita a nova senha',
                }}
                value={confirmPassword}
                onChange={(value) => setConfirmPassword(String(value))}
              />
            </div>
            <button
              className="btn secondary"
              disabled={Boolean(busy) || !oldPassword || !newPassword || newPassword !== confirmPassword}
              type="submit"
            >
              {busy === 'changePassword' ? <Spinner small /> : <KeyRound size={15} />}Revisar nova senha
            </button>
          </form>
        </section>
      </div>
      <section className="card sheet">
        <h2>Backup protegido</h2>
        <p>
          A senha é indispensável para recuperar o arquivo .tbackup. Use o mesmo modelo e firmware. A seleção
          abre a revisão na seção Restaurar configurações.
        </p>
        <div className="tools">
          <input
            type="password"
            aria-label="Senha do backup"
            placeholder="Mínimo de 12 caracteres"
            autoComplete="off"
            value={passphrase}
            maxLength={128}
            onChange={(e) => keyInput(e.target.value)}
          />
          <button
            className="btn secondary"
            disabled={!!busy || passphrase.length < 12}
            onClick={() => void secure(true)}
          >
            Salvar criptografado
          </button>
          <button
            className="btn secondary"
            disabled={!!busy || passphrase.length < 12}
            onClick={() => void secure(false)}
          >
            Abrir .tbackup
          </button>
          {message}
        </div>
      </section>
      <section className="card danger-zone">
        <div>
          <div className="eyebrow red-text">Configurações de fábrica</div>
          <h2>Restaurar o equipamento selecionado</h2>
          <p>
            Remove as configurações personalizadas. Restaurar o nó principal interrompe toda a rede e exige
            uma nova configuração.
          </p>
        </div>
        {actionButton(
          'reset',
          <RotateCcw size={15} />,
          'Restaurar padrão de fábrica',
          () => void action({ action: 'reset' }),
          true,
        )}
      </section>
    </div>
  );
}

function SelectedFileCard({
  file,
  onRemove,
  onApply,
  disabled,
  label,
}: {
  file: SelectedFile;
  onRemove: () => void;
  onApply: () => void;
  disabled: boolean;
  label: string;
}) {
  return (
    <div className="selected-file">
      <div className="selected-file-top">
        <FileCheck2 size={20} />
        <div>
          <strong>{file.name}</strong>
          <span>{formatBytes(file.size)}</span>
        </div>
        <button
          className="icon-button"
          aria-label="Remover arquivo selecionado"
          onClick={onRemove}
          disabled={disabled}
        >
          <Trash2 size={15} />
        </button>
      </div>
      <div className="file-checksum">
        <span>SHA-256</span>
        <code>{file.sha256}</code>
      </div>
      <button className="btn primary full" onClick={onApply} disabled={disabled}>
        {label}
        <ArrowRight size={15} />
      </button>
    </div>
  );
}

export function LogsPage({ request, reloadKey }: { request: Request; reloadKey: number }) {
  const [router, setRouter] = useState(''),
    [audit, setAudit] = useState<AuditEntry[]>([]),
    [loading, setLoading] = useState(true),
    [tab, setTab] = useState('router'),
    [error, setError] = useState(false),
    [query, setQuery] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const result = await request(window.tenda.logs());
      setRouter(result.router);
      setAudit(result.audit);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [request]);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);
  const filtered = router
    .split('\n')
    .filter((line) => !query || line.toLowerCase().includes(query.toLowerCase()))
    .join('\n');
  return (
    <section className="card logs-card">
      <CardTitle
        title="Registros de atividade"
        subtitle="Diagnóstico do roteador e operações desta sessão"
        icon={<ListRestart size={18} />}
        action={
          <button className="btn secondary small" disabled={loading} onClick={() => void load()}>
            {loading ? <Spinner small /> : <RefreshCw size={14} />}Atualizar
          </button>
        }
      />
      <div className="tabs">
        <button className={tab === 'router' ? 'active' : ''} onClick={() => setTab('router')}>
          Roteador
        </button>
        <button className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}>
          Atividade do aplicativo<span>{audit.length}</span>
        </button>
      </div>
      {loading ? (
        <div className="loading-panel">
          <Spinner />
          <span>Consultando registros…</span>
        </div>
      ) : error ? (
        <Empty
          title="Não foi possível consultar os registros"
          text="Tente novamente após verificar a conexão."
        />
      ) : tab === 'router' ? (
        <>
          <div className="log-search">
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Filtrar registros"
              placeholder="Filtrar registros…"
            />
          </div>
          <pre className="log-content">
            {filtered || (query ? 'Nenhum registro corresponde à busca.' : 'Nenhum registro disponível.')}
          </pre>
        </>
      ) : (
        <div className="table-scroll">
          <table className="audit-table">
            <thead>
              <tr>
                <th>Horário</th>
                <th>Operação</th>
                <th>Resultado</th>
              </tr>
            </thead>
            <tbody>
              {audit.map((entry, index) => (
                <tr key={`${entry.time}-${index}`}>
                  <td>{timeLabel(entry.time)}</td>
                  <td>{entry.action}</td>
                  <td>
                    <Badge tone={/sucesso|success|conclu/i.test(entry.outcome) ? 'green' : 'muted'}>
                      {entry.outcome}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!audit.length && (
            <Empty
              title="Nenhuma operação registrada"
              text="As operações realizadas nesta sessão aparecerão aqui."
            />
          )}
        </div>
      )}
    </section>
  );
}
