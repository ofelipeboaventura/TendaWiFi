import { useEffect, useState } from 'react';
import type { Network, Preset } from '../shared/networks';
import type { ChangePreview, Values } from '../shared/types';
import { stamp, byteLabel } from './monitoring/Consumption';
import { volumeBytes, type ObservationReport } from '../shared/observability';
import { decimal } from '../shared/network-status';
import { monitorStore } from './monitoring/store';
import { MonitorChart } from './monitoring/MonitorChart';
import { useMonitoringHistory } from './monitoring/store';
import { Score } from './Diagnosis';
export function Display({ exit }: { exit: () => void }) {
  const s = monitorStore.getSnapshot(),
    history = useMonitoringHistory({ period: '5m' });
  const [rotate, auto] = useState(false),
    [events, toggle] = useState(false);
  useEffect(() => {
    if (!rotate) return;
    const t = setInterval(() => toggle((x) => !x), 20000);
    return () => clearInterval(t);
  }, [rotate]);
  if (!s) return <button onClick={exit}>Sair do painel</button>;
  return (
    <div className="app-shell">
      <main className="page-content" style={{ width: '100%' }}>
        <section className="card sheet">
          <div className="line">
            <h1>{s.demo ? 'Demonstração' : 'Monitor da rede'}</h1>
            <b>{stamp(Date.now())}</b>
            <button className="chip" aria-pressed={rotate} onClick={() => auto(!rotate)}>
              Alternar a cada 20 s
            </button>
            <button className="chip" onClick={() => toggle(!events)}>
              {events ? 'Tráfego' : 'Eventos'}
            </button>
            <button className="btn secondary" onClick={exit}>
              Sair do painel
            </button>
          </div>
          <div className="line">
            <Score s={s} />
            <h2>↓ {decimal((s.overview?.download ?? 0) * 8e-6)} Mbps</h2>
            <h2>↑ {decimal((s.overview?.upload ?? 0) * 8e-6)} Mbps</h2>Mesh{' '}
            {s.nodes.filter((n) => n.online).length}/{s.nodes.length} · {s.quality[1]?.lastLatency ?? '—'} ms
          </div>
          {s.status !== 'collecting' && <p>Dados da última leitura · coleta indisponível</p>}
          {events ? (
            s.recentEvents.slice(0, 12).map((e) => (
              <div className="line" key={e.id}>
                {stamp(e.at)} · {e.category} · {e.severity}
              </div>
            ))
          ) : (
            <MonitorChart points={history?.points ?? []} period="5m" live={s.status === 'collecting'} />
          )}
        </section>
      </main>
    </div>
  );
}
function Compare() {
  const [date, mark] = useState(''),
    [hours, period] = useState(1),
    [data, set] = useState<ObservationReport[]>([]),
    [error, fail] = useState('');
  const compare = async () => {
    const at = new Date(date).getTime(),
      dur = hours * 3600000;
    if (!Number.isFinite(at) || at + dur > Date.now()) {
      fail('Escolha um marco com as duas janelas completas.');
      return;
    }
    const pair = await Promise.all(
      [at - dur, at].map((from) => window.tenda.observationReport({ range: 'custom', from, to: from + dur })),
    );
    set(pair.flatMap((x) => (x.ok ? [x.data] : [])));
    fail(pair.every((x) => x.ok) ? '' : 'Intervalo indisponível.');
  };
  return (
    <section className="card sheet">
      <h2>Antes e depois</h2>
      <p>Informe o horário local da alteração. São usadas duas janelas iguais, com cobertura explícita.</p>
      <div className="tools">
        <input
          type="datetime-local"
          aria-label="Horário da alteração"
          value={date}
          onChange={(e) => {
            mark(e.target.value);
            set([]);
          }}
        />
        <select
          aria-label="Janela"
          value={hours}
          onChange={(e) => {
            period(+e.target.value);
            set([]);
          }}
        >
          {[1, 6, 24, 168].map((h) => (
            <option key={h} value={h}>
              {h} h
            </option>
          ))}
        </select>
        <button className="btn secondary" onClick={() => void compare()}>
          Comparar
        </button>
        {error}
      </div>
      {data.length === 2 &&
        data.map(({ totals: t, coverage, from, to }, i) => (
          <div className="line" key={i}>
            <b>{i ? 'Depois' : 'Antes'}</b>
            {stamp(from)} — {stamp(to)} · {decimal(coverage, 1)}% de cobertura ·{' '}
            {t.coveredMs ? decimal((t.onlineMs / t.coveredMs) * 100) + '% disponível' : '—'} ·{' '}
            {t.basis === 'unavailable'
              ? 'Indisponível'
              : byteLabel(volumeBytes(t)) + (t.basis === 'measured' ? '' : ' (inclui estimativa)')}
          </div>
        ))}
    </section>
  );
}
function GuestCode({ hidden }: { hidden: boolean }) {
  const [band, choose] = useState(''),
    [pw, enter] = useState(''),
    [url, show] = useState(''),
    [error, say] = useState('');
  useEffect(() => {
    if (!url) return;
    const t = setTimeout(() => show(''), 60000);
    return () => clearTimeout(t);
  }, [url]);
  const generate = async (save: boolean) => {
    show('');
    enter('');
    const r = await window.tenda.guestQr({ band, password: pw, save });
    if (r.ok) {
      show(r.data);
      say(save && r.data ? 'Código salvo.' : '');
    } else say(r.error.message);
  };
  if (hidden) return <p>Desative o modo privacidade para gerar o QR Code.</p>;
  return (
    <section className="card sheet">
      <h2>Wi-Fi de visitantes</h2>
      <p>
        O código permite acesso à rede e contém a senha fornecida. Informe a senha atual ou deixe em branco em
        redes abertas. A visualização expira em 60 segundos.
      </p>
      <div className="tools">
        <select
          aria-label="Banda para QR"
          value={band}
          onChange={(e) => {
            choose(e.target.value);
            show('');
          }}
        >
          <option value="">2,4 GHz</option>
          <option value="_5g">5 GHz</option>
          <option value="_6g">6 GHz</option>
        </select>
        <input
          type="password"
          maxLength={63}
          autoComplete="off"
          placeholder="Senha de visitantes"
          value={pw}
          onChange={(e) => enter(e.target.value)}
        />
        <button className="btn secondary" onClick={() => void generate(false)}>
          Exibir QR Code
        </button>
        <button className="chip" onClick={() => void generate(true)}>
          Gerar e salvar PNG
        </button>
      </div>
      {url && <img alt="Código de acesso de visitantes" width={240} src={url} />}
      {error}
    </section>
  );
}
function Presets({ preview }: { preview: (p: ChangePreview) => void }) {
  const [list, update] = useState<Preset[]>([]),
    [p, change] = useState<Preset>({ name: '' }),
    [msg, say] = useState('');
  useEffect(() => {
    void window.tenda.presets(undefined).then((r) => {
      if (r.ok) update(r.data);
    });
  }, []);
  const save = async () => {
    const r = await window.tenda.presets(p);
    if (r.ok) {
      update(r.data);
      say('Perfil salvo localmente.');
    } else say(r.error.message);
  };
  const review = async (id: string, fields: Values) => {
    const snapshot = await window.tenda.readFeature({ id });
    if (!snapshot.ok) {
      say(snapshot.error.message);
      return;
    }
    const values = { ...snapshot.data.values, ...fields };
    const r = await window.tenda.prepareChange({ id, revision: snapshot.data.revision, values });
    if (r.ok) preview(r.data);
    else say(r.error.message);
  };
  return (
    <section className="card sheet">
      <h2>Perfis de configuração</h2>
      <p>
        Salve preferências locais. Cada alteração é revisada e confirmada separadamente com os valores atuais
        do roteador.
      </p>
      <div className="tools">
        <input
          placeholder="Nome do perfil"
          value={p.name}
          maxLength={50}
          onChange={(e) => change({ ...p, name: e.target.value })}
        />
        {(['led', 'guests', 'meshButton'] as const).map((k, i) => (
          <label key={k}>
            {['LED', 'Visitantes', 'Botão Mesh'][i]}
            <select
              value={p[k] === undefined ? '' : p[k] === true || p[k] === 'enable' ? 'on' : 'off'}
              onChange={(e) =>
                change({
                  ...p,
                  [k]: !e.target.value
                    ? undefined
                    : k === 'led'
                      ? e.target.value === 'on'
                        ? 'enable'
                        : 'disabled'
                      : e.target.value === 'on',
                })
              }
            >
              <option value="">Manter</option>
              <option value="on">Ativar</option>
              <option value="off">Desativar</option>
            </select>
          </label>
        ))}
        <button className="btn secondary" onClick={() => void save()}>
          Salvar perfil
        </button>
      </div>
      {msg}
      {list.map((p) => (
        <div className="line" key={p.name}>
          <b>{p.name}</b>
          <div className="tools">
            {p.led !== undefined && (
              <button className="chip" onClick={() => void review('led', { 'ledCfg.ledType': p.led! })}>
                Revisar LED
              </button>
            )}
            {p.guests !== undefined && (
              <button
                className="chip"
                onClick={() => void review('guest', { 'wifiGuest.guestEn': p.guests! })}
              >
                Revisar visitantes
              </button>
            )}
            {p.meshButton !== undefined && (
              <button
                className="chip"
                onClick={() => void review('mesh-button', { 'meshBtn.meshBtnEn': p.meshButton! })}
              >
                Revisar botão Mesh
              </button>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}
export function Networks({
  swap,
  preview,
  display,
  hidden,
  demo,
}: {
  swap: (p: Network) => void;
  preview: (p: ChangePreview) => void;
  display: () => void;
  hidden: boolean;
  demo: boolean;
}) {
  const [items, set] = useState<Network[]>([]),
    [active, select] = useState(''),
    [name, edit] = useState(''),
    [error, say] = useState('');
  const load = async (action?: Parameters<typeof window.tenda.networks>[0]) => {
    const r = await window.tenda.networks(action);
    if (r.ok) {
      set(r.data.items);
      select(r.data.current);
      edit('');
      say('');
    } else say(r.error.message);
  };
  useEffect(() => {
    void load();
  }, []);
  return (
    <div className="home">
      <section className="card sheet">
        <h2>Minhas redes</h2>
        <p>
          Cadastre o controlador autenticado. Para cadastrar outro, encerre esta sessão e entre na outra rede.
          Alternar requer nova autenticação e validação da identidade.
        </p>
        <div className="tools">
          <input
            value={name}
            placeholder="Nome da rede atual"
            maxLength={50}
            onChange={(e) => edit(e.target.value)}
          />
          <button className="btn secondary" onClick={() => void load({ op: 'save', name })}>
            Salvar rede
          </button>
          <button className="btn primary" onClick={display}>
            Painel permanente
          </button>
        </div>
        {error}
        {items.map((n) => (
          <div className="line" key={n.key}>
            <b className="personal">
              {n.name} · {n.host}
            </b>
            {n.model} · {stamp(n.last)}
            {n.key === active
              ? 'Ativa'
              : !demo && (
                  <button className="chip" onClick={() => swap(n)}>
                    Trocar rede
                  </button>
                )}
            <button className="chip" onClick={() => void load({ op: 'remove', key: n.key })}>
              Remover atalho
            </button>
          </div>
        ))}
      </section>
      <Presets preview={preview} />
      <Compare />
      <GuestCode hidden={hidden} />
    </div>
  );
}
