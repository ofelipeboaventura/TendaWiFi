import { get } from 'node:https';
import { networkChange, key, preset } from './networks';
import { scopeKey } from './local-data';
import { toDataURL } from 'qrcode';
import { qrEscape } from '../shared/networks';
import { SessionLock } from './session-lock';
import { budget, schedule, rules } from './speed';
import { profileSchema, pointSchema, imageInput, dimensions } from './devices';
import { open } from 'node:fs/promises';
import { overlaps } from '../shared/incident-days';
import { incidents } from '../shared/diagnosis';
import { LocalData, panelSchema } from './local-data';
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  protocol,
  session,
  Tray,
  nativeImage,
  Notification,
  powerMonitor,
  dialog,
  type IpcMainInvokeEvent,
} from 'electron';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, sep, extname, dirname, isAbsolute } from 'node:path';
import { z } from 'zod';
import type { DesktopCommand, ErrorCode, Result, Values } from '../shared/types';
import { actionSchema, AppService, clientChangeSchema } from './service';
import { FileVault } from './files';
import { AppError } from './errors';
import { loadAutoLoginConfig } from './auto-login';
import { MonitoringCollector } from './monitoring/collector';
import { WorkerStore } from './monitoring/storage';
import { ExtraQuality } from './monitoring/extra-quality';
import { WindowsProbes } from './monitoring/probes';
import { settingsSchema, querySchema, pauseSchema, exportSchema } from './monitoring/metrics';
import { layoutSchema, savedIdSchema } from './monitoring/reports';
import { csv } from './monitoring/metrics';
import { observationSchema } from './monitoring/calendar';
import { exportObservation as observationCSV } from './monitoring/observation-export';
import { startupStatus, setStartup } from './startup';
import { exportHistory } from './monitoring/export';

let checkAfter = 0;
async function latestVersion() {
  const id = monitoring.identity();
  if (service.connection().demo || Date.now() < checkAfter)
    throw new AppError('LOCKED', 'Consulta indisponível. Aguarde um minuto ou saia da demonstração.');
  checkAfter = Date.now() + 60000;
  const answer = await dialog.showMessageBox(mainWindow, {
    message: 'Consultar a última versão no GitHub?',
    detail: 'O GitHub recebe seu IP. Nenhum arquivo será baixado ou executado.',
    buttons: ['Cancelar', 'Consultar'],
    defaultId: 0,
    cancelId: 0,
  });
  monitoring.assertIdentity(id);
  if (answer.response !== 1 || locked) return '';
  const tag = await new Promise<string>((resolve, reject) => {
    const request = get(
      'https://api.github.com/repos/ofelipeboaventura/TendaWiFi/releases/latest',
      {
        signal: AbortSignal.timeout(9000),
        headers: { 'User-Agent': 'TendaWiFiDesktop', Accept: 'application/vnd.github+json' },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.destroy();
          reject(Error());
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('error', reject);
        res.on('data', (b: Buffer) => {
          size += b.length;
          if (size > 256000) res.destroy(Error());
          else chunks.push(b);
        });
        res.on('end', () => {
          try {
            resolve(
              z
                .object({ tag_name: z.string().regex(/^v[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}$/) })
                .parse(JSON.parse(Buffer.concat(chunks).toString())).tag_name,
            );
          } catch {
            reject(Error());
          }
        });
      },
    );
    request.on('error', reject);
  }).catch(() => {
    throw new AppError('OFFLINE', 'Não foi possível verificar a versão pública.');
  });
  monitoring.assertIdentity(id);
  return tag;
}
let kiosk = false;
async function guestQr(input: { band: string; password: string; save: boolean }) {
  const id = monitoring.identity();
  const v = (await service.readFeature({ id: 'guest' })).values;
  monitoring.assertIdentity(id);
  const ssid = v['wifiGuest.guestSSID' + input.band];
  if (!v['wifiGuest.guestEn'] || typeof ssid !== 'string' || !ssid)
    throw new AppError('FORBIDDEN', 'Ative a banda da rede de visitantes antes de gerar o código.');
  const secure = v['wifiGuest.guestSecurityMode'];
  if (typeof secure !== 'boolean' || (secure ? !/^[ -~]{8,63}$/.test(input.password) : !!input.password))
    throw new AppError(
      'VALIDATION',
      'Confira a senha da rede de visitantes ou deixe em branco se for aberta.',
    );
  const url = await toDataURL(
    'WIFI:T:' +
      (secure ? 'WPA' : 'nopass') +
      ';S:' +
      qrEscape(ssid) +
      ';P:' +
      qrEscape(input.password) +
      ';;',
    { width: 360, margin: 4 },
  );
  monitoring.assertIdentity(id);
  if (input.save) {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'O código dá acesso à rede. Salvar em local privado?',
      defaultPath: 'Visitantes.png',
      filters: [{ name: 'PNG', extensions: ['png'] }],
    });
    monitoring.assertIdentity(id);
    if (result.canceled || !result.filePath) return '';
    if (locked || extname(result.filePath).toLowerCase() !== '.png')
      throw new AppError('VALIDATION', 'Use PNG.');
    await writeFile(result.filePath, Buffer.from(url.split(',')[1], 'base64'), { flag: 'wx', mode: 0o600 });
  }
  return url;
}
const guard = new SessionLock();
let locked = false,
  legacy = false,
  lastInteraction = Date.now(),
  lockRevision = 0;

function lockScreen() {
  if (locked || !service.connection().connected) return;
  locked = true;
  local.blocked = true;
  kiosk = false;
  lockRevision++;
  local.cancel();
  updateTray();
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.reload();
}
async function authorizeVault(host: string) {
  const r = await dialog.showMessageBox(mainWindow, {
    type: 'warning',
    title: 'Login automático',
    message: 'Salvar a senha de ' + host + ' protegida pelo Windows?',
    detail:
      'O aplicativo tentará entrar automaticamente ao iniciar. Use somente em rede confiável. O protocolo do roteador não autentica o servidor. A configuração anterior será substituída. O arquivo .env.local não será alterado.',
    buttons: ['Cancelar', 'Salvar e ativar'],
    defaultId: 0,
    cancelId: 0,
  });
  return r.response === 1;
}
async function signIn(input: { host: string; password: string; remember?: boolean; expected?: string }) {
  const revision = lockRevision;
  const status = await service.connect({ host: input.host, password: input.password });
  if (input.expected) {
    try {
      if (scopeKey('active:' + (await service.controllerProfile())) !== input.expected) throw Error();
    } catch {
      await service.disconnect();
      throw new AppError('AUTH', 'O controlador não corresponde à rede selecionada.');
    }
  }
  kiosk = false;
  guard.begin(input.password);
  if (revision === lockRevision) {
    locked = false;
    local.blocked = false;
  }
  lastInteraction = Date.now();
  if (input.remember && (await authorizeVault(input.host)) && revision === lockRevision) {
    try {
      await guard.save({ host: input.host, password: input.password });
      legacy = false;
    } catch {
      dialog.showErrorBox('Cofre indisponível', 'A conexão foi estabelecida, mas a senha não foi salva.');
    }
  }
  return status;
}
async function confirmTest(limit: number, hour?: number) {
  const answer = await dialog.showMessageBox(mainWindow, {
    type: 'warning',
    title: 'Autorizar medição externa',
    message:
      hour === undefined
        ? 'Medir velocidade agora?'
        : 'Autorizar medição diária às ' + hour + 'h de Brasília nesta rede?',
    detail:
      'Até ' +
      limit +
      ' MB de carga por execução. A Cloudflare recebe seu IP público e processa medições. Origem deste computador. Pode afetar o desempenho e consumir franquia. Política em speed.cloudflare.com.',
    buttons: ['Cancelar', 'Autorizar'],
    defaultId: 0,
    cancelId: 0,
  });
  return answer.response === 1;
}
let local: LocalData;

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'tenda',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: false },
  },
]);
const autoLoginEnvironment: NodeJS.ProcessEnv = {};
for (const key of ['TENDA_AUTO_LOGIN', 'TENDA_ROUTER_HOST', 'TENDA_ROUTER_PASSWORD'])
  if (process.env[key] !== undefined) autoLoginEnvironment[key] = process.env[key];
delete process.env.TENDA_ROUTER_PASSWORD;
// Main-process kill switch, also used by read-only integration checks. Never supplied to a renderer.
const resourceDiagnosticsAllowed = process.env.TENDA_RESOURCE_DIAGNOSTICS !== 'false';
delete process.env.TENDA_RESOURCE_DIAGNOSTICS;
app.enableSandbox();
const devOrigin =
  !app.isPackaged && process.env.TENDA_DEV_URL === 'http://127.0.0.1:5173'
    ? process.env.TENDA_DEV_URL
    : undefined;
const allowedOrigin = devOrigin ?? 'tenda://app';
const csp =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; frame-ancestors 'none'";
let mainWindow: BrowserWindow;
let service: AppService;
let monitoring: MonitoringCollector;
let tray: Tray;
let quitting = false,
  shutdownComplete = false,
  shutdownStarted = false;
let connectionQueue: Promise<unknown> = Promise.resolve();
function connectionAction<T>(action: () => Promise<T>): Promise<T> {
  const next = connectionQueue.then(async () => {
    local?.cancel();
    await monitoring.stop();
    const result = await action();
    if (service.connection().connected) await monitoring.start();
    updateTray();
    return result;
  });
  connectionQueue = next.catch(() => undefined);
  return next;
}
let startupLogin: Promise<Error | null> | undefined;
const callTimes: number[] = [];
const passphrase = z.string().min(12).max(128);
const empty = z.undefined();
const previewId = z.object({ id: z.string().min(1).max(180) }).strict();
const schemas: Record<DesktopCommand, z.ZodType> = {
  latestVersion: empty,
  networks: networkChange.optional(),
  presets: preset.optional(),
  guestQr: z.strictObject({
    band: z.enum(['', '_5g', '_6g']),
    password: z.string().max(63),
    save: z.boolean(),
  }),
  enterDisplay: empty,
  leaveDisplay: empty,
  lockPanel: empty,
  lockTimeout: z
    .number()
    .int()
    .refine((n) => [0, 5, 15, 30, 60].includes(n)),
  credential: z.strictObject({ action: z.enum(['save', 'forget']), password: z.string().min(1).max(63) }),
  protection: empty,
  inbox: empty,
  setRules: rules,
  markRead: z.array(z.string().max(180)).max(1100),
  startSpeed: budget,
  stopSpeed: empty,
  setDaily: schedule.nullable(),
  profiles: empty,
  updateProfile: profileSchema,
  coverageMap: empty,
  markLocation: pointSchema,
  picture: imageInput,
  diagnosis: empty,
  incidentExport: z
    .strictObject({
      format: z.enum(['csv', 'pdf']),
      from: z.number().int().nonnegative(),
      to: z.number().int().positive(),
      kind: z.enum(incidents).optional(),
    })
    .refine((v) => v.from < v.to && v.to <= Date.now() + 86400000),
  panelRead: empty,
  panelSave: panelSchema,
  connect: z
    .object({
      host: z.string().min(7).max(15),
      password: z.string().min(1).max(63),
      remember: z.boolean().optional(),
      expected: key.optional(),
    })
    .strict(),
  demo: empty,
  disconnect: empty,
  connection: empty,
  overview: empty,
  clients: empty,
  mesh: empty,
  features: empty,
  readFeature: z.object({ id: z.string().min(1).max(64) }).strict(),
  prepareChange: z
    .object({
      id: z.string().min(1).max(64),
      revision: z.string().regex(/^[a-f0-9]{64}$/),
      values: z.record(z.string().max(150), z.unknown()),
    })
    .strict(),
  prepareClientChange: clientChangeSchema,
  prepareAction: actionSchema,
  applyChange: previewId.extend({ password: z.string().min(1).max(63).optional() }),
  cancelChange: previewId,
  selectFile: z
    .object({ kind: z.enum(['firmware', 'configuration']), passphrase: passphrase.optional() })
    .strict()
    .refine((p) => !p.passphrase || p.kind === 'configuration'),
  backup: z.strictObject({ passphrase }).optional(),
  logs: empty,
  maintenanceStatus: empty,
  observationIntelligence: observationSchema,
  observationReports: empty,
  observationLayout: empty,
  saveObservationLayout: layoutSchema,
  exportSavedReport: savedIdSchema,
  observationQuality: observationSchema,
  observationReport: observationSchema,
  observationDevice: observationSchema.refine((v) => !!v.deviceMac),
  exportObservation: z.strictObject({
    range: z.enum(['today', 'yesterday', '7d', 'month', 'lastMonth', 'year', 'custom']),
    from: z.number().int().nonnegative().optional(),
    to: z.number().int().nonnegative().optional(),
    deviceMac: z
      .string()
      .regex(/^(?:[A-F0-9]{2}:){5}[A-F0-9]{2}$/)
      .optional(),
    kind: z.enum(['volumes', 'inventory', 'events']),
  }),
  desktopStartup: empty,
  desktopSetStartup: z.strictObject({ enabled: z.boolean() }),
  monitoringStatus: empty,
  monitoringHistory: querySchema,
  monitoringSaveSettings: settingsSchema,
  monitoringPause: pauseSchema,
  monitoringClearHistory: empty,
  exportMonitoring: exportSchema,
};
const codes: ErrorCode[] = [
  'VALIDATION',
  'AUTH',
  'LOCKED',
  'OFFLINE',
  'TIMEOUT',
  'UNCERTAIN',
  'CONFLICT',
  'UNSUPPORTED',
  'ROUTER',
  'FORBIDDEN',
  'INTERNAL',
];
export function toPublicError(error: unknown): Result<never> {
  if (error instanceof z.ZodError)
    return {
      ok: false,
      error: {
        code: 'VALIDATION',
        message: 'Verifique o formato, os limites e os campos informados. Nenhuma alteração foi aplicada.',
      },
    };
  if (
    error instanceof AppError ||
    (error instanceof Error && 'code' in error && codes.includes(error.code as ErrorCode))
  )
    return { ok: false, error: { code: (error as AppError).code, message: error.message.slice(0, 800) } };
  return {
    ok: false,
    error: {
      code: 'INTERNAL',
      message: 'Não foi possível concluir a operação. Atualize os dados e tente novamente.',
    },
  };
}
function validateSender(event: IpcMainInvokeEvent) {
  if (
    !mainWindow ||
    mainWindow.isDestroyed() ||
    event.sender !== mainWindow.webContents ||
    event.senderFrame !== mainWindow.webContents.mainFrame
  )
    throw new AppError('FORBIDDEN', 'Origem da operação não autorizada.');
  const url = new URL(event.senderFrame.url);
  if (devOrigin ? url.origin !== devOrigin : url.protocol !== 'tenda:' || url.host !== 'app')
    throw new AppError('FORBIDDEN', 'Origem da operação não autorizada.');
  const now = Date.now();
  while (callTimes.length && now - callTimes[0] > 60_000) callTimes.shift();
  if (callTimes.length >= 240)
    throw new AppError('LOCKED', 'Muitas solicitações. Aguarde alguns segundos antes de continuar.');
  callTimes.push(now);
}
async function picture(input: z.infer<typeof imageInput>) {
  const id = monitoring.identity();
  if (input.operation !== 'choose')
    return local.picture(input.mac, input.operation === 'clear' ? '' : undefined);
  if (input.mac) local.verifyDevice(input.mac);
  const result = await dialog.showOpenDialog(mainWindow, {
    title: input.mac ? 'Foto do dispositivo' : 'Planta da residência',
    properties: ['openFile'],
    filters: [{ name: 'Imagens', extensions: ['jpg', 'jpeg', 'png'] }],
  });
  monitoring.assertIdentity(id);
  if (result.canceled) return local.picture(input.mac);
  const path = result.filePaths[0],
    ext = extname(path).toLowerCase();
  const invalid = new AppError('VALIDATION', 'Selecione PNG ou JPEG válido de até 5 MB e 12 megapixels.');
  if (!['.jpg', '.jpeg', '.png'].includes(ext)) throw invalid;
  const file = await open(path, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > 5000000) throw invalid;
    const bytes = Buffer.alloc(stat.size);
    if ((await file.read(bytes, 0, bytes.length, 0)).bytesRead !== bytes.length) throw invalid;
    const d = dimensions(bytes, ext !== '.png');
    if (!d || d[0] * d[1] > 12000000 || d.some((n) => n < 1 || n > 5000)) throw invalid;
    const image = nativeImage.createFromBuffer(bytes);
    if (image.isEmpty()) throw invalid;
    const out = image.resize({ width: Math.min(d[0], input.mac ? 120 : 1200) }).toJPEG(80);
    monitoring.assertIdentity(id);
    return local.picture(input.mac, 'data:image/jpeg;base64,' + out.toString('base64'));
  } finally {
    await file.close();
  }
}
function registerIPC() {
  const handlers: Record<DesktopCommand, (payload: any) => unknown> = {
    latestVersion: latestVersion,
    networks: (v) => local.networks(service.connection(), v),
    presets: (v) => local.presets(v),
    guestQr: guestQr,
    enterDisplay: () => {
      monitoring.identity();
      kiosk = true;
      local.blocked = true;
      local.cancel();
      updateTray();
      mainWindow.setFullScreen(true);
      return true;
    },
    leaveDisplay: () => {
      monitoring.identity();
      mainWindow.setFullScreen(false);
      if (service.connection().demo) {
        kiosk = false;
        local.blocked = false;
        updateTray();
      } else lockScreen();
      return true;
    },
    lockPanel: () => {
      monitoring.identity();
      lockScreen();
      return true;
    },
    lockTimeout: (n) => {
      monitoring.identity();
      lastInteraction = Date.now();
      guard.minutes = n;
      return n;
    },
    credential: async (v) => {
      const id = monitoring.identity(),
        c = service.connection();
      if (c.demo) throw new AppError('FORBIDDEN', 'Demonstração.');
      guard.verify(v.password);
      if (v.action === 'save' && !(await authorizeVault(c.host))) return false;
      monitoring.assertIdentity(id);
      if (locked) return false;
      await guard.save(v.action === 'save' ? { host: c.host, password: v.password } : undefined);
      legacy = false;
      return true;
    },
    protection: async () => ({ timeout: guard.minutes, legacy, audit: await local.audit() }),
    inbox: () => local.inbox(),
    setRules: (v) => local.preferences(v),
    markRead: (v) => local.mark(v),
    startSpeed: (v) => local.measure(v, () => confirmTest(v)),
    stopSpeed: () => {
      monitoring.identity();
      return local.cancel();
    },
    setDaily: (v) => local.setDaily(v, () => confirmTest(v.limit, v.hour)),
    profiles: () => local.profiles(),
    updateProfile: (p) => local.profiles(p),
    coverageMap: () => local.location(),
    markLocation: (p) => local.location(p),
    picture: picture,
    diagnosis: () => local.diagnosis(),
    incidentExport: async (input) => {
      const id = monitoring.identity(),
        report = await local.diagnosis();
      const output = await dialog.showSaveDialog(mainWindow, {
        defaultPath: 'TendaWiFi-incidentes.' + input.format,
        filters: [{ name: input.format.toUpperCase(), extensions: [input.format] }],
      });
      monitoring.assertIdentity(id);
      if (output.canceled || !output.filePath) return false;
      if (extname(output.filePath).toLowerCase() !== '.' + input.format)
        throw new AppError('VALIDATION', 'Extensão inválida.');
      const content =
        input.format === 'pdf'
          ? await mainWindow.webContents.printToPDF({ pageSize: 'A4', printBackground: false })
          : csv([
              ['Início', 'Fim observado', 'Tipo', 'Resolvido'],
              ...report.events
                .filter((e) => overlaps(e, input.from, input.to) && (!input.kind || e.kind === input.kind))
                .map((e) => [
                  new Date(e.start).toISOString(),
                  new Date(e.end).toISOString(),
                  e.kind,
                  e.resolved ? 'Sim' : 'Não',
                ]),
            ]);
      monitoring.assertIdentity(id);
      await writeFile(output.filePath, content, { flag: 'wx', mode: 0o600 });
      return true;
    },
    panelRead: () => local.panel(),
    panelSave: (input) => local.panel(input),
    connect: (input) => connectionAction(() => signIn(input)),
    demo: () =>
      connectionAction(async () => {
        const status = await service.demo();
        guard.reset();
        locked = false;
        local.blocked = false;
        return status;
      }),
    disconnect: () =>
      connectionAction(() => {
        guard.reset();
        return service.disconnect();
      }),
    connection: async () => {
      const pending = startupLogin;
      startupLogin = undefined;
      const error = await pending;
      if (error) throw error;
      return service.connection();
    },
    overview: () => service.overview(),
    clients: () => service.clients(),
    mesh: () => service.mesh(),
    features: () => service.definitions(),
    readFeature: (input) => service.readFeature(input),
    prepareChange: (input) =>
      service.prepareChange(input as { id: string; values: Values; revision: string }),
    prepareClientChange: (input) => service.prepareClientChange(input),
    prepareAction: (input) => service.prepareAction(input),
    applyChange: async (input) => {
      if (!service.connection().demo) guard.verify(input.password);
      const action = input.id.startsWith('feature:') ? 'configuração' : 'operação';
      const id = monitoring.identity(),
        at = Date.now();
      await local.audit({ at, action, outcome: 'incerta' });
      monitoring.assertIdentity(id);
      if (locked || kiosk) throw new AppError('LOCKED', 'O painel foi bloqueado.');
      try {
        const result = await service.applyChange({ id: input.id });
        try {
          monitoring.assertIdentity(id);
          await local.audit({ at, action, outcome: result.uncertain ? 'incerta' : 'aplicada' });
        } catch {}
        return result;
      } catch (error) {
        try {
          monitoring.assertIdentity(id);
          await local.audit({
            at,
            action,
            outcome:
              error instanceof AppError && ['FORBIDDEN', 'VALIDATION', 'CONFLICT'].includes(error.code)
                ? 'recusada'
                : 'incerta',
          });
        } catch {}
        throw error;
      }
    },
    cancelChange: (input) => service.cancelChange(input),
    selectFile: (input) => service.selectFile(input),
    backup: (input) => service.backup(input?.passphrase),
    logs: () => service.logs(),
    maintenanceStatus: () => service.maintenanceStatus(),
    observationIntelligence: (input) => monitoring.intelligence(input),
    observationReports: () => monitoring.reports(),
    observationLayout: () => monitoring.layout(),
    saveObservationLayout: (input) => monitoring.saveLayout(input),
    exportSavedReport: async (input) => {
      const identity = monitoring.identity(),
        report = await monitoring.savedReport(input.id),
        text = csv([
          [
            'Inicio UTC',
            'Fim UTC',
            'Cobertura %',
            'Origem',
            'Upload medido bytes',
            'Download medido bytes',
            'Upload estimado bytes',
            'Download estimado bytes',
            'Disponibilidade observada %',
          ],
          [
            new Date(report.from).toISOString(),
            new Date(report.to).toISOString(),
            report.coverage,
            report.totals.basis,
            report.totals.measuredUp,
            report.totals.measuredDown,
            report.totals.estimatedUp,
            report.totals.estimatedDown,
            report.availability,
          ],
          [],
          ['MAC', 'Nome', 'Volume observado bytes', 'Origem'],
          ...report.top.map((d) => [d.mac, d.name, d.bytes, d.basis]),
          [],
          [
            'Dia UTC',
            'Upload medido bytes',
            'Download medido bytes',
            'Upload estimado bytes',
            'Download estimado bytes',
            'Cobertura ms',
          ],
          ...report.days.map((d) => [
            new Date(d.at).toISOString(),
            d.measuredUp,
            d.measuredDown,
            d.estimatedUp,
            d.estimatedDown,
            d.coveredMs,
          ]),
        ]);
      const result = await dialog.showSaveDialog(mainWindow, {
        title: 'Exportar relatorio',
        defaultPath: 'TendaWiFi-' + report.id + '.csv',
        filters: [{ name: 'CSV', extensions: ['csv'] }],
      });
      if (result.canceled || !result.filePath) return { saved: false };
      monitoring.assertIdentity(identity);
      if (!result.filePath.toLowerCase().endsWith('.csv'))
        throw new AppError('VALIDATION', 'Escolha um arquivo CSV.');
      await writeFile(result.filePath, text, { mode: 0o600 });
      return { saved: true };
    },
    observationQuality: (input) => monitoring.qualityReport(input),
    observationReport: (input) => monitoring.observation(input),
    observationDevice: (input) => monitoring.device(input),
    desktopStartup: () => startupStatus(),
    desktopSetStartup: (input) => {
      if (!service.connection().connected)
        throw new AppError('AUTH', 'Conecte-se ao roteador antes de alterar a inicializacao.');
      if (service.connection().demo)
        throw new AppError('UNSUPPORTED', 'A demonstracao nao altera a inicializacao do Windows.');
      return setStartup(input.enabled);
    },
    exportObservation: async (input) => {
      const identity = monitoring.identity(),
        { kind, ...query } = input;
      const report = await monitoring.observation(query);
      const text = observationCSV(kind, report);
      if (Buffer.byteLength(text) > 8 * 1024 * 1024)
        throw new AppError('VALIDATION', 'Exportacao muito grande.');
      const result = await dialog.showSaveDialog(mainWindow, {
        title: 'Exportar observacoes',
        defaultPath: 'TendaWiFi-' + kind + '.csv',
        filters: [{ name: 'CSV', extensions: ['csv'] }],
      });
      if (result.canceled || !result.filePath) return { saved: false };
      monitoring.assertIdentity(identity);
      if (!result.filePath.toLowerCase().endsWith('.csv'))
        throw new AppError('VALIDATION', 'Escolha um arquivo CSV.');
      await writeFile(result.filePath, text, { mode: 0o600 });
      return { saved: true };
    },
    monitoringStatus: () => monitoring.status(),
    monitoringHistory: (input) => monitoring.history(input),
    monitoringSaveSettings: (input) => monitoring.saveSettings(input),
    monitoringPause: (input) => monitoring.pause(input.paused),
    monitoringClearHistory: async () => {
      const identity = monitoring.identity();
      const result = await dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: 'Apagar histórico local',
        message: 'Apagar os dados de monitoramento deste roteador?',
        detail:
          'Isso remove amostras, consumo, dispositivos conhecidos, eventos e relatórios armazenados neste computador. Não altera o roteador nem suas preferências.',
        buttons: ['Cancelar', 'Apagar histórico'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (result.response !== 1) return { cleared: false };
      monitoring.assertIdentity(identity);
      await monitoring.clearHistory();
      await local.clear();
      return { cleared: true };
    },
    exportMonitoring: async (input) => {
      const identity = monitoring.identity(),
        query = exportSchema.parse(input),
        history = await monitoring.history(
          querySchema.parse({
            period: query.period,
            ...(query.deviceMac ? { deviceMac: query.deviceMac } : {}),
          }),
        );
      const text = exportHistory(query, history);
      if (Buffer.byteLength(text) > 8 * 1024 * 1024)
        throw new AppError('VALIDATION', 'A exportação excede o limite permitido.');
      const result = await dialog.showSaveDialog(mainWindow, {
        title: 'Exportar monitoramento',
        defaultPath: `TendaWiFi-${query.kind}-${query.period}.csv`,
        filters: [{ name: 'CSV', extensions: ['csv'] }],
      });
      if (result.canceled || !result.filePath) return { saved: false };
      monitoring.assertIdentity(identity);
      if (!result.filePath.toLowerCase().endsWith('.csv'))
        throw new AppError('VALIDATION', 'Salve a exportação com extensão .csv.');
      await writeFile(result.filePath, text, { mode: 0o600 });
      return { saved: true };
    },
  };
  for (const name of Object.keys(handlers) as DesktopCommand[])
    ipcMain.handle(`tenda:${name}`, async (event, payload: unknown): Promise<Result<unknown>> => {
      try {
        validateSender(event);
        // IPC itself is not authorization. Bound and validate every request in the trusted process.
        if (payload !== undefined && JSON.stringify(payload).length > 64_000)
          throw new AppError('VALIDATION', 'A solicitação excede o tamanho permitido.');
        const input = schemas[name].parse(payload);
        if (
          kiosk &&
          ![
            'leaveDisplay',
            'lockPanel',
            'diagnosis',
            'monitoringStatus',
            'monitoringHistory',
            'observationReport',
            'panelRead',
            'connection',
            'features',
            'inbox',
          ].includes(name)
        )
          throw new AppError('FORBIDDEN', 'Painel em modo somente leitura.');
        if (locked && name !== 'connect' && name !== 'demo')
          throw new AppError('LOCKED', 'Painel bloqueado. Entre novamente.');
        return { ok: true, data: await handlers[name](input) };
      } catch (error) {
        return toPublicError(error);
      }
    });
}
async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 980,
    minHeight: 680,
    show: false,
    backgroundColor: '#0b101b',
    title: 'Tenda WiFi Desktop',
    icon: resolve(__dirname, '../resources/icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: resolve(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: !app.isPackaged,
      spellcheck: false,
    },
  });
  mainWindow.webContents.on('before-input-event', () => {
    lastInteraction = Date.now();
  });
  mainWindow.webContents.on('before-mouse-event', () => {
    lastInteraction = Date.now();
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-attach-webview', (event) => event.preventDefault());
  mainWindow.webContents.on('will-navigate', (event, destination) => {
    if (!destination.startsWith(`${allowedOrigin}/`) && destination !== allowedOrigin) event.preventDefault();
  });
  mainWindow.once('ready-to-show', () => {
    if (!process.argv.includes('--hidden')) mainWindow.show();
  });
  mainWindow.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  await mainWindow.loadURL(devOrigin ?? 'tenda://app/index.html');
}
async function bootstrap() {
  Menu.setApplicationMenu(null);
  app.setAppUserModelId('local.tendawifi.desktop');
  protocol.handle('tenda', async (request) => {
    try {
      const url = new URL(request.url);
      if (url.host !== 'app' || request.method !== 'GET') return new Response('Forbidden', { status: 403 });
      const root = resolve(__dirname, '../dist');
      const pathname = decodeURIComponent(url.pathname);
      if (pathname.includes('\0') || pathname.includes('\\'))
        return new Response('Forbidden', { status: 403 });
      const file = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
      if (
        !file.startsWith(root + sep) ||
        !['.html', '.js', '.css', '.svg', '.png', '.woff2'].includes(extname(file))
      )
        return new Response('Not found', { status: 404 });
      const content = await readFile(file);
      const mime: Record<string, string> = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.woff2': 'font/woff2',
      };
      return new Response(content, {
        status: 200,
        headers: {
          'Content-Type': mime[extname(file)],
          'Content-Security-Policy': csp,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store',
        },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    try {
      const url = new URL(details.url);
      const allowed =
        (url.protocol === 'tenda:' && url.hostname === 'app') ||
        Boolean(devOrigin && (url.origin === devOrigin || url.origin === 'ws://127.0.0.1:5173'));
      callback({ cancel: !allowed });
    } catch {
      callback({ cancel: true });
    }
  });
  service = new AppService(new FileVault(() => mainWindow));
  await mkdir(app.getPath('userData'), { recursive: true });
  monitoring = new MonitoringCollector(
    {
      connected: () => service.connection().connected,
      demo: () => service.connection().demo,
      host: () => service.connection().host,
      read: (topology, resources, radio) => service.readMonitoring(topology, resources, radio),
      diagnostics: (enabled) => service.setResourceDiagnostics(enabled && resourceDiagnosticsAllowed),
      suspendDiagnostics: () => service.suspendResourceDiagnostics(),
    },
    (demo) => new WorkerStore(demo ? ':memory:' : resolve(app.getPath('userData'), 'monitoring.sqlite')),
    new WindowsProbes(),
    (event) => {
      try {
        if (!local?.allowed()) return;
        const title = 'Tenda WiFi — Monitoramento',
          content = 'Há um novo alerta de rede. Abra o painel para ver os detalhes.';
        if (process.platform === 'win32' && tray && !tray.isDestroyed())
          tray.displayBalloon({
            title,
            content,
            iconType: event.severity === 'critical' ? 'error' : 'warning',
            respectQuietTime: true,
          });
        else if (Notification.isSupported()) new Notification({ title, body: content }).show();
      } catch {
        /* OS notifications may be disabled. */
      }
    },
    () => Date.now(),
    new ExtraQuality(),
  );
  local = new LocalData(app.getPath('userData'), monitoring);
  local.notify = () => {
    if (Notification.isSupported())
      new Notification({ title: 'Tenda WiFi', body: 'Confira os alertas de consumo.' }).show();
  };
  monitoring.onUpdate((state) => {
    local.record(state);
    if (!locked && mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
      const url = mainWindow.webContents.getURL();
      if (url.startsWith(allowedOrigin + '/')) mainWindow.webContents.send('tenda:monitoring-update', state);
    }
    updateTray();
  });
  createTray();
  powerMonitor.on('lock-screen', lockScreen);
  setInterval(() => {
    if (guard.minutes && Date.now() - lastInteraction >= guard.minutes * 60000) lockScreen();
  }, 5000).unref();
  powerMonitor.on('suspend', () => {
    local.cancel();
    monitoring.suspend();
  });
  powerMonitor.on('resume', () => monitoring.resume());
  const portable = process.env.PORTABLE_EXECUTABLE_DIR;
  const configDirectory = app.isPackaged
    ? portable && isAbsolute(portable)
      ? portable
      : dirname(process.execPath)
    : resolve(__dirname, '..');
  startupLogin = (async () => {
    if (autoLoginEnvironment.TENDA_AUTO_LOGIN === 'false') return null;
    const stored = await guard.load();
    const config =
      stored === undefined ? await loadAutoLoginConfig(configDirectory, autoLoginEnvironment) : stored;
    legacy = !!config && stored === undefined;
    if (config) {
      try {
        await connectionAction(() => signIn(config));
      } finally {
        config.password = '';
      }
    }
    return null;
  })()
    .catch((error) =>
      error instanceof Error
        ? error
        : new AppError('INTERNAL', 'Não foi possível concluir o login automático.'),
    )
    .finally(() => {
      delete autoLoginEnvironment.TENDA_ROUTER_PASSWORD;
    });
  registerIPC();
  await createWindow();
}
function showWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
}
let traySignature = '';
function updateTray() {
  if (!tray || !monitoring) return;
  if (locked || kiosk) {
    traySignature = '';
    tray.setToolTip('Tenda WiFi · Bloqueado');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Abrir painel', click: showWindow },
        { label: 'Sair', click: () => app.quit() },
      ]),
    );
    return;
  }
  const state = monitoring.snapshot(),
    connected = service.connection().connected;
  const rates =
    state.status === 'collecting' && state.overview
      ? '↓ ' +
        (state.overview.download * 8e-6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) +
        ' Mbps   ↑ ' +
        (state.overview.upload * 8e-6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) +
        ' Mbps   · ' +
        (state.quality.find((q) => q.target === '1.1.1.1')?.lastLatency ?? '—') +
        ' ms'
      : '';
  tray.setToolTip(
    'Tenda WiFi · ' +
      (rates ||
        (connected ? 'Coleta ' + (state.status === 'paused' ? 'pausada' : 'indisponível') : 'Desconectado')),
  );
  const signature = `${connected}:${state.status}:${state.settings.muted}`;
  if (signature === traySignature) return;
  traySignature = signature;

  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Abrir painel', click: showWindow },
      {
        label: state.status === 'paused' ? 'Retomar coleta' : 'Pausar coleta',
        enabled: connected,
        click: () => {
          void monitoring.pause(state.status !== 'paused').catch(() => undefined);
        },
      },
      {
        label: 'Silenciar alertas',
        type: 'checkbox',
        checked: state.settings.muted,
        enabled: connected,
        click: () => {
          void monitoring
            .saveSettings({ ...monitoring.snapshot().settings, muted: !monitoring.snapshot().settings.muted })
            .catch(() => undefined);
        },
      },
      { type: 'separator' },
      {
        label: 'Sair',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
}
function createTray() {
  const icon = nativeImage.createFromPath(resolve(__dirname, '../resources/tray.png'));
  if (icon.isEmpty()) throw new Error('Ícone da aplicação indisponível.');
  tray = new Tray(icon);
  tray.on('double-click', showWindow);
  tray.on('balloon-click', showWindow);
  updateTray();
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', showWindow);
  app
    .whenReady()
    .then(bootstrap)
    .catch(() => app.quit());
  app.on('before-quit', (event) => {
    if (shutdownComplete) return;
    event.preventDefault();
    if (shutdownStarted) return;
    shutdownStarted = true;
    quitting = true;
    void (async () => {
      local?.cancel();
      await monitoring?.stop();
      await service?.shutdown();
      tray?.destroy();
      shutdownComplete = true;
      app.quit();
    })().catch(() => {
      shutdownComplete = true;
      app.quit();
    });
  });
}
