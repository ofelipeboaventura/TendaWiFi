import { Cpu, Laptop, Smartphone, Tv, Gamepad2, Camera, House, Tablet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { blank, categories, type Location, type Profile } from '../shared/devices';
import type { ClientDevice, MeshNode } from '../shared/types';
import { DeviceDrawer } from './monitoring/Inventory';
import { monitorStore } from './monitoring/store';
import { Modal, Rate, Topology } from './components';
import { ClientTable } from './Clients';
import { stamp } from './monitoring/Consumption';
function DeviceGlyph({ category, name }: { category: Profile['category']; name: string }) {
  const n = category === 'Outro' ? name : category;
  const Icon = /tv|televis/i.test(n)
    ? Tv
    : /console|playstation|xbox/i.test(n)
      ? Gamepad2
      : /câmera|camera/i.test(n)
        ? Camera
        : /computador|book|desktop|laptop/i.test(n)
          ? Laptop
          : /tablet/i.test(n)
            ? Tablet
            : /celular|phone|android/i.test(n)
              ? Smartphone
              : /casa|alexa/i.test(n)
                ? House
                : Cpu;
  return <Icon aria-hidden size={17} style={{ verticalAlign: 'middle', marginRight: 8, color: '#ff9658' }} />;
}
function usePicture(mac?: string) {
  const [url, set] = useState(''),
    [error, show] = useState('');
  const load = async (operation: 'get' | 'choose' | 'clear') => {
    const r = await window.tenda.picture({ mac, operation });
    if (r.ok) {
      set(r.data);
      show('');
    } else show(r.error.message);
  };
  useEffect(() => {
    void load('get');
  }, [mac]);
  return {
    url,
    controls: (
      <div className="tools">
        <button className="chip" onClick={() => void load('choose')}>
          {mac ? 'Selecionar foto' : 'Carregar planta'}
        </button>
        {url && (
          <button className="chip" onClick={() => void load('clear')}>
            Remover imagem
          </button>
        )}
        {error}
      </div>
    ),
  };
}
function Edit({ value, close, done }: { value: Profile; close: () => void; done: (v: Profile[]) => void }) {
  const [p, set] = useState(value),
    [error, show] = useState(''),
    photo = usePicture(p.mac);
  return (
    <Modal
      title="Identificação local"
      subtitle="Salva apenas neste computador. O nome no roteador permanece igual."
      onClose={close}
    >
      <div className="modal-body sheet personal">
        {photo.url && <img width={72} alt="Dispositivo" src={photo.url} />}
        {photo.controls}
        <div className="form-grid">
          {(['alias', 'room', 'owner', 'notes'] as const).map((k, i) => (
            <label key={k}>
              {['Apelido', 'Cômodo', 'Proprietário', 'Observações'][i]}
              <input
                maxLength={k === 'notes' ? 500 : 63}
                value={p[k]}
                onChange={(e) => set({ ...p, [k]: e.target.value })}
              />
            </label>
          ))}
          <label>
            Categoria
            <select
              value={p.category}
              onChange={(e) => set({ ...p, category: e.target.value as Profile['category'] })}
            >
              {categories.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Meta mensal em GB · zero desativa
            <input
              type="number"
              min={0}
              max={100000}
              value={p.goal}
              onChange={(e) => set({ ...p, goal: Number(e.target.value) })}
            />
          </label>
          {(['favorite', 'known', 'alerts'] as const).map((k, i) => (
            <label key={k}>
              <input type="checkbox" checked={p[k]} onChange={() => set({ ...p, [k]: !p[k] })} />
              {['Favorito', 'Conhecido', 'Alertas individuais'][i]}
            </label>
          ))}
        </div>
        {error}
      </div>
      <div className="modal-footer">
        <button className="btn secondary" onClick={close}>
          Cancelar
        </button>
        <button
          className="btn primary"
          onClick={async () => {
            const r = await window.tenda.updateProfile(p);
            if (r.ok) done(r.data);
            else show(r.error.message);
          }}
        >
          Salvar perfil
        </button>
      </div>
    </Modal>
  );
}
export function Directory({
  devices,
  onEdit,
}: {
  devices: ClientDevice[];
  onEdit: (d: ClientDevice) => void;
}) {
  const [profiles, set] = useState<Profile[]>([]),
    [cards, mode] = useState(true),
    [selected, select] = useState<Profile | null>(null),
    [drawer, open] = useState(''),
    [sort, order] = useState('download'),
    [compare, choose] = useState<string[]>([]),
    [term, search] = useState(''),
    [group, by] = useState(''),
    [error, fail] = useState('');
  useEffect(() => {
    void window.tenda.profiles().then((r) => (r.ok ? set(r.data) : fail(r.error.message)));
  }, []);
  const data = devices
    .map((d) => ({ d, p: profiles.find((x) => x.mac === d.mac) ?? blank(d.mac) }))
    .filter(({ p }) =>
      [p.alias, p.owner, p.room, p.category].join(' ').toLowerCase().includes(term.toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(b.p.favorite) - Number(a.p.favorite) ||
        (sort === 'name'
          ? a.d.name.localeCompare(b.d.name, 'pt-BR')
          : b.d[sort as 'upload'] - a.d[sort as 'upload']),
    );
  const state = monitorStore.getSnapshot();
  const groups = Map.groupBy(data, ({ d, p }) =>
    group === 'node'
      ? d.nodeName
      : group
        ? p[group as 'category' | 'owner' | 'room'] || 'Sem classificação'
        : '',
  );
  return (
    <div className="sheet">
      <div className="tools">
        <button className="chip" onClick={() => mode(!cards)}>
          {cards ? 'Ver tabela' : 'Ver cartões'}
        </button>
        <input
          placeholder="Apelido, cômodo, dono"
          aria-label="Filtrar perfis"
          value={term}
          onChange={(e) => search(e.target.value)}
        />
        <select aria-label="Ordenar" value={sort} onChange={(e) => order(e.target.value)}>
          <option value="download">Maior download</option>
          <option value="upload">Maior upload</option>
          <option value="uptime">Tempo online</option>
          <option value="name">Nome</option>
        </select>
        <select aria-label="Agrupar por" value={group} onChange={(e) => by(e.target.value)}>
          <option value="">Sem grupos</option>
          <option value="node">Nó</option>
          <option value="room">Cômodo</option>
          <option value="owner">Proprietário</option>
          <option value="category">Categoria</option>
        </select>
        {error}
      </div>
      {compare.length > 0 && (
        <section>
          <div className="line">
            Comparar até quatro dispositivos
            <button className="chip" onClick={() => choose([])}>
              Limpar
            </button>
          </div>
          <ClientTable devices={devices.filter((d) => compare.includes(d.mac))} onEdit={onEdit} />
        </section>
      )}
      {[...groups].map(([name, list]) => (
        <section key={name}>
          {name && <h3 className="personal">{name}</h3>}
          {cards ? (
            <div className="device-cards">
              {list.map(({ d, p }) => (
                <article className="card" key={d.id}>
                  <div className="line">
                    <strong className="personal">
                      <DeviceGlyph category={p.category} name={d.name} />
                      {p.favorite ? '★ ' : ''}
                      {p.alias || d.name || d.mac}
                    </strong>
                    <span>{d.blocked ? 'Bloqueado' : d.online ? 'Online' : 'Offline'}</span>
                  </div>
                  <p className="personal">
                    {p.category} · {p.known ? 'Conhecido' : 'Não identificado'} · {d.ip || d.mac}
                    <br />
                    {[p.owner, p.room, d.nodeName, d.connection].filter(Boolean).join(' · ')}
                  </p>
                  <div className="tools">
                    <Rate bytes={d.download} direction="down" />
                    <Rate bytes={d.upload} direction="up" />
                  </div>
                  <div className="tools">
                    <button className="chip" onClick={() => open(d.mac)}>
                      Histórico
                    </button>
                    <button className="chip" disabled={d.ambiguous} onClick={() => select(p)}>
                      Perfil
                    </button>
                    <button className="chip" onClick={() => onEdit(d)}>
                      Gerenciar
                    </button>
                    <label>
                      <input
                        type="checkbox"
                        checked={compare.includes(d.mac)}
                        disabled={compare.length >= 4 && !compare.includes(d.mac)}
                        onChange={() =>
                          choose(
                            compare.includes(d.mac)
                              ? compare.filter((m) => m !== d.mac)
                              : [...compare, d.mac],
                          )
                        }
                      />
                      Comparar
                    </label>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <ClientTable devices={list.map((x) => x.d)} onEdit={onEdit} />
          )}
        </section>
      ))}
      {!data.length && <p>Nenhum dispositivo encontrado com os filtros atuais.</p>}
      {selected && (
        <Edit
          value={selected}
          close={() => select(null)}
          done={(v) => {
            set(v);
            select(null);
          }}
        />
      )}
      {drawer && state && (
        <DeviceDrawer
          mac={drawer}
          query={{ range: 'month' }}
          state={state}
          period="5m"
          onClose={() => open('')}
          onEdit={(d) => {
            open('');
            onEdit(d);
          }}
        />
      )}
    </div>
  );
}
export function MeshMap({ nodes, onSelect }: { nodes: MeshNode[]; onSelect: (n: MeshNode) => void }) {
  const [zoom, setZoom] = useState(1),
    [map, show] = useState(false),
    [points, set] = useState<Location[]>([]),
    [room, name] = useState(''),
    [node, choose] = useState(''),
    [dbm, signal] = useState(-65),
    [draft, mark] = useState({ x: 50, y: 50 }),
    image = usePicture(),
    [error, fail] = useState('');
  useEffect(() => {
    void window.tenda.coverageMap().then((r) => (r.ok ? set(r.data) : fail(r.error.message)));
  }, []);
  const save = async () => {
    const r = await window.tenda.markLocation({ ...draft, node, room, dbm: node ? null : dbm });
    if (r.ok) {
      set(r.data);
      fail('');
    } else fail(r.error.message);
  };
  return (
    <div className="sheet">
      <div className="tools">
        <button className="chip" aria-pressed={!map} onClick={() => show(false)}>
          Topologia
        </button>
        <button className="chip" aria-pressed={map} onClick={() => show(true)}>
          Cobertura por cômodo
        </button>
        {!map && (
          <>
            <button className="chip" onClick={() => setZoom(Math.max(1, zoom - 0.25))}>
              −
            </button>
            <button className="chip" onClick={() => setZoom(1)}>
              Ajustar · {zoom * 100}%
            </button>
            <button className="chip" onClick={() => setZoom(Math.min(3, zoom + 0.25))}>
              +
            </button>
          </>
        )}
      </div>
      {!map ? (
        <div className="viewport" tabIndex={0} aria-label="Mapa com rolagem">
          <div style={{ width: zoom * 100 + '%', '--height': zoom * 380 + 'px' } as React.CSSProperties}>
            <Topology nodes={nodes} onSelect={onSelect} />
          </div>
        </div>
      ) : (
        <>
          <p>
            Selecione uma posição e informe o sinal medido no cômodo ou posicione um roteador. Apenas pontos
            registrados são exibidos.
          </p>
          {image.controls}
          <div
            className="floor personal"
            onClick={(e) => {
              const b = e.currentTarget.getBoundingClientRect();
              mark({ x: (100 * (e.clientX - b.left)) / b.width, y: (100 * (e.clientY - b.top)) / b.height });
            }}
          >
            {image.url && <img src={image.url} alt="Planta" />}
            {points.map((p, i) => (
              <small
                key={i}
                style={{
                  left: p.x + '%',
                  top: p.y + '%',
                  background: p.node
                    ? '#ff9658'
                    : p.dbm! >= -60
                      ? '#54d6a3'
                      : p.dbm! >= -75
                        ? '#f4bd50'
                        : '#f87171',
                }}
              >
                {p.room} · {p.node ? nodes.find((n) => n.id === p.node)?.name || 'Nó' : p.dbm + ' dBm'}
              </small>
            ))}
            <small style={{ left: draft.x + '%', top: draft.y + '%' }}>＋</small>
          </div>
          <div className="tools">
            <input
              placeholder="Cômodo"
              aria-label="Cômodo"
              value={room}
              maxLength={63}
              onChange={(e) => name(e.target.value)}
            />
            <select aria-label="Ponto" value={node} onChange={(e) => choose(e.target.value)}>
              <option value="">Medição manual</option>
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
            {!node && (
              <label>
                dBm
                <input
                  type="number"
                  min={-120}
                  max={-1}
                  value={dbm}
                  onChange={(e) => signal(+e.target.value)}
                />
              </label>
            )}
            <button className="btn primary small" disabled={!room.trim()} onClick={() => void save()}>
              Salvar posição
            </button>
            {error}
          </div>
          {points.slice(0, 12).map((p, i) => (
            <div className="line personal" key={i}>
              {p.room} · {p.node ? 'Roteador' : p.dbm + ' dBm'}
              <time>{stamp(p.at)}</time>
            </div>
          ))}
        </>
      )}
      {nodes.map((n) => (
        <details key={n.id} className="advice personal">
          <summary>
            {n.name} · {n.band || 'Enlace não informado'} · {n.clients} conectado(s)
          </summary>
          {monitorStore
            .getSnapshot()
            ?.clients.filter((c) => c.nodeId === n.id && c.online && !c.ambiguous)
            .map((c) => (
              <div key={c.id} className="line">
                {c.name} · {c.connection}
                <Rate bytes={c.download + c.upload} direction="down" />
              </div>
            ))}
        </details>
      ))}
    </div>
  );
}
