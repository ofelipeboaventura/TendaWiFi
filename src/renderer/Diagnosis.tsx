import { useEffect, useState } from 'react';
import { incidents, type Diagnosis, type Incident } from '../shared/diagnosis';
import { decimal, networkStatus } from '../shared/network-status';
import { volumeBytes } from '../shared/observability';
import { stamp, byteLabel, basisLabel, RangePicker } from './monitoring/Consumption';
import { useObservation } from './monitoring/observations';
import type { ObservationQuery } from '../shared/observability';
import type { MonitoringState } from '../shared/monitoring';
import { useMonitoringHistory } from './monitoring/store';
import type { Page } from './App';
export function useDiagnosis() {
  const [value, set] = useState<Diagnosis | null>(null);
  useEffect(() => {
    let live = true;
    const read = async () => {
      try {
        const r = await window.tenda.diagnosis();
        if (live) set(r.ok ? r.data : null);
      } catch {
        if (live) set(null);
      }
    };
    void read();
    const t = setInterval(read, 10000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);
  return value;
}
export function Score({ s }: { s: MonitoringState }) {
  const data = useDiagnosis(),
    v = networkStatus(s, Date.now()).live ? data?.score : null;
  const n =
    v == null
      ? null
      : !s.overview?.internet
        ? Math.min(39, v)
        : s.nodes.some((n) => !n.online)
          ? Math.min(89, v)
          : v;
  return (
    <span
      className="score"
      style={{
        background:
          'conic-gradient(' +
          (n == null ? 'transparent' : n >= 90 ? '#54d6a3' : n >= 60 ? '#f4bd50' : '#f87171') +
          ' ' +
          (n ?? 0) +
          '%,#405067 0)',
      }}
      title={
        n == null
          ? 'Dados insuficientes'
          : n >= 90
            ? 'Excelente'
            : n >= 75
              ? 'Boa'
              : n >= 60
                ? 'Regular'
                : n >= 40
                  ? 'Ruim'
                  : 'Crítica'
      }
    >
      <b>{n ?? '—'}</b>
    </span>
  );
}
export function Diagnostics({
  s,
  go,
  history,
}: {
  s: MonitoringState;
  go: (p: Page) => void;
  history: boolean;
}) {
  const data = useDiagnosis(),
    [query, change] = useState<ObservationQuery>({ range: 'today' }),
    { report } = useObservation(query);
  const [filter, filterBy] = useState<Incident['kind'] | ''>(''),
    [result, message] = useState(''),
    [q, ask] = useState('');
  const events = (data?.events ?? []).filter(
    (e) => report && e.end >= report.from && e.start < report.to && (!filter || e.kind === filter),
  );
  const days = new Map<string, number>();
  for (const e of events) {
    const d = stamp(e.start).split(',')[0];
    days.set(d, (days.get(d) ?? 0) + 1);
  }
  const down = events
    .filter((e) => e.kind === incidents[0] && e.resolved)
    .map((e) => Math.max(0, Math.min(e.end, report!.to) - Math.max(e.start, report!.from)));
  const total = down.reduce((n, x) => n + x, 0),
    v = report?.totals;
  const live = networkStatus(s, Date.now()).live;
  const top = [...s.clients]
    .filter((d) => d.online)
    .sort((a, b) => b.upload + b.download - a.upload - a.download)[0];
  const quality = useMonitoringHistory({ period: '15m' })?.quality ?? [];
  const ext = quality.slice(1);
  const tips: [string, string, Page][] = [
    [
      'Internet lenta',
      !live
        ? 'A coleta está interrompida. Verifique a comunicação local.'
        : s.bottlenecks?.map((b) => [b.message, ...b.evidence].join(' · ')).join(' ') ||
          'Sem evidências sustentadas de gargalo. Confira os limites do plano e a latência.',
      'monitoring',
    ],
    [
      'Qual dispositivo consome mais?',
      live && top
        ? 'Maior tráfego neste instante · ' +
          top.name +
          ' · ' +
          decimal((top.upload + top.download) * 8e-6) +
          ' Mbps.'
        : 'Sem leitura atual.',
      'clients',
    ],
    [
      'Operadora e conexão externa',
      ext.length === 2 &&
      ext.every((e) => e.loss != null && e.loss > s.settings.lossPercent) &&
      quality[0]?.loss === 0
        ? 'Perdas nos dois destinos externos com resposta local estável. Compare outros horários antes de concluir a origem.'
        : 'Não há evidência suficiente para atribuir falha à operadora.',
      'monitoring',
    ],
    [
      'Qual nó Mesh está offline?',
      live
        ? s.nodes
            .filter((n) => !n.online)
            .map((n) => n.name)
            .join(', ') || 'Nenhum nó offline identificado.'
        : 'Aguardando leitura.',
      'mesh',
    ],
    [
      'A rede caiu no período?',
      data && report
        ? down.length + ' interrupções WAN encerradas no filtro atual.'
        : 'Histórico indisponível.',
      'incidents',
    ],
    [
      'Velocidade contratada e uso',
      live && s.settings.downloadMbps && s.settings.uploadMbps
        ? 'Download ' +
          decimal((s.overview!.download * 8e-4) / s.settings.downloadMbps) +
          '% · Upload ' +
          decimal((s.overview!.upload * 8e-4) / s.settings.uploadMbps) +
          '% do plano.'
        : 'Informe o plano nas preferências de monitoramento e mantenha a coleta ativa.',
      'monitoring',
    ],
    [
      'Consumo fora do habitual',
      s.intelligence?.ready
        ? 'Referência disponível. Confira os alertas de anomalia.'
        : 'Aguardando sete dias com cobertura suficiente.',
      'monitoring',
    ],
  ];
  const save = async (format: 'csv' | 'pdf') => {
    if (!report) return;
    message('');
    const r = await window.tenda.incidentExport({
      format,
      from: report.from,
      to: report.to,
      ...(filter ? { kind: filter } : {}),
    });
    message(r.ok ? (r.data ? 'Arquivo salvo.' : 'Cancelado.') : r.error.message);
  };
  return (
    <div className="home">
      {!history && (
        <section className="card sheet">
          <div className="tools">
            <Score s={s} />
            <h2>Saúde nos últimos 15 minutos</h2>
          </div>
          <p>
            {data?.score == null || !live ? 'Dados insuficientes para calcular a nota. ' : ''}Cobertura{' '}
            {decimal(data?.coverage ?? 0, 1)}% · Sem cobertura suficiente em{' '}
            {data?.missing.join(', ') || 'nenhuma métrica'}
          </p>
          {data?.open.map((e) => (
            <div className="line" key={e.kind}>
              {e.kind} · desde {stamp(e.start)}
            </div>
          ))}
          <h3>Assistente local</h3>
          <input
            aria-label="Buscar pergunta"
            placeholder="Busque por Internet, consumo, Mesh…"
            value={q}
            onChange={(e) => ask(e.target.value)}
          />
          {tips
            .filter((a) =>
              q
                .toLowerCase()
                .split(/\s+/)
                .some((t) => !t || (t.length > 2 && a[0].toLowerCase().includes(t))),
            )
            .map(([name, text, page]) => (
              <details key={name} className="advice">
                <summary>{name}</summary>
                <div className="personal">{text}</div>
                <button className="text-button" onClick={() => go(page)}>
                  Ver detalhes →
                </button>
              </details>
            ))}
        </section>
      )}
      <section className="card sheet printable">
        <h2>Relatório de estabilidade {s.demo ? '· Demonstração' : ''}</h2>
        <div className="tools">
          <RangePicker query={query} onChange={change} />
          <select
            aria-label="Tipo de incidente"
            value={filter}
            onChange={(e) => filterBy(e.target.value as typeof filter)}
          >
            <option value="">Todos os incidentes</option>
            {incidents.map((i) => (
              <option key={i}>{i}</option>
            ))}
          </select>
          <button
            disabled={!report || !data}
            className="btn secondary small"
            onClick={() => void save('csv')}
          >
            CSV
          </button>
          <button
            disabled={!report || !data}
            className="btn secondary small"
            onClick={() => void save('pdf')}
          >
            PDF anônimo
          </button>
          {result}
        </div>
        {report && v ? (
          <>
            <p>
              {stamp(report.from)} — {stamp(report.to)} · {filter || 'Todos os incidentes'}
            </p>
            <div className="line">
              Cobertura <b>{decimal(report.coverage)}%</b> Disponibilidade observada{' '}
              <b>{v.coveredMs ? decimal((100 * v.onlineMs) / v.coveredMs) + '%' : '—'}</b>
            </div>
            <div className="line">
              Tráfego · {basisLabel(v)} <b>{v.basis === 'unavailable' ? '—' : byteLabel(volumeBytes(v))}</b>{' '}
              Variação sobre período anterior{' '}
              <b>{report.comparison?.percent == null ? '—' : decimal(report.comparison.percent) + '%'}</b>
            </div>
            <div className="line">
              Quedas WAN encerradas no filtro · {down.length}{' '}
              <b>
                Total {decimal(total / 60000, 1)} min · Média{' '}
                {down.length ? decimal(total / down.length / 60000, 1) : '—'} · Máxima{' '}
                {decimal(Math.max(0, ...down) / 60000, 1)}
              </b>
            </div>
          </>
        ) : (
          'Aguardando relatório'
        )}
        <h3>Qualidade externa · últimos 15 minutos</h3>
        {ext.map((q, i) => (
          <div className="line" key={i}>
            Destino {i + 1} · {q.mean == null ? '—' : decimal(q.mean, 1) + ' ms'}{' '}
            <meter value={q.mean ?? 0} max={500} /> Perda {q.loss == null ? '—' : decimal(q.loss) + '%'}{' '}
            <meter value={q.loss ?? 0} max={100} />
          </div>
        ))}
        <h3>Calendário de registros</h3>
        <div className="tools">
          {[...days].slice(0, 31).map(([day, count]) => (
            <span className="chip" key={day}>
              {day} · {count}
            </span>
          ))}
          {!events.length && 'Sem incidentes encerrados no filtro.'}
        </div>
        <h3>Histórico de incidentes</h3>
        {!data
          ? 'Histórico indisponível'
          : !events.length
            ? 'Sem registros encerrados neste período.'
            : events.map((e) => (
                <div className="line" key={e.kind + e.start}>
                  <b>{e.kind}</b>
                  {stamp(e.start)} — {stamp(e.end)} ·{' '}
                  {e.resolved ? 'Encerrado' : 'Sem confirmação de retorno'}
                </div>
              ))}
        <p>
          Registros a partir da instalação deste recurso. Três observações de falha e duas de retorno
          confirmam uma interrupção. Lacunas e períodos de suspensão não comprovam quedas. Horários de
          Brasília.
        </p>
      </section>
    </div>
  );
}
