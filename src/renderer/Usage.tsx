import { useEffect, useState } from 'react';
import { cycle, initialRules, type Inbox, type Rules } from '../shared/usage';
import { volumeBytes } from '../shared/observability';
import type { MonitoringState } from '../shared/monitoring';
import { stamp, byteLabel, basisLabel } from './monitoring/Consumption';
import { decimal } from '../shared/network-status';
import { useObservation } from './monitoring/observations';
import type { Page } from './App';
export function Usage({ s, page, go }: { s: MonitoringState; page: Page; go: (p: Page) => void }) {
  const [info, set] = useState<Inbox>(),
    [rules, change] = useState(initialRules),
    [limit, profile] = useState<50 | 250>(50),
    [hour, time] = useState(8),
    [busy, working] = useState(false),
    [msg, message] = useState(''),
    [q, search] = useState(''),
    [unread, all] = useState(false);
  const [now, tick] = useState(Date.now);
  const load = async (first = false) => {
    const r = await window.tenda.inbox();
    if (r.ok) {
      set(r.data);
      if (first) {
        change(r.data.rules);
        time(r.data.daily?.hour ?? 8);
      }
    } else message(r.error.message);
  };
  useEffect(() => {
    void load(true);
    const t = setInterval(() => {
      void load();
      tick(Date.now());
    }, 30000);
    return () => clearInterval(t);
  }, []);
  const { from, end } = cycle(now, info?.rules.day ?? 1),
    { report } = useObservation({ range: 'custom', from, to: now });
  const gb = info?.rules.gb ?? 0,
    n = report && report.totals.basis !== 'unavailable' ? Number(volumeBytes(report.totals)) / 1e9 : null;
  const days = (now - from) / 86400000,
    project =
      n != null && days >= 7 && report && report.coverage >= 90 ? (n * (end - from)) / (now - from) : null;
  const fields = (keys: (keyof Rules)[]) =>
    keys.map((k) => (
      <label key={k}>
        {
          {
            day: 'Renovação · dia',
            gb: 'Franquia em GB · 0 desativa',
            quietStart: 'Silenciar a partir das',
            quietEnd: 'Retomar às',
            muteUntil: '',
          }[k]
        }
        <input
          type="number"
          min={k === 'day' ? 1 : 0}
          max={k === 'day' ? 31 : k === 'gb' ? 1000000 : 23}
          value={rules[k]}
          onChange={(e) => change({ ...rules, [k]: Number(e.target.value) })}
        />
      </label>
    ));
  const submit = async (value: Rules) => {
    const r = await window.tenda.setRules(value);
    if (r.ok) {
      change(r.data);
      message('Preferências salvas.');
      await load();
    } else message(r.error.message);
  };
  const notices = [
    ...s.recentEvents.map((e) => ({ id: e.id, at: e.at, text: e.message, category: e.category })),
    ...(info?.alerts ?? [])
      .filter((a) => !s.recentEvents.some((e) => e.id === a.id))
      .map((a) => ({ ...a, category: /^(quota|goal)-/.test(a.id) ? 'consumo' : 'monitoramento' })),
  ].sort((a, b) => b.at - a.at);
  const mark = async (ids: string[]) => {
    const r = await window.tenda.markRead(ids);
    if (r.ok) await load();
    else message(r.error.message);
  };
  return (
    <div className="home">
      {msg && <p role="status">{msg}</p>}
      {page === 'speed' && (
        <>
          <section className="card sheet">
            <h2>Medição pelo computador</h2>
            <p>
              Tráfego HTTPS com a Cloudflare. A empresa recebe seu IP público. O teste utiliza a conexão, pode
              consumir franquia e afetar a latência. Resultados incluem a rede local. Consulte
              speed.cloudflare.com.
            </p>
            <div className="tools">
              <select
                value={limit}
                aria-label="Carga máxima"
                onChange={(e) => profile(+e.target.value as 50 | 250)}
              >
                <option value={50}>Econômico · até 50 MB</option>
                <option value={250}>Completo · até 250 MB</option>
              </select>
              <button
                className="btn primary"
                disabled={busy || s.demo || info?.running}
                onClick={async () => {
                  working(true);
                  message('Aguardando autorização ou medição…');
                  try {
                    const r = await window.tenda.startSpeed(limit);
                    message(r.ok ? (r.data ? 'Teste concluído.' : 'Cancelado.') : r.error.message);
                    await load();
                  } finally {
                    working(false);
                  }
                }}
              >
                Iniciar teste
              </button>
              {(busy || info?.running) && (
                <button className="btn secondary" onClick={() => void window.tenda.stopSpeed()}>
                  Cancelar medição
                </button>
              )}
            </div>
            {s.demo && <p>Testes externos desativados em demonstração.</p>}
            <div className="tools">
              <label>
                Hora de Brasília
                <input type="number" min={0} max={23} value={hour} onChange={(e) => time(+e.target.value)} />
              </label>
              <button
                className="btn secondary"
                disabled={s.demo}
                onClick={async () => {
                  const r = await window.tenda.setDaily(info?.daily ? null : { hour, limit });
                  if (!r.ok) message(r.error.message);
                  await load();
                }}
              >
                {info?.daily
                  ? 'Desativar agendamento das ' + info.daily.hour + 'h'
                  : 'Autorizar teste diário'}
              </button>
            </div>
            <p>
              Execução apenas com o aplicativo ativo nesta rede. O resultado representa a transferência HTTP
              observada.
            </p>
          </section>
          <section className="card sheet">
            <h2>Resultados</h2>
            {!info?.speeds.length && <p>Ainda não há testes concluídos.</p>}
            {info?.speeds.map((r) => (
              <div className="line" key={r.at}>
                <time>{stamp(r.at)}</time>
                <div>
                  <b>
                    ↓ {decimal(r.download)} Mbps · ↑ {decimal(r.upload)} Mbps
                  </b>
                  <p>
                    Latência {decimal(r.idle)} ms · Jitter {decimal(r.jitter)} ms · Sob carga ↓{' '}
                    {decimal(r.loadedDown)} ms ↑ {decimal(r.loadedUp)} ms
                  </p>
                  {s.settings.downloadMbps && s.settings.uploadMbps && (
                    <p>
                      Plano atual · ↓ {decimal((100 * r.download) / s.settings.downloadMbps)}% ↑{' '}
                      {decimal((100 * r.upload) / s.settings.uploadMbps)}%
                    </p>
                  )}
                </div>
              </div>
            ))}
          </section>
        </>
      )}
      {page === 'allowance' && (
        <>
          <section className="card sheet">
            <h2>Franquia mensal</h2>
            <div className="tools">
              {fields(['gb', 'day'])}
              <button className="btn primary" disabled={!info} onClick={() => void submit(rules)}>
                Salvar
              </button>
            </div>
            <p>
              {stamp(from)} — {stamp(end)} · {report ? basisLabel(report.totals) : 'Aguardando medições'} ·
              Cobertura {decimal(report?.coverage ?? 0, 1)}%
            </p>
            <div className="line">
              <b>{n === null ? 'Sem dados' : decimal(n) + ' GB'}</b>
              {gb > 0 && n !== null && (
                <>
                  <progress max={gb} value={n} />
                  {decimal((n * 100) / gb)}% · Saldo estimado {decimal(Math.max(0, gb - n))} GB
                </>
              )}
            </div>
            <p>
              Projeção{' '}
              {project === null ? 'indisponível até sete dias e cobertura de 90%' : decimal(project) + ' GB'}
              {project && gb && n && project >= gb
                ? ' · Limite previsto em ' + stamp(from + (gb * (now - from)) / n)
                : ''}
            </p>
            {report?.comparison && (
              <p>
                Mesmo intervalo anterior ·{' '}
                {report.comparison.totals.basis === 'unavailable'
                  ? 'Sem dados'
                  : byteLabel(volumeBytes(report.comparison.totals))}{' '}
                · Cobertura {decimal(report.comparison.coverage, 1)}%
              </p>
            )}
            <p>
              Alertas em 50%, 75%, 90% e 100%. Estimativas podem divergir da cobrança. Nenhum bloqueio
              automático.
            </p>
          </section>
          <section className="card sheet">
            <h2>Consumo observado por dispositivo</h2>
            <p>Pode incluir tráfego local.</p>
            {report?.devices
              .slice()
              .sort((a, b) => Number(volumeBytes(b.volume) - volumeBytes(a.volume)))
              .slice(0, 20)
              .map((d) => (
                <div className="line" key={d.mac}>
                  <span className="personal">{d.name}</span>
                  {d.volume.basis === 'unavailable' ? '—' : byteLabel(volumeBytes(d.volume))} ·{' '}
                  {basisLabel(d.volume)}
                </div>
              ))}
          </section>
        </>
      )}
      {page === 'notifications' && (
        <>
          <section className="card sheet">
            <h2>Preferências de avisos</h2>
            <div className="tools">
              {fields(['quietStart', 'quietEnd'])}
              <button className="btn secondary" disabled={!info} onClick={() => void submit(rules)}>
                Salvar horários
              </button>
              <button
                className="chip"
                onClick={() =>
                  void submit({ ...rules, muteUntil: rules.muteUntil > now ? 0 : Date.now() + 3600000 })
                }
              >
                {rules.muteUntil > now ? 'Retomar' : 'Silenciar por 1 h'}
              </button>
            </div>
            <p>
              Horários iguais desativam o silêncio noturno. Configure os limites de latência, perda e
              saturação nas preferências do monitoramento.
            </p>
          </section>
          <section className="card sheet">
            <h2>
              Central de notificações · {notices.filter((n) => !info?.read.includes(n.id)).length} não lidas
            </h2>
            <div className="tools">
              <input
                aria-label="Pesquisar notificações"
                value={q}
                placeholder="Buscar nos eventos"
                onChange={(e) => search(e.target.value)}
              />
              <button className="chip" aria-pressed={unread} onClick={() => all(!unread)}>
                Não lidas
              </button>
              <button className="chip" onClick={() => void mark(notices.map((n) => n.id))}>
                Marcar todas como lidas
              </button>
            </div>
            {notices
              .filter(
                (n) =>
                  n.text.toLowerCase().includes(q.toLowerCase()) && (!unread || !info?.read.includes(n.id)),
              )
              .map((n) => (
                <div className="line" key={n.id}>
                  <time>{stamp(n.at)}</time>
                  <button
                    className="text-button personal"
                    onClick={() => go(n.category === 'consumo' ? 'allowance' : 'monitoring')}
                  >
                    {n.text}
                  </button>
                  {info?.read.includes(n.id) ? (
                    'Lida'
                  ) : (
                    <button className="chip" onClick={() => void mark([n.id])}>
                      Marcar como lida
                    </button>
                  )}
                </div>
              ))}
          </section>
        </>
      )}
    </div>
  );
}
