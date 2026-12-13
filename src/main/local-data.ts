import { network, preset, networkChange, verifiedController } from './networks';
import type { Preset, Network } from '../shared/networks';
import type { ConnectionStatus } from '../shared/types';
import { notices, rules, schedule, speedSchema, runSpeed, due } from './speed';
import { cycle, initialRules, silent, type Inbox, type Rules, type Daily, type Speed } from '../shared/usage';
import { volumeBytes } from '../shared/observability';
import { profileSchema, mapSchema } from './devices';
import type { Profile, LocationInput, Location } from '../shared/devices';
import { Observer } from './diagnosis';
import { incidents, type Incident } from '../shared/diagnosis';
import type { MonitoringState } from '../shared/monitoring';
const eventList = z
  .array(
    z.strictObject({
      kind: z.enum(incidents),
      start: z.number().int().nonnegative(),
      end: z.number().int().nonnegative(),
      resolved: z.boolean(),
    }),
  )
  .max(12000);
import { z } from 'zod';
import { readFile, rename, writeFile, stat, unlink } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import { join } from 'node:path';
import { cards, defaults } from '../shared/panel';
import type { MonitoringCollector } from './monitoring/collector';
import { AppError } from './errors';
const ids = z
  .array(z.enum(cards))
  .max(cards.length)
  .refine((a) => new Set(a).size === a.length);
export const panelSchema = z.strictObject({
  theme: z.enum(['auto', 'dark', 'light']),
  compact: z.boolean(),
  collapsed: z.boolean(),
  private: z.boolean(),
  order: ids.refine((a) => a.length === cards.length),
  hidden: ids,
  wide: ids,
});
export const scopeKey = (identity: string) =>
  createHash('sha256')
    .update(identity.slice(identity.indexOf(':') + 1))
    .digest('hex');
// Additive companion files, separate from the user's existing SQLite history.
export class LocalData {
  audit(value?: {
    at: number;
    action: 'configuração' | 'operação';
    outcome: 'aplicada' | 'incerta' | 'recusada';
  }) {
    return this.access(
      'audit',
      z
        .array(
          z.strictObject({
            at: z.number().int(),
            action: z.enum(['configuração', 'operação']),
            outcome: z.enum(['aplicada', 'incerta', 'recusada']),
          }),
        )
        .max(5000),
      [],
      value
        ? (old) =>
            [value, ...old.filter((e) => e.at !== value.at && e.at > Date.now() - 365 * 86400000)].slice(
              0,
              5000,
            )
        : undefined,
    );
  }
  presets(value?: Preset) {
    return this.access<Preset[]>(
      'presets',
      z.array(preset).max(32),
      [],
      value ? (old) => [value, ...old.filter((p) => p.name !== value.name)] : undefined,
    );
  }
  networks(session: ConnectionStatus, change?: z.infer<typeof networkChange>) {
    const current = scopeKey(this.collector.identity());
    const demo = this.collector.snapshot().demo;
    if (!demo) verifiedController(this.collector.snapshot().nodes);
    return this.access<Network[]>(
      'networks',
      z.array(network).max(32),
      [],
      change
        ? (old) =>
            change.op === 'remove'
              ? old.filter((x) => x.key !== change.key)
              : [
                  {
                    key: current,
                    name: change.name,
                    model: session.model,
                    last: Date.now(),
                    host: demo ? '192.168.0.1' : session.host,
                  },
                  ...old.filter((x) => x.key !== current),
                ]
        : undefined,
      true,
    ).then((items) => ({ items, current }));
  }
  private newest = '';
  blocked = false;
  private checking = false;
  private nextCheck = 0;
  private abort?: AbortController;
  private mute = true;
  private prompted = false;
  private lastAttempt = 0;
  notify: () => void = () => {};
  allowed() {
    return !this.mute;
  }
  cancel() {
    this.abort?.abort();
    return true;
  }
  private history(value?: Speed) {
    return this.access<Speed[]>(
      'speeds',
      z.array(speedSchema).max(5000),
      [],
      value
        ? (old) => [value, ...old.filter((v) => v.at > Date.now() - 731 * 86400000)].slice(0, 5000)
        : undefined,
    );
  }
  private alerts(value?: Inbox['alerts']) {
    return this.access(
      'alerts',
      notices,
      [],
      value
        ? (old) =>
            [
              ...value,
              ...old.filter((v) => v.at > Date.now() - 90 * 86400000 && !value.some((e) => e.id === v.id)),
            ].slice(0, 1000)
        : undefined,
    );
  }
  private seen(input?: string[]) {
    return this.access<string[]>(
      'read',
      z.array(z.string().max(180)).max(2000),
      [],
      input ? (old) => [...new Set([...input, ...old])].slice(0, 2000) : undefined,
    );
  }
  async inbox(): Promise<Inbox> {
    const id = this.collector.identity();
    const [read, speeds, alerts, settings, daily] = await Promise.all([
      this.seen(),
      this.history(),
      this.alerts(),
      this.preferences(),
      this.daily(),
    ]);
    this.collector.assertIdentity(id);
    return {
      read,
      speeds: speeds.filter((v) => v.at > Date.now() - 731 * 86400000),
      alerts: alerts.filter((v) => v.at > Date.now() - 90 * 86400000),
      rules: settings,
      daily,
      running: !!this.abort,
    };
  }
  async mark(ids: string[]) {
    const id = this.collector.identity(),
      events = this.collector.snapshot().recentEvents;
    const allowed = new Set([...events, ...(await this.alerts())].map((e) => e.id));
    this.collector.assertIdentity(id);
    if (ids.some((x) => !allowed.has(x))) throw new AppError('FORBIDDEN', 'Aviso indisponível.');
    return this.seen(ids);
  }
  async preferences(value?: Rules) {
    const r = await this.access('rules', rules, initialRules, value ? () => value : undefined);
    this.mute = silent(r, Date.now());
    return r;
  }
  daily(value?: Daily | null) {
    return this.access<Daily | null>(
      'daily',
      schedule.nullable(),
      null,
      value === undefined ? undefined : () => value,
    );
  }
  private attempt(value?: number) {
    return this.access('test-time', z.number().int().nonnegative(), 0, value ? () => value : undefined);
  }
  async measure(limit: 50 | 250, confirm?: () => Promise<boolean>) {
    const id = this.collector.identity(),
      s = this.collector.snapshot();
    if (this.blocked || s.demo || s.status !== 'collecting' || !s.overview?.internet)
      throw new AppError('FORBIDDEN', 'Teste externo disponível apenas em uma rede real ativa.');
    if (this.abort || this.prompted) throw new AppError('LOCKED', 'Já existe um teste em andamento.');
    this.prompted = true;
    try {
      const previous = await this.attempt();
      this.collector.assertIdentity(id);
      if (Date.now() - Math.max(previous, this.lastAttempt) < 300000)
        throw new AppError('LOCKED', 'Aguarde cinco minutos entre testes.');
      if (confirm && !(await confirm())) return false;
      this.collector.assertIdentity(id);
      if (this.blocked || this.collector.snapshot().status !== 'collecting') return false;
      this.lastAttempt = Date.now();
      await this.attempt(this.lastAttempt);
      this.collector.assertIdentity(id);
      this.abort = new AbortController();
      this.collector.testing = true;
      this.collector.speedState(true);
      const result = await runSpeed(limit, this.abort);
      this.collector.assertIdentity(id);
      await this.history(result);
      return true;
    } finally {
      this.prompted = false;
      this.abort = undefined;
      this.collector.testing = false;
      this.collector.speedState(false);
    }
  }
  async setDaily(value: Daily | null, confirm: () => Promise<boolean>) {
    const id = this.collector.identity();
    if (value && (this.collector.snapshot().demo || !(await confirm()))) return false;
    this.collector.assertIdentity(id);
    await this.daily(value);
    return true;
  }
  private async check(id: string, s: MonitoringState) {
    const at = Date.now();
    const [r, daily, previous, prior, profiles] = await Promise.all([
      this.preferences(),
      this.daily(),
      this.attempt(),
      this.alerts(),
      this.profiles(),
    ]);
    this.collector.assertIdentity(id);
    if (
      !this.blocked &&
      daily &&
      due(daily, at, previous) &&
      s.status === 'collecting' &&
      s.overview?.internet &&
      !s.demo
    )
      void this.measure(daily.limit).catch(() => {});
    const pending: Inbox['alerts'] = [];
    const add = (id: string, text: string) => {
      if (!prior.some((v) => v.id === id)) pending.push({ at, id, text });
    };
    if (r.gb > 0) {
      const { from } = cycle(at, r.day);
      if (at > from) {
        const totals = (await this.collector.observation({ range: 'custom', from, to: at })).totals;
        const n = Number(volumeBytes(totals)) / 1e9;
        for (const mark of [50, 75, 90, 100])
          if (n >= (r.gb * mark) / 100)
            add(
              'quota-' + from + '-' + mark,
              'Franquia em ' +
                mark +
                '% ou mais · ' +
                (totals.basis === 'measured' ? 'medida' : 'inclui estimativas'),
            );
      }
    }
    this.collector.assertIdentity(id);
    if (profiles.some((p) => p.alerts && p.goal)) {
      const month = await this.collector.observation({ range: 'month' });
      for (const p of profiles)
        if (
          p.alerts &&
          p.goal &&
          month.devices.some((d) => d.mac === p.mac && Number(volumeBytes(d.volume)) >= p.goal * 1e9)
        )
          add(
            'goal-' + month.from + '-' + p.mac,
            'Meta de consumo atingida · ' + (p.alias || p.category) + ' · pode incluir estimativas',
          );
    }
    this.collector.assertIdentity(id);
    if (pending.length) {
      await this.alerts(pending);
      if (!this.mute && s.settings.alerts && !s.settings.muted && !s.demo) this.notify();
    }
  }
  private observer = new Observer();
  private owner = '';
  private failed = false;
  record(s: MonitoringState) {
    if (!s.sampledAt) return;
    let id: string;
    try {
      id = this.collector.identity();
    } catch {
      return;
    }
    if (id !== this.owner) {
      this.cancel();
      this.mute = true;
      this.nextCheck = 0;
      this.owner = id;
      this.newest = '';
      this.observer = new Observer();
      this.failed = false;
    }
    const event = s.recentEvents[0];
    if (event && event.id !== this.newest) {
      const last = this.newest;
      this.newest = event.id;
      const next = s.recentEvents.slice(
        0,
        last && s.recentEvents.some((e) => e.id === last)
          ? s.recentEvents.findIndex((e) => e.id === last)
          : 100,
      );
      void this.alerts(next.map((e) => ({ id: e.id, at: e.at, text: e.message.slice(0, 220) }))).catch(
        () => {},
      );
    }
    if (!this.checking && Date.now() >= this.nextCheck) {
      this.nextCheck = Date.now() + 60000;
      this.checking = true;
      void this.check(id, s)
        .catch(() => {})
        .finally(() => {
          this.checking = false;
        });
    }
    const events = this.observer.observe(s, Date.now());
    if (events.length)
      void this.incidents(events).catch(() => {
        if (this.owner === id) this.failed = true;
      });
  }
  private incidents(add?: Incident[]) {
    return this.access<Incident[]>(
      'incidents',
      eventList,
      [],
      add
        ? (old) => [...add, ...old].filter((e) => Date.now() - e.end < 731 * 86400000).slice(0, 12000)
        : undefined,
    );
  }
  async diagnosis() {
    const owner = this.collector.identity();
    const events = await this.incidents();
    this.collector.assertIdentity(owner);
    if (owner !== this.owner || this.failed)
      throw new AppError('OFFLINE', 'Histórico de incidentes indisponível.');
    return this.observer.report(
      events.filter((e) => Date.now() - e.end < 731 * 86400000),
      Date.now(),
    );
  }
  async clear() {
    this.cancel();
    await this.access('speeds', z.array(speedSchema), [], () => []);
    await this.access('alerts', notices, [], () => []);
    await this.access('read', z.array(z.string()), [], () => []);
    await this.access('incidents', eventList, [], () => []);
    this.owner = '';
    this.observer = new Observer();
  }
  verifyDevice(mac: string) {
    this.collector.identity();
    if (!this.collector.snapshot().clients.some((c) => c.mac === mac && !c.ambiguous))
      throw new AppError('FORBIDDEN', 'Dispositivo fora desta rede ou em transição.');
  }
  profiles(input?: Profile) {
    if (input) this.verifyDevice(input.mac);
    return this.access<Profile[]>(
      'profiles',
      z.array(profileSchema).max(512),
      [],
      input ? (old) => [input, ...old.filter((p) => p.mac !== input.mac)] : undefined,
    );
  }
  location(input?: LocationInput | 'clear') {
    if (
      input &&
      input !== 'clear' &&
      input.node &&
      !this.collector.snapshot().nodes.some((n) => n.id === input.node)
    )
      throw new AppError('FORBIDDEN', 'Nó indisponível.');
    return this.access<Location[]>(
      'map',
      mapSchema,
      [],
      input
        ? (old) =>
            input === 'clear'
              ? []
              : [
                  { ...input, at: Date.now() },
                  ...old.filter((p) => !input.node || p.node !== input.node),
                ].slice(0, 300)
        : undefined,
    );
  }
  picture(mac?: string, data?: string) {
    if (mac) this.verifyDevice(mac);
    return this.access(
      'image-' + (mac?.replaceAll(':', '') ?? 'plan'),
      z
        .string()
        .max(1800000)
        .regex(/^(?:data:image\/jpeg;base64,[A-Za-z0-9+/=]+)?$/),
      '',
      data === undefined ? undefined : () => data,
    );
  }
  private chain = Promise.resolve();
  private demo = new Map<string, unknown>();
  private lastDemo = '';
  constructor(
    private root: string,
    private collector: MonitoringCollector,
  ) {}
  private access<T>(key: string, schema: z.ZodType<T>, fallback: T, update?: (old: T) => T, global = false) {
    const id = this.collector.identity(),
      demo = this.collector.snapshot().demo;
    const file = join(this.root, (global ? 'desktop' : scopeKey(id)) + '-' + key + '.json');
    const task = this.chain.then(async () => {
      this.collector.assertIdentity(id);
      let current = fallback;
      if (demo) {
        if (this.lastDemo !== id) {
          this.demo.clear();
          this.lastDemo = id;
        }
        if (this.demo.has(key)) current = schema.parse(this.demo.get(key));
      } else
        try {
          if ((await stat(file)).size > 2000000) throw Error();
          current = schema.parse(JSON.parse(await readFile(file, 'utf8')));
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT')
            throw new AppError(
              'CONFLICT',
              'Os dados locais não puderam ser validados. O arquivo foi preservado.',
            );
        }
      this.collector.assertIdentity(id);
      if (!update) return current;
      const next = schema.parse(update(current));
      if (demo) this.demo.set(key, next);
      else {
        const temp = file + '.' + randomUUID();
        const body = JSON.stringify(next);
        if (Buffer.byteLength(body) > 2000000) throw new AppError('VALIDATION', 'Limite do perfil atingido.');
        try {
          await writeFile(temp, body, { flag: 'wx', mode: 0o600, flush: true });
          this.collector.assertIdentity(id);
          await rename(temp, file);
        } finally {
          await unlink(temp).catch(() => {});
        }
      }
      this.collector.assertIdentity(id);
      return next;
    });
    this.chain = task.then(
      () => {},
      () => {},
    );
    return task;
  }
  panel(input?: z.infer<typeof panelSchema>) {
    return this.access('panel', panelSchema, defaults(), input ? () => input : undefined);
  }
}
