import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Incident } from '../shared/diagnosis';
import { incidentMonth, overlaps } from '../shared/incident-days';
import { stamp } from './monitoring/Consumption';

const monthLabel = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Bahia',
  month: 'long',
  year: 'numeric',
});
const dateLabel = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Bahia', dateStyle: 'long' });

export function IncidentCalendar({ events, from, to }: { events: Incident[]; from: number; to: number }) {
  const [selected, pick] = useState<number>(),
    [focus, detail] = useState<number>();
  const month = incidentMonth(events, from, to, selected);
  const move = (at: number | null) => {
    if (at !== null) {
      pick(at);
      detail(undefined);
    }
  };
  const current = month.cells.find((d) => d.at === focus && d.count != null);
  return (
    <section className="incident-calendar" aria-label="Calendário de registros">
      <div className="calendar-nav">
        <button
          className="btn secondary small"
          aria-label="Mês anterior"
          disabled={month.previous === null}
          onClick={() => move(month.previous)}
        >
          <ChevronLeft size={16} />
        </button>
        <strong aria-live="polite">{monthLabel.format(month.start)}</strong>
        <button
          className="btn secondary small"
          aria-label="Próximo mês"
          disabled={month.next === null}
          onClick={() => move(month.next)}
        >
          <ChevronRight size={16} />
        </button>
      </div>
      <div className="calendar-days">
        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => (
          <span key={d}>{d}</span>
        ))}
        {month.cells.map((d) => (
          <button
            key={d.at}
            disabled={d.count === null}
            style={d.day === 1 ? { gridColumnStart: 1 + month.offset } : undefined}
            aria-pressed={current?.at === d.at}
            data-level={d.count == null ? 'out' : d.count === 0 ? 'empty' : d.count >= 3 ? 'high' : 'some'}
            aria-label={
              dateLabel.format(d.at) + ' · ' + (d.count === null ? 'Fora do período' : d.count + ' registros')
            }
            onClick={() => detail(current?.at === d.at ? undefined : d.at)}
          >
            {d.day}
            {!!d.count && <b>{d.count}</b>}
          </button>
        ))}
      </div>
      <p>
        Os números em destaque indicam registros por dia. Um incidente pode atravessar a meia-noite. Dias sem
        registros podem ter lacunas de coleta.
      </p>
      {current && (
        <div role="status">
          <strong>
            {dateLabel.format(current.at)} · {current.count} registros
          </strong>
          {events
            .filter((e) => overlaps(e, current.left, current.right))
            .slice(0, 10)
            .map((e, i) => (
              <div key={i} className="line">
                {e.kind} · {stamp(e.start)} — {stamp(e.end)}
              </div>
            ))}
          {(current.count ?? 0) > 10 && <p>Veja a lista completa abaixo.</p>}
        </div>
      )}
    </section>
  );
}
