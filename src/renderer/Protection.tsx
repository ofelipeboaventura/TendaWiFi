import { useEffect, useState } from 'react';
import { stamp } from './monitoring/Consumption';
import type { Values } from '../shared/types';
import type { Page } from './App';
type Rule = [string, string, Page, (v: Values) => boolean | null];
const enabled = (key: string) => (v: Values) => (typeof v[key] === 'boolean' ? Boolean(v[key]) : null);
const checks: Rule[] = [
  ['remote-web', 'Administração pela Internet', 'security', enabled('remoteWeb.remoteEn')],
  ['dmz', 'Host DMZ', 'security', enabled('dmzCfg.dmzEn')],
  ['upnp', 'Abertura automática de portas', 'security', enabled('upnpCfg.upnpEn')],
  ['vpn-server', 'VPN PPTP legada', 'network', enabled('vpnServer.serverEn')],
  [
    'port-forwarding',
    'Regras de portas',
    'security',
    (v) => (Array.isArray(v.portList) ? v.portList.length > 0 : null),
  ],
  [
    'firewall',
    'Proteções do firewall',
    'security',
    (v) => ['icmp', 'tcp', 'udp'].some((k) => v['firewallCfg.' + k + 'AntiEn'] !== true),
  ],
  [
    'guest',
    'Proteção da rede de visitantes',
    'wifi',
    (v) => !!v['wifiGuest.guestEn'] && !v['wifiGuest.guestSecurityMode'],
  ],
  [
    'wifi',
    'Proteção Wi-Fi',
    'wifi',
    (v) =>
      ['', '_5g', '_6g'].some(
        (k) =>
          v['wifiBasicCfg.wifiEn' + k] && !/wpa[23]/i.test(String(v['wifiBasicCfg.wifiSecurityMode' + k])),
      ),
  ],
];
export function Protection({ demo, go }: { demo: boolean; go: (page: Page) => void }) {
  const [minutes, set] = useState(0),
    [legacy, warn] = useState(false),
    [password, enter] = useState(''),
    [msg, say] = useState(''),
    [audit, log] = useState<{ at: number; action: string; outcome: string }[]>([]),
    [busy, wait] = useState(false),
    [findings, list] = useState<Record<string, string>>({});
  useEffect(() => {
    void window.tenda.protection().then((r) => {
      if (r.ok) {
        set(r.data.timeout);
        warn(r.data.legacy && !demo);
        log(r.data.audit);
      } else say(r.error.message);
    });
  }, [demo]);
  const manage = async (action: 'save' | 'forget') => {
    enter('');
    const result = await window.tenda.credential({ action, password });
    if (result.ok && result.data) warn(false);
    say(
      result.ok
        ? result.data
          ? action === 'save'
            ? 'Cofre ativado. Remova a senha do arquivo antigo quando desejar.'
            : 'Login automático desativado. Nenhum arquivo .env foi alterado.'
          : 'Cancelado.'
        : result.error.message,
    );
  };
  const run = async () => {
    wait(true);
    try {
      for (const [id, , , check] of checks) {
        const r = await window.tenda.readFeature({ id });
        const value = r.ok ? check(r.data.values) : null;
        list((old) => ({
          ...old,
          [id]: value == null ? 'Indisponível' : value ? 'Requer revisão' : 'Sem alerta',
        }));
      }
    } finally {
      wait(false);
    }
  };
  return (
    <div className="home">
      <section className="card sheet">
        <div className="line">
          <h2>Acesso ao painel</h2>
          <button
            className="chip"
            disabled={demo}
            onClick={async () => {
              const r = await window.tenda.latestVersion();
              say(
                r.ok
                  ? r.data
                    ? 'Última publicação no GitHub · ' + r.data
                    : 'Consulta cancelada.'
                  : r.error.message,
              );
            }}
          >
            Consultar versão pública
          </button>
        </div>
        <div className="tools">
          <label>
            Bloqueio por inatividade nesta sessão
            <select
              value={minutes}
              onChange={async (e) => {
                const r = await window.tenda.lockTimeout(+e.target.value);
                if (r.ok) set(r.data);
              }}
            >
              {[0, 5, 15, 30, 60].map((x) => (
                <option key={x} value={x}>
                  {x ? x + ' min' : 'Desativado'}
                </option>
              ))}
            </select>
          </label>
          <button className="btn secondary" onClick={() => void window.tenda.lockPanel()}>
            Bloquear agora
          </button>
        </div>
        <p>
          Bloquear exige novo login. A coleta pode continuar em segundo plano. O cofre do Windows é vinculado
          à sua conta e não protege contra outros programas executados por ela.
        </p>
        {legacy && (
          <p>
            Login por arquivo detectado. Para migrar, confirme a senha. O arquivo permanecerá em texto até a
            remoção manual.
          </p>
        )}
        {!demo && (
          <div className="tools">
            <input
              type="password"
              autoComplete="off"
              aria-label="Senha de administração"
              placeholder="Senha desta sessão"
              value={password}
              onChange={(e) => enter(e.target.value)}
              maxLength={63}
            />
            <button className="btn secondary" disabled={!password} onClick={() => void manage('save')}>
              Ativar cofre
            </button>
            <button className="btn secondary" disabled={!password} onClick={() => void manage('forget')}>
              Remover login automático
            </button>
          </div>
        )}
        <p role="status">{msg}</p>
      </section>
      <section className="card sheet">
        <div className="line">
          <h2>Revisão de segurança</h2>
          <button disabled={busy} className="btn primary" onClick={() => void run()}>
            Verificar configurações
          </button>
        </div>
        <p>Leitura das configurações atuais. Revise cada serviço em função das necessidades da rede.</p>
        {checks.map(([id, title, page]) => (
          <button className="line" key={id} onClick={() => go(page)}>
            {title}
            <b>{findings[id] ?? 'Não consultado'} →</b>
          </button>
        ))}
        <div className="line">WPS · apenas pareamento disponível</div>
        <button className="line" onClick={() => go('maintenance')}>
          Verificar firmware na manutenção →
        </button>
        <button className="line" onClick={() => go('clients')}>
          Revisar equipamentos conhecidos →
        </button>
      </section>
      <section className="card sheet">
        <h2>Operações locais</h2>
        {audit.length
          ? audit.slice(0, 100).map((a, i) => (
              <div className="line" key={i}>
                {stamp(a.at)} · {a.action} · {a.outcome}
              </div>
            ))
          : 'Sem registros de alterações.'}
      </section>
    </div>
  );
}
