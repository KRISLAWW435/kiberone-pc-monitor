import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_LAUNCHER_THEME,
  DEFAULT_MANUAL_CHECK,
  type ActivityLogRecord,
  type AgentCommandRecord,
  type ChassisType,
  type CommandType,
  type DiagnosticSnapshot,
  type HealthStatus,
  type LaptopRecord,
  type LauncherConfig,
  type LauncherTheme,
  type LocationKey,
  type PowerTier,
  type ProgramFit,
  type SchoolLocation,
  type SchoolSettings,
  type SoftwareCategory,
  type SoftwareProfile,
  type CpuTierNeeded,
  type UsageStatus,
} from '../types';
import type { PersistedState } from './storage';
import { ADMIN_EMAIL, OperationType, auth, db, handleFirestoreError } from './firebase';

const VALID_ID_RE = /^[a-zA-Z0-9_\-]+$/;
const VALID_CODE_RE = /^[A-Za-z0-9_\-]+$/;
const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const VALID_COMMAND_TYPES = new Set<CommandType>([
  'clean_temp',
  'reset_network',
  'defender_quick_scan',
  'check_system_files',
  'trim_startup',
  'identify_screen',
  'reboot_graceful',
  'collect_report_now',
  'unlock_browsers',
]);

const VALID_CHASSIS = new Set<ChassisType>([
  'dark_office',
  'silver_ultrabook',
  'black_gaming',
  'light_compact',
]);

const VALID_POWER = new Set<PowerTier>(['strong', 'medium', 'weak']);
const VALID_HEALTH = new Set<HealthStatus>(['green', 'yellow', 'red']);
const VALID_USAGE = new Set<UsageStatus>(['active', 'reserve', 'repair']);
const VALID_CATEGORY = new Set<ActivityLogRecord['category']>(['study', 'browser', 'game', 'system']);

export function isAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.toLowerCase() === ADMIN_EMAIL.toLowerCase());
}

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'doc'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  if (cleaned && VALID_ID_RE.test(cleaned)) return cleaned;
  return `${fallbackPrefix}_${Date.now().toString(36)}`;
}

function clampNum(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clampInt(val: unknown, min: number, max: number, fallback = 0): number {
  return Math.round(clampNum(val, min, max, fallback));
}

function truncStr(val: unknown, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function sanitizeStringList(arr: unknown, maxLen: number): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .slice(0, maxLen)
    .map((item) => String(item ?? '').slice(0, 200));
}

function sanitizeCompatibility(val: unknown): Record<string, ProgramFit> {
  const out: Record<string, ProgramFit> = {};
  if (!val || typeof val !== 'object') return out;
  for (const [k, v] of Object.entries(val as Record<string, unknown>).slice(0, 15)) {
    const key = String(k).slice(0, 40);
    if (v === 'great' || v === 'ok' || v === 'slow') {
      out[key] = v;
    }
  }
  return out;
}

function sanitizeManualCheck(val: unknown): LaptopRecord['manualCheck'] {
  const src = (val && typeof val === 'object' ? val : {}) as Partial<LaptopRecord['manualCheck']>;
  return {
    usbOk: typeof src.usbOk === 'boolean' ? src.usbOk : DEFAULT_MANUAL_CHECK.usbOk,
    portsOk: typeof src.portsOk === 'boolean' ? src.portsOk : DEFAULT_MANUAL_CHECK.portsOk,
    keyboardOk: typeof src.keyboardOk === 'boolean' ? src.keyboardOk : DEFAULT_MANUAL_CHECK.keyboardOk,
    mouseOk: typeof src.mouseOk === 'boolean' ? src.mouseOk : DEFAULT_MANUAL_CHECK.mouseOk,
    chargerOk: typeof src.chargerOk === 'boolean' ? src.chargerOk : DEFAULT_MANUAL_CHECK.chargerOk,
    screenOk: typeof src.screenOk === 'boolean' ? src.screenOk : DEFAULT_MANUAL_CHECK.screenOk,
    soundOk: typeof src.soundOk === 'boolean' ? src.soundOk : DEFAULT_MANUAL_CHECK.soundOk,
    notes: truncStr(src.notes ?? '', 500),
  };
}

function sanitizeLaptopCode(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_\-]/g, '-')
    .slice(0, 24);
  if (cleaned && VALID_CODE_RE.test(cleaned)) return cleaned;
  return 'NB-00';
}

function buildLocationPayload(loc: SchoolLocation, ownerId: string) {
  const locationKey: LocationKey = loc.locationKey === 'mongora' ? 'mongora' : 'pobeda';
  const name = truncStr(loc.name, 64).trim() || (locationKey === 'mongora' ? 'Монгора' : 'Победа');
  return {
    ownerId: sanitizeFirestoreId(ownerId, 'usr'),
    locationKey,
    name,
    address: truncStr(loc.address, 200),
    description: truncStr(loc.description, 400),
    sortOrder: clampInt(loc.sortOrder, 0, 100, locationKey === 'mongora' ? 2 : 1),
  };
}

function buildLaptopPayload(lap: LaptopRecord, ownerId: string) {
  const locationKey: LocationKey = lap.locationKey === 'mongora' ? 'mongora' : 'pobeda';
  const usageStatus: UsageStatus = VALID_USAGE.has(lap.usageStatus) ? lap.usageStatus : 'active';
  const chassisType: ChassisType = VALID_CHASSIS.has(lap.chassisType) ? lap.chassisType : 'dark_office';
  const powerTier: PowerTier = VALID_POWER.has(lap.powerTier) ? lap.powerTier : 'medium';
  const healthStatus: HealthStatus = VALID_HEALTH.has(lap.healthStatus) ? lap.healthStatus : 'green';
  const autoHealthStatus: HealthStatus = VALID_HEALTH.has(lap.autoHealthStatus)
    ? lap.autoHealthStatus
    : healthStatus;

  const payload: Record<string, unknown> = {
    ownerId: sanitizeFirestoreId(ownerId, 'usr'),
    code: sanitizeLaptopCode(lap.code),
    locationKey,
    usageStatus,
    hostname: truncStr(lap.hostname, 80),
    chassisType,
    identifyingMarks: truncStr(lap.identifyingMarks, 300),
    model: truncStr(lap.model, 160),
    os: truncStr(lap.os, 160),
    cpu: truncStr(lap.cpu, 160),
    gpu: truncStr(lap.gpu, 200),
    ramGb: clampNum(lap.ramGb, 0, 512, 0),
    diskTotalGb: clampNum(lap.diskTotalGb, 0, 16000, 0),
    ssdFreeGb: clampNum(lap.ssdFreeGb, 0, 16000, 0),
    batteryWearPct: clampNum(lap.batteryWearPct, 0, 100, 0),
    batteryCycles: clampInt(lap.batteryCycles, 0, 20000, 0),
    powerOnline: Boolean(lap.powerOnline),
    powerTier,
    healthStatus,
    autoHealthStatus,
    manualOverrideReason: truncStr(lap.manualOverrideReason, 300),
    summaryShort: truncStr(lap.summaryShort, 600),
    summaryMaster: truncStr(lap.summaryMaster, 2000),
    upgradeAdvice: truncStr(lap.upgradeAdvice, 800),
    defenderStatus: truncStr(lap.defenderStatus, 120),
    unsecuredAccount: Boolean(lap.unsecuredAccount),
    smartWarning: Boolean(lap.smartWarning),
    criticalErrorsCount: clampInt(lap.criticalErrorsCount, 0, 10000, 0),
    flags: sanitizeStringList(lap.flags, 20),
    actionsForCoord: sanitizeStringList(lap.actionsForCoord, 15),
    actionsForMaster: sanitizeStringList(lap.actionsForMaster, 15),
    installedGames: sanitizeStringList(lap.installedGames, 30),
    startupItems: sanitizeStringList(lap.startupItems, 40),
    compatibility: sanitizeCompatibility(lap.compatibility),
    manualCheck: sanitizeManualCheck(lap.manualCheck),
    rawReportSnippet: truncStr(lap.rawReportSnippet, 12000),
    agentConnected: Boolean(lap.agentConnected),
    lastSeenAtIso: truncStr(lap.lastSeenAtIso, 40),
    lastReportAtIso: truncStr(lap.lastReportAtIso, 40),
  };

  if (lap.rustdeskId) payload.rustdeskId = truncStr(lap.rustdeskId, 40);
  if (lap.googleRemoteUrl && /^https?:\/\//i.test(lap.googleRemoteUrl)) {
    payload.googleRemoteUrl = truncStr(lap.googleRemoteUrl, 400);
  }
  if (typeof lap.batteryChargePct === 'number' && Number.isFinite(lap.batteryChargePct)) {
    payload.batteryChargePct = clampNum(lap.batteryChargePct, 0, 100, 0);
  }
  if (typeof lap.batteryRuntimeMin === 'number' && Number.isFinite(lap.batteryRuntimeMin)) {
    payload.batteryRuntimeMin = clampNum(lap.batteryRuntimeMin, 0, 2000, 0);
  }
  if (typeof lap.batteryDead === 'boolean') {
    payload.batteryDead = lap.batteryDead;
  }
  if (lap.activeApp) {
    payload.activeApp = truncStr(lap.activeApp, 80);
  }
  if (lap.activeWindowTitle) {
    payload.activeWindowTitle = truncStr(lap.activeWindowTitle, 160);
  }
  if (lap.deletedAtIso) {
    payload.deletedAtIso = truncStr(lap.deletedAtIso, 40);
  }

  return payload;
}

function buildReportPayload(snapshot: DiagnosticSnapshot, ownerId: string) {
  const source =
    snapshot.source === 'upload' ||
    snapshot.source === 'agent' ||
    snapshot.source === 'demo' ||
    snapshot.source === 'manual'
      ? snapshot.source
      : 'upload';
  const healthStatus: HealthStatus = VALID_HEALTH.has(snapshot.healthStatus)
    ? snapshot.healthStatus
    : 'green';
  return {
    ownerId: sanitizeFirestoreId(ownerId, 'usr'),
    source,
    capturedAtIso: truncStr(snapshot.capturedAtIso || new Date().toISOString(), 40),
    ssdFreeGb: clampNum(snapshot.ssdFreeGb, 0, 16000, 0),
    batteryWearPct: clampNum(snapshot.batteryWearPct, 0, 100, 0),
    ramGb: clampNum(snapshot.ramGb, 0, 512, 0),
    healthStatus,
    summaryShort: truncStr(snapshot.summaryShort, 600),
  };
}

function buildCommandPayload(cmd: AgentCommandRecord, ownerId: string, forceQueued = false) {
  const commandType: CommandType = VALID_COMMAND_TYPES.has(cmd.commandType)
    ? cmd.commandType
    : 'collect_report_now';
  const status = forceQueued
    ? 'queued'
    : cmd.status === 'queued' || cmd.status === 'sent' || cmd.status === 'done' || cmd.status === 'error'
      ? cmd.status
      : 'queued';
  return {
    ownerId: sanitizeFirestoreId(ownerId, 'usr'),
    laptopId: sanitizeFirestoreId(cmd.laptopId, 'lap'),
    laptopCode: truncStr(cmd.laptopCode, 24),
    hostname: truncStr(cmd.hostname || 'UNKNOWN', 80),
    commandType,
    status,
    initiatedBy: cmd.initiatedBy === 'auto_rule' ? 'auto_rule' : 'coordinator',
    resultMessage: truncStr(cmd.resultMessage, 1000),
  };
}

function buildActivityPayload(log: ActivityLogRecord, ownerId: string) {
  const locationKey: LocationKey = log.locationKey === 'mongora' ? 'mongora' : 'pobeda';
  const rawDate = String(log.date || '').slice(0, 10);
  const date = VALID_DATE_RE.test(rawDate) ? rawDate : new Date().toISOString().slice(0, 10);
  const category = VALID_CATEGORY.has(log.category) ? log.category : 'system';
  const appName = truncStr(log.appName, 100).trim() || 'App';
  const payload: Record<string, unknown> = {
    ownerId: sanitizeFirestoreId(ownerId, 'usr'),
    laptopId: sanitizeFirestoreId(log.laptopId, 'lap'),
    laptopCode: truncStr(log.laptopCode, 24),
    locationKey,
    date,
    appName,
    category,
    minutes: clampInt(log.minutes, 0, 1440, 1),
  };
  if (log.hostname) payload.hostname = truncStr(log.hostname, 80);
  if (log.windowTitle) payload.windowTitle = truncStr(log.windowTitle, 160);
  if (log.startedAtIso) payload.startedAtIso = truncStr(log.startedAtIso, 40);
  if (log.lastSeenAtIso) payload.lastSeenAtIso = truncStr(log.lastSeenAtIso, 40);
  return payload;
}

const VALID_WALLPAPERS = new Set<LauncherTheme['wallpaper']>([
  'light', 'aurora', 'sunset', 'forest', 'space', 'cyber',
]);
const VALID_ACCENTS = new Set<LauncherTheme['accent']>([
  'blue', 'violet', 'emerald', 'amber', 'rose', 'cyan',
]);
const VALID_BTN_STYLES = new Set<LauncherTheme['buttonStyle']>(['rounded', 'pill', 'sharp', 'glass']);
const VALID_ICON_STYLES = new Set<LauncherTheme['iconStyle']>(['soft', 'solid', 'outline', 'minimal']);
const VALID_CURSOR_STYLES = new Set<LauncherTheme['cursorStyle']>([
  'default', 'roblox', 'minecraft_sword', 'minecraft_pick', 'creeper', 'kitty',
  'bear', 'wand', 'rocket', 'pixel', 'pointer', 'cross',
]);
const VALID_AMBIENT = new Set<LauncherTheme['ambientEffect']>([
  'none', 'bubbles', 'snow', 'fireflies', 'pixels', 'sakura',
]);
const VALID_WIN_STYLES = new Set<LauncherTheme['windowStyle']>(['glass', 'classic', 'neon']);
const VALID_LAYOUTS = new Set<LauncherTheme['cardLayout']>(['cards', 'tiles']);
const VALID_AVATARS = new Set<LauncherTheme['avatar']>([
  'rocket', 'cat', 'robot', 'bolt', 'gamepad', 'star',
]);

function sanitizeLauncherConfig(val: unknown): LauncherConfig | undefined {
  if (!val || typeof val !== 'object') return undefined;
  const src = val as Partial<LauncherConfig>;
  const rawTheme = (src.theme && typeof src.theme === 'object' ? src.theme : {}) as Partial<LauncherTheme>;
  const theme: LauncherTheme = {
    wallpaper: VALID_WALLPAPERS.has(rawTheme.wallpaper as LauncherTheme['wallpaper'])
      ? (rawTheme.wallpaper as LauncherTheme['wallpaper'])
      : DEFAULT_LAUNCHER_THEME.wallpaper,
    accent: VALID_ACCENTS.has(rawTheme.accent as LauncherTheme['accent'])
      ? (rawTheme.accent as LauncherTheme['accent'])
      : DEFAULT_LAUNCHER_THEME.accent,
    buttonStyle: VALID_BTN_STYLES.has(rawTheme.buttonStyle as LauncherTheme['buttonStyle'])
      ? (rawTheme.buttonStyle as LauncherTheme['buttonStyle'])
      : DEFAULT_LAUNCHER_THEME.buttonStyle,
    iconStyle: VALID_ICON_STYLES.has(rawTheme.iconStyle as LauncherTheme['iconStyle'])
      ? (rawTheme.iconStyle as LauncherTheme['iconStyle'])
      : DEFAULT_LAUNCHER_THEME.iconStyle,
    cursorStyle: VALID_CURSOR_STYLES.has(rawTheme.cursorStyle as LauncherTheme['cursorStyle'])
      ? (rawTheme.cursorStyle as LauncherTheme['cursorStyle'])
      : DEFAULT_LAUNCHER_THEME.cursorStyle,
    cardLayout: VALID_LAYOUTS.has(rawTheme.cardLayout as LauncherTheme['cardLayout'])
      ? (rawTheme.cardLayout as LauncherTheme['cardLayout'])
      : DEFAULT_LAUNCHER_THEME.cardLayout,
    avatar: VALID_AVATARS.has(rawTheme.avatar as LauncherTheme['avatar'])
      ? (rawTheme.avatar as LauncherTheme['avatar'])
      : DEFAULT_LAUNCHER_THEME.avatar,
    showGreeting: typeof rawTheme.showGreeting === 'boolean' ? rawTheme.showGreeting : DEFAULT_LAUNCHER_THEME.showGreeting,
    showEffects: typeof rawTheme.showEffects === 'boolean' ? rawTheme.showEffects : DEFAULT_LAUNCHER_THEME.showEffects,
    soundFx: typeof rawTheme.soundFx === 'boolean' ? rawTheme.soundFx : DEFAULT_LAUNCHER_THEME.soundFx,
    ambientEffect: VALID_AMBIENT.has(rawTheme.ambientEffect as LauncherTheme['ambientEffect'])
      ? (rawTheme.ambientEffect as LauncherTheme['ambientEffect'])
      : DEFAULT_LAUNCHER_THEME.ambientEffect,
    windowStyle: VALID_WIN_STYLES.has(rawTheme.windowStyle as LauncherTheme['windowStyle'])
      ? (rawTheme.windowStyle as LauncherTheme['windowStyle'])
      : DEFAULT_LAUNCHER_THEME.windowStyle,
    playfulDesktop: typeof rawTheme.playfulDesktop === 'boolean' ? rawTheme.playfulDesktop : DEFAULT_LAUNCHER_THEME.playfulDesktop,
    easterEggs: typeof rawTheme.easterEggs === 'boolean' ? rawTheme.easterEggs : DEFAULT_LAUNCHER_THEME.easterEggs,
  };

  const apps = Array.isArray(src.apps)
    ? src.apps.slice(0, 50).map((item, idx) => ({
        id: truncStr(item?.id || `app_${idx}`, 60),
        name: truncStr(item?.name || 'App', 80),
        target: truncStr(item?.target || '', 160),
        allowed: Boolean(item?.allowed),
      }))
    : [];

  const folders = Array.isArray(src.folders)
    ? src.folders.slice(0, 30).map((item, idx) => ({
        id: truncStr(item?.id || `fld_${idx}`, 60),
        name: truncStr(item?.name || 'Folder', 80),
        path: truncStr(item?.path || '', 260),
        allowed: Boolean(item?.allowed),
      }))
    : [];

  const sites = Array.isArray(src.sites)
    ? src.sites.slice(0, 50).map((item, idx) => ({
        id: truncStr(item?.id || `site_${idx}`, 60),
        name: truncStr(item?.name || 'Site', 80),
        url: truncStr(item?.url || '', 300),
        domain: truncStr(item?.domain || '', 120),
        allowed: Boolean(item?.allowed),
      }))
    : [];

  return {
    lessonTitle: truncStr(src.lessonTitle || 'Урок KIBERone', 120),
    displayMode: src.displayMode === 'clean' ? 'clean' : 'lock',
    browserMode: src.browserMode === 'none' ? 'none' : 'whitelist',
    mentorPin: truncStr(src.mentorPin || '1234', 20),
    restartBrowsersOnApply: Boolean(src.restartBrowsersOnApply ?? true),
    allowStudentCustomization: typeof src.allowStudentCustomization === 'boolean' ? src.allowStudentCustomization : true,
    syncRealDesktop: typeof src.syncRealDesktop === 'boolean' ? src.syncRealDesktop : true,
    theme,
    apps,
    folders,
    sites,
  };
}

function buildSettingsPayload(settings: SchoolSettings, ownerId: string) {
  const rawToken = String(settings.agentToken || '').trim();
  const agentToken =
    rawToken.length >= 8 ? rawToken.slice(0, 128) : `${rawToken || 'kiber'}_${Date.now().toString(36)}`.slice(0, 128);
  const launcher = sanitizeLauncherConfig(settings.launcher);
  return {
    ownerId: sanitizeFirestoreId(ownerId, 'usr'),
    agentToken,
    autoCleanTemp: Boolean(settings.autoCleanTemp),
    autoDefenderScan: Boolean(settings.autoDefenderScan),
    autoRefreshOnConnect: Boolean(settings.autoRefreshOnConnect),
    batteryWarnPct: clampInt(settings.batteryWarnPct, 5, 80, 25),
    diskWarnGb: clampInt(settings.diskWarnGb, 5, 200, 25),
    whitelistApps: sanitizeStringList(settings.whitelistApps, 20),
    ...(launcher ? { launcher } : {}),
  };
}

function scopedQuery(colName: string, uid: string, maxDocs: number, admin: boolean) {
  const colRef = collection(db, colName);
  return admin
    ? query(colRef, limit(maxDocs))
    : query(colRef, where('ownerId', '==', uid), limit(maxDocs));
}

function docToIso(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return '';
    }
  }
  return '';
}

export interface CloudSnapshotCallbacks {
  onLocations: (locations: SchoolLocation[]) => void;
  onLaptops: (laptops: LaptopRecord[]) => void;
  onCommands: (commands: AgentCommandRecord[]) => void;
  onActivityLogs: (logs: ActivityLogRecord[]) => void;
  onSettings: (settings: SchoolSettings | null) => void;
  onSoftwareProfiles?: (profiles: SoftwareProfile[]) => void;
  onError: (err: Error) => void;
}

export function subscribeToSchoolCollections(
  uid: string,
  email: string | null | undefined,
  callbacks: CloudSnapshotCallbacks,
): () => void {
  const admin = isAdminEmail(email);
  const unsubs: Unsubscribe[] = [];

  const handleErr = (path: string) => (error: unknown) => {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch (wrapped) {
      callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  unsubs.push(
    onSnapshot(
      scopedQuery('locations', uid, 10, admin),
      (snap) => {
        const list: SchoolLocation[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            locationKey: data.locationKey === 'mongora' ? 'mongora' : 'pobeda',
            name: String(data.name || ''),
            address: String(data.address || ''),
            description: String(data.description || ''),
            sortOrder: Number(data.sortOrder) || 0,
          };
        });
        list.sort((a, b) => a.sortOrder - b.sortOrder);
        callbacks.onLocations(list);
      },
      handleErr('locations'),
    ),
  );

  unsubs.push(
    onSnapshot(
      scopedQuery('laptops', uid, 200, admin),
      (snap) => {
        const list: LaptopRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            code: String(data.code || 'NB-00'),
            locationKey: data.locationKey === 'mongora' ? 'mongora' : 'pobeda',
            usageStatus: (VALID_USAGE.has(data.usageStatus) ? data.usageStatus : 'active') as UsageStatus,
            hostname: String(data.hostname || ''),
            rustdeskId: data.rustdeskId ? String(data.rustdeskId) : undefined,
            googleRemoteUrl: data.googleRemoteUrl ? String(data.googleRemoteUrl) : undefined,
            chassisType: (VALID_CHASSIS.has(data.chassisType) ? data.chassisType : 'dark_office') as ChassisType,
            identifyingMarks: String(data.identifyingMarks || ''),
            model: String(data.model || ''),
            os: String(data.os || ''),
            cpu: String(data.cpu || ''),
            gpu: String(data.gpu || ''),
            ramGb: Number(data.ramGb) || 0,
            diskTotalGb: Number(data.diskTotalGb) || 0,
            ssdFreeGb: Number(data.ssdFreeGb) || 0,
            batteryWearPct: Number(data.batteryWearPct) || 0,
            batteryCycles: Number(data.batteryCycles) || 0,
            batteryChargePct: typeof data.batteryChargePct === 'number' ? data.batteryChargePct : undefined,
            batteryRuntimeMin: typeof data.batteryRuntimeMin === 'number' ? data.batteryRuntimeMin : undefined,
            batteryDead: typeof data.batteryDead === 'boolean' ? data.batteryDead : undefined,
            powerOnline: Boolean(data.powerOnline),
            powerTier: (VALID_POWER.has(data.powerTier) ? data.powerTier : 'medium') as PowerTier,
            healthStatus: (VALID_HEALTH.has(data.healthStatus) ? data.healthStatus : 'green') as HealthStatus,
            autoHealthStatus: (VALID_HEALTH.has(data.autoHealthStatus)
              ? data.autoHealthStatus
              : 'green') as HealthStatus,
            manualOverrideReason: String(data.manualOverrideReason || ''),
            summaryShort: String(data.summaryShort || ''),
            summaryMaster: String(data.summaryMaster || ''),
            upgradeAdvice: String(data.upgradeAdvice || ''),
            defenderStatus: String(data.defenderStatus || 'Не проверено'),
            unsecuredAccount: Boolean(data.unsecuredAccount),
            smartWarning: Boolean(data.smartWarning),
            criticalErrorsCount: Number(data.criticalErrorsCount) || 0,
            flags: Array.isArray(data.flags) ? data.flags.map(String) : [],
            actionsForCoord: Array.isArray(data.actionsForCoord) ? data.actionsForCoord.map(String) : [],
            actionsForMaster: Array.isArray(data.actionsForMaster) ? data.actionsForMaster.map(String) : [],
            installedGames: Array.isArray(data.installedGames) ? data.installedGames.map(String) : [],
            startupItems: Array.isArray(data.startupItems) ? data.startupItems.map(String) : [],
            compatibility: sanitizeCompatibility(data.compatibility),
            manualCheck: sanitizeManualCheck(data.manualCheck),
            rawReportSnippet: String(data.rawReportSnippet || ''),
            agentConnected: Boolean(data.agentConnected),
            activeApp: data.activeApp ? String(data.activeApp) : undefined,
            activeWindowTitle: data.activeWindowTitle ? String(data.activeWindowTitle) : undefined,
            lastSeenAtIso: String(data.lastSeenAtIso || ''),
            lastReportAtIso: String(data.lastReportAtIso || ''),
            deletedAtIso: data.deletedAtIso ? String(data.deletedAtIso) : undefined,
          };
        });
        list.sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true }));
        callbacks.onLaptops(list);
      },
      handleErr('laptops'),
    ),
  );

  unsubs.push(
    onSnapshot(
      scopedQuery('agent_commands', uid, 80, admin),
      (snap) => {
        const list: AgentCommandRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            laptopId: String(data.laptopId || ''),
            laptopCode: String(data.laptopCode || ''),
            hostname: String(data.hostname || ''),
            commandType: (VALID_COMMAND_TYPES.has(data.commandType)
              ? data.commandType
              : 'collect_report_now') as CommandType,
            status:
              data.status === 'queued' || data.status === 'sent' || data.status === 'done' || data.status === 'error'
                ? data.status
                : 'queued',
            initiatedBy: data.initiatedBy === 'auto_rule' ? 'auto_rule' : 'coordinator',
            resultMessage: String(data.resultMessage || ''),
            createdAtIso: docToIso(data.createdAt),
          };
        });
        list.sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
        callbacks.onCommands(list);
      },
      handleErr('agent_commands'),
    ),
  );

  unsubs.push(
    onSnapshot(
      scopedQuery('activity_logs', uid, 250, admin),
      (snap) => {
        const list: ActivityLogRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            laptopId: String(data.laptopId || ''),
            laptopCode: String(data.laptopCode || ''),
            locationKey: data.locationKey === 'mongora' ? 'mongora' : 'pobeda',
            hostname: data.hostname ? String(data.hostname) : undefined,
            date: String(data.date || ''),
            appName: String(data.appName || ''),
            windowTitle: data.windowTitle ? String(data.windowTitle) : undefined,
            category: (VALID_CATEGORY.has(data.category) ? data.category : 'system') as ActivityLogRecord['category'],
            minutes: Number(data.minutes) || 0,
            startedAtIso: data.startedAtIso ? String(data.startedAtIso) : undefined,
            lastSeenAtIso: data.lastSeenAtIso ? String(data.lastSeenAtIso) : undefined,
          };
        });
        list.sort((a, b) => {
          const ak = a.startedAtIso || `${a.date}T00:00:00`;
          const bk = b.startedAtIso || `${b.date}T00:00:00`;
          return bk.localeCompare(ak);
        });
        callbacks.onActivityLogs(list);
      },
      handleErr('activity_logs'),
    ),
  );

  unsubs.push(
    onSnapshot(
      scopedQuery('school_settings', uid, 5, admin),
      (snap) => {
        const first = snap.docs.find((d) => d.data().ownerId === uid) || snap.docs[0];
        if (!first) {
          callbacks.onSettings(null);
          return;
        }
        const data = first.data();
        callbacks.onSettings({
          id: first.id,
          ownerId: String(data.ownerId || uid),
          agentToken: String(data.agentToken || ''),
          autoCleanTemp: Boolean(data.autoCleanTemp),
          autoDefenderScan: Boolean(data.autoDefenderScan),
          autoRefreshOnConnect: Boolean(data.autoRefreshOnConnect),
          batteryWarnPct: Number(data.batteryWarnPct) || 25,
          diskWarnGb: Number(data.diskWarnGb) || 25,
          whitelistApps: Array.isArray(data.whitelistApps) ? data.whitelistApps.map(String) : [],
          launcher: data.launcher ? sanitizeLauncherConfig(data.launcher) : undefined,
        });
      },
      handleErr('school_settings'),
    ),
  );

  if (callbacks.onSoftwareProfiles) {
    const onProfiles = callbacks.onSoftwareProfiles;
    unsubs.push(
      onSnapshot(
        scopedQuery('software_profiles', uid, 60, admin),
        (snap) => {
          const list: SoftwareProfile[] = snap.docs.map((d) => {
            const data = d.data();
            const cat =
              data.category === 'website' || data.category === 'game_engine'
                ? data.category
                : 'program';
            const cpuTier =
              data.cpuTierNeeded === 'mid' || data.cpuTierNeeded === 'high'
                ? data.cpuTierNeeded
                : 'basic';
            return {
              id: d.id,
              name: String(data.name || ''),
              category: cat as SoftwareCategory,
              minRamGb: clampInt(data.minRamGb, 1, 128, 4),
              recRamGb: clampInt(data.recRamGb, 1, 256, 8),
              minSsdFreeGb: clampInt(data.minSsdFreeGb, 0, 1000, 5),
              needsDedicatedGpu: Boolean(data.needsDedicatedGpu),
              recommendsDedicatedGpu: Boolean(data.recommendsDedicatedGpu),
              cpuTierNeeded: cpuTier as CpuTierNeeded,
              isBrowserBased: Boolean(data.isBrowserBased),
              summary: String(data.summary || ''),
              cpuRequirementText: data.cpuRequirementText ? String(data.cpuRequirementText) : undefined,
              gpuRequirementText: data.gpuRequirementText ? String(data.gpuRequirementText) : undefined,
              isCustom: true,
            };
          });
          list.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
          onProfiles(list);
        },
        (error) => {
          // Graceful no-op if security rules for software_profiles aren't deployed yet
          console.warn('software_profiles listener unavailable:', error instanceof Error ? error.message : String(error));
        },
      ),
    );
  }

  return () => {
    unsubs.forEach((fn) => fn());
  };
}

export async function fetchLaptopReports(
  laptopId: string,
  uid: string,
  email: string | null | undefined,
): Promise<DiagnosticSnapshot[]> {
  const safeLapId = sanitizeFirestoreId(laptopId, 'lap');
  const path = `laptops/${safeLapId}/reports`;
  try {
    const admin = isAdminEmail(email);
    const colRef = collection(db, path);
    const q = admin
      ? query(colRef, limit(20))
      : query(colRef, where('ownerId', '==', uid), limit(20));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          source: (['upload', 'agent', 'demo', 'manual'].includes(data.source)
            ? data.source
            : 'upload') as DiagnosticSnapshot['source'],
          capturedAtIso: String(data.capturedAtIso || ''),
          ssdFreeGb: Number(data.ssdFreeGb) || 0,
          batteryWearPct: Number(data.batteryWearPct) || 0,
          ramGb: Number(data.ramGb) || 0,
          healthStatus: (VALID_HEALTH.has(data.healthStatus) ? data.healthStatus : 'green') as HealthStatus,
          summaryShort: String(data.summaryShort || ''),
        };
      })
      .sort((a, b) => b.capturedAtIso.localeCompare(a.capturedAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertLocationDoc(
  loc: SchoolLocation,
  uid: string,
  knownExists?: boolean,
): Promise<void> {
  const id = sanitizeFirestoreId(loc.id, 'loc');
  const path = `locations/${id}`;
  const ref = doc(db, 'locations', id);
  try {
    const snap = knownExists === undefined ? await getDoc(ref) : null;
    const exists = knownExists !== undefined ? knownExists : Boolean(snap?.exists());
    if (exists) {
      const ownerId =
        knownExists !== undefined ? String(loc.ownerId || uid) : String(snap?.data()?.ownerId || uid);
      const payload = buildLocationPayload(loc, ownerId);
      await updateDoc(ref, {
        name: payload.name,
        address: payload.address,
        description: payload.description,
        sortOrder: payload.sortOrder,
        updatedAt: serverTimestamp(),
      });
    } else {
      const payload = buildLocationPayload(loc, uid);
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertLaptopDoc(
  lap: LaptopRecord,
  uid: string,
  knownExists?: boolean,
): Promise<void> {
  const id = sanitizeFirestoreId(lap.id, 'lap');
  const path = `laptops/${id}`;
  const ref = doc(db, 'laptops', id);
  try {
    const snap = knownExists === undefined ? await getDoc(ref) : null;
    const exists = knownExists !== undefined ? knownExists : Boolean(snap?.exists());
    if (exists) {
      const existingOwner =
        knownExists !== undefined ? String(lap.ownerId || uid) : String(snap?.data()?.ownerId || uid);
      const payload = buildLaptopPayload(lap, existingOwner);
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      const payload = buildLaptopPayload(lap, uid);
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteLaptopDoc(
  laptopId: string,
  uid?: string,
  email?: string | null,
): Promise<void> {
  const id = sanitizeFirestoreId(laptopId, 'lap');
  const path = `laptops/${id}`;
  const admin = isAdminEmail(email);

  // 1. Delete reports subcollection BEFORE deleting the parent laptop doc
  //    because firestore.rules checks get(laptops/{id}).data.ownerId.
  if (uid && auth.currentUser?.uid === uid) {
    try {
      const repCol = collection(db, 'laptops', id, 'reports');
      const repSnap = await getDocs(
        admin ? query(repCol, limit(50)) : query(repCol, where('ownerId', '==', uid), limit(50)),
      );
      for (const r of repSnap.docs) {
        await deleteDoc(doc(db, 'laptops', id, 'reports', r.id));
      }
    } catch {
      // Non-fatal: still proceed to remove the laptop doc
    }

    // 2. Delete linked activity_logs and agent_commands (filter in memory to avoid composite index requirements)
    const cleanupLinked = async (colName: 'activity_logs' | 'agent_commands', cap: number) => {
      try {
        const snap = await getDocs(scopedQuery(colName, uid, cap, admin));
        for (const d of snap.docs) {
          if (d.data().laptopId === id) {
            await deleteDoc(doc(db, colName, d.id));
          }
        }
      } catch {
        // Non-fatal cleanup
      }
    };
    await cleanupLinked('activity_logs', 250);
    await cleanupLinked('agent_commands', 100);
  }

  try {
    await deleteDoc(doc(db, 'laptops', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateLaptopHeartbeatDoc(
  laptopId: string,
  data: { lastSeenAtIso: string; activeApp?: string; activeWindowTitle?: string },
): Promise<void> {
  const id = sanitizeFirestoreId(laptopId, 'lap');
  const path = `laptops/${id}`;
  try {
    await updateDoc(doc(db, 'laptops', id), {
      agentConnected: true,
      lastSeenAtIso: truncStr(data.lastSeenAtIso, 40),
      activeApp: truncStr(data.activeApp || '', 80),
      activeWindowTitle: truncStr(data.activeWindowTitle || '', 160),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createReportDoc(
  laptopId: string,
  snapshot: DiagnosticSnapshot,
  uid: string,
): Promise<void> {
  const safeLapId = sanitizeFirestoreId(laptopId, 'lap');
  const safeRepId = sanitizeFirestoreId(snapshot.id, 'rep');
  const path = `laptops/${safeLapId}/reports/${safeRepId}`;
  try {
    await setDoc(doc(db, 'laptops', safeLapId, 'reports', safeRepId), {
      ...buildReportPayload(snapshot, uid),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createCommandDoc(cmd: AgentCommandRecord, uid: string): Promise<void> {
  const id = sanitizeFirestoreId(cmd.id, 'cmd');
  const path = `agent_commands/${id}`;
  try {
    const ref = doc(db, 'agent_commands', id);
    await setDoc(ref, {
      ...buildCommandPayload(cmd, uid, true),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (cmd.status !== 'queued') {
      await updateDoc(ref, {
        status: cmd.status,
        resultMessage: truncStr(cmd.resultMessage, 1000),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCommandStatusDoc(
  commandId: string,
  status: AgentCommandRecord['status'],
  resultMessage: string,
): Promise<void> {
  const id = sanitizeFirestoreId(commandId, 'cmd');
  const path = `agent_commands/${id}`;
  try {
    await updateDoc(doc(db, 'agent_commands', id), {
      status,
      resultMessage: truncStr(resultMessage, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCommandDoc(commandId: string): Promise<void> {
  const id = sanitizeFirestoreId(commandId, 'cmd');
  const path = `agent_commands/${id}`;
  try {
    await deleteDoc(doc(db, 'agent_commands', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertActivityLogDoc(
  log: ActivityLogRecord,
  uid: string,
  knownExists?: boolean,
): Promise<void> {
  const id = sanitizeFirestoreId(log.id, 'act');
  const path = `activity_logs/${id}`;
  const ref = doc(db, 'activity_logs', id);
  try {
    const snap = knownExists === undefined ? await getDoc(ref) : null;
    const exists = knownExists !== undefined ? knownExists : Boolean(snap?.exists());
    if (exists) {
      const existingOwner =
        knownExists !== undefined ? String(log.ownerId || uid) : String(snap?.data()?.ownerId || uid);
      const payload = buildActivityPayload(log, existingOwner);
      await updateDoc(ref, {
        laptopCode: payload.laptopCode,
        locationKey: payload.locationKey,
        ...(payload.hostname !== undefined ? { hostname: payload.hostname } : {}),
        ...(payload.windowTitle !== undefined ? { windowTitle: payload.windowTitle } : {}),
        category: payload.category,
        minutes: payload.minutes,
        ...(payload.startedAtIso !== undefined ? { startedAtIso: payload.startedAtIso } : {}),
        ...(payload.lastSeenAtIso !== undefined ? { lastSeenAtIso: payload.lastSeenAtIso } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      const payload = buildActivityPayload(log, uid);
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertSettingsDoc(
  settings: SchoolSettings,
  uid: string,
  knownExists?: boolean,
): Promise<void> {
  const id = sanitizeFirestoreId(settings.id || `settings_${uid}`, 'settings');
  const path = `school_settings/${id}`;
  const ref = doc(db, 'school_settings', id);
  try {
    const snap = knownExists === undefined ? await getDoc(ref) : null;
    const exists = knownExists !== undefined ? knownExists : Boolean(snap?.exists());
    if (exists) {
      const existingOwner =
        knownExists !== undefined ? String(settings.ownerId || uid) : String(snap?.data()?.ownerId || uid);
      const payload = buildSettingsPayload(settings, existingOwner);
      await updateDoc(ref, {
        agentToken: payload.agentToken,
        autoCleanTemp: payload.autoCleanTemp,
        autoDefenderScan: payload.autoDefenderScan,
        autoRefreshOnConnect: payload.autoRefreshOnConnect,
        batteryWarnPct: payload.batteryWarnPct,
        diskWarnGb: payload.diskWarnGb,
        whitelistApps: payload.whitelistApps,
        ...(payload.launcher ? { launcher: payload.launcher } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      const payload = buildSettingsPayload(settings, uid);
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface CloudKnownIds {
  hydrated: boolean;
  locations: Set<string>;
  laptops: Set<string>;
  commands: Set<string>;
  activityLogs: Set<string>;
  hasSettings: boolean;
}

export interface LocalDataSummary {
  locations: number;
  laptops: number;
  reports: number;
  commands: number;
  activityLogs: number;
  hasSettings: boolean;
  total: number;
}

function buildLaptopLookup(laptops: LaptopRecord[]) {
  const byId = new Set<string>();
  const byHost = new Map<string, string>();
  const byCode = new Map<string, string>();
  for (const lap of laptops) {
    const id = sanitizeFirestoreId(lap.id, 'lap');
    byId.add(id);
    if (lap.hostname) byHost.set(lap.hostname.trim().toUpperCase(), id);
    if (lap.code) byCode.set(lap.code.trim().toUpperCase(), id);
  }
  return { byId, byHost, byCode };
}

function resolveLinkedLaptopId(
  item: { laptopId: string; hostname?: string; laptopCode?: string },
  knownIds: Set<string>,
  byHost: Map<string, string>,
  byCode: Map<string, string>,
): string | null {
  const rawId = sanitizeFirestoreId(item.laptopId, 'lap');
  if (knownIds.has(rawId)) return rawId;
  const host = (item.hostname || '').trim().toUpperCase();
  if (host && byHost.has(host)) return byHost.get(host) || null;
  const code = (item.laptopCode || '').trim().toUpperCase();
  if (code && byCode.has(code)) return byCode.get(code) || null;
  return null;
}

export function countLocalMigratableData(
  state: PersistedState,
  cloudKnown?: CloudKnownIds,
): LocalDataSummary {
  const lookup = buildLaptopLookup(state.laptops);
  const allLaptopIds = new Set<string>(lookup.byId);
  if (cloudKnown) {
    cloudKnown.laptops.forEach((id) => allLaptopIds.add(id));
  }

  const unmigratedLocations = state.locations.filter(
    (loc) => !cloudKnown?.locations.has(sanitizeFirestoreId(loc.id, 'loc')),
  ).length;
  const unmigratedLaptops = state.laptops.filter(
    (lap) => !cloudKnown?.laptops.has(sanitizeFirestoreId(lap.id, 'lap')),
  ).length;
  const unmigratedCommands = state.commands.filter((cmd) => {
    const id = sanitizeFirestoreId(cmd.id, 'cmd');
    if (cloudKnown?.commands.has(id)) return false;
    return Boolean(resolveLinkedLaptopId(cmd, allLaptopIds, lookup.byHost, lookup.byCode));
  }).length;
  const unmigratedLogs = state.activityLogs.filter((log) => {
    const id = sanitizeFirestoreId(log.id, 'act');
    if (cloudKnown?.activityLogs.has(id)) return false;
    return Boolean(resolveLinkedLaptopId(log, allLaptopIds, lookup.byHost, lookup.byCode));
  }).length;
  // Reports only count if there are unmigrated laptops or cloud isn't hydrated yet
  const reports =
    cloudKnown?.hydrated && unmigratedLaptops === 0
      ? 0
      : Object.entries(state.snapshots || {}).reduce((sum, [lapId, list]) => {
          const safeLapId = sanitizeFirestoreId(lapId, 'lap');
          if (!allLaptopIds.has(safeLapId) || !Array.isArray(list)) return sum;
          return sum + list.length;
        }, 0);
  const hasSettings = Boolean(state.settings?.agentToken) && !cloudKnown?.hasSettings;

  // Hide the migration button once cloud is hydrated and nothing new/linkable remains
  const total = cloudKnown?.hydrated
    ? unmigratedLocations + unmigratedLaptops + unmigratedCommands + unmigratedLogs + (hasSettings ? 1 : 0)
    : unmigratedLaptops + reports + unmigratedCommands + unmigratedLogs;

  return {
    locations: unmigratedLocations,
    laptops: unmigratedLaptops,
    reports,
    commands: unmigratedCommands,
    activityLogs: unmigratedLogs,
    hasSettings,
    total,
  };
}

export interface MigrationResult {
  created: number;
  updated: number;
  skipped: number;
  orphansSkipped: number;
}

export async function migrateLocalStateToFirestore(
  localState: PersistedState,
  uid: string,
  overwriteExisting: boolean,
): Promise<MigrationResult> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error('Для переноса данных необходимо войти в Google-аккаунт.');
  }
  const admin = isAdminEmail(auth.currentUser.email);
  const result: MigrationResult = { created: 0, updated: 0, skipped: 0, orphansSkipped: 0 };

  // Fetch existing IDs once per collection (bounded with limit) to avoid blind overwrites
  const readExistingIds = async (colName: string, maxDocs: number): Promise<Set<string>> => {
    try {
      const snap = await getDocs(scopedQuery(colName, uid, maxDocs, admin));
      return new Set(snap.docs.map((d) => d.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  const existingLocs = await readExistingIds('locations', 10);
  const existingLaptops = await readExistingIds('laptops', 200);
  const existingCmds = await readExistingIds('agent_commands', 80);
  const existingActivity = await readExistingIds('activity_logs', 250);
  const existingSettings = await readExistingIds('school_settings', 5);

  // 1. Locations
  for (const loc of localState.locations.slice(0, 10)) {
    const id = sanitizeFirestoreId(loc.id, 'loc');
    const exists = existingLocs.has(id);
    if (exists && !overwriteExisting) {
      result.skipped++;
      continue;
    }
    await upsertLocationDoc({ ...loc, id }, uid, exists);
    if (exists) result.updated++;
    else result.created++;
  }

  // 2. Settings (use deterministic per-owner id if local id is settings_local)
  if (localState.settings?.agentToken) {
    const targetSettingsId =
      localState.settings.id && localState.settings.id !== 'settings_local'
        ? sanitizeFirestoreId(localState.settings.id, 'settings')
        : sanitizeFirestoreId(`settings_${uid}`, 'settings');
    const exists = existingSettings.has(targetSettingsId);
    if (exists && !overwriteExisting) {
      result.skipped++;
    } else {
      await upsertSettingsDoc({ ...localState.settings, id: targetSettingsId }, uid, exists);
      if (exists) result.updated++;
      else result.created++;
    }
  }

  // 3. Laptops (preserve customPhotos/launcherConfig locally; sync structured fields)
  const lookup = buildLaptopLookup(localState.laptops);
  const knownLaptopIds = new Set<string>(existingLaptops);
  for (const lap of localState.laptops.slice(0, 150)) {
    const id = sanitizeFirestoreId(lap.id, 'lap');
    const exists = existingLaptops.has(id);
    knownLaptopIds.add(id);
    if (exists && !overwriteExisting) {
      result.skipped++;
      continue;
    }
    await upsertLaptopDoc({ ...lap, id }, uid, exists);
    if (exists) result.updated++;
    else result.created++;
  }

  // 4. Diagnostic report snapshots (up to 15 per laptop)
  for (const [lapId, list] of Object.entries(localState.snapshots || {})) {
    const safeLapId = sanitizeFirestoreId(lapId, 'lap');
    if (!knownLaptopIds.has(safeLapId) || !Array.isArray(list) || list.length === 0) continue;
    let existingRepIds = new Set<string>();
    try {
      const repSnap = await getDocs(
        admin
          ? query(collection(db, 'laptops', safeLapId, 'reports'), limit(30))
          : query(
              collection(db, 'laptops', safeLapId, 'reports'),
              where('ownerId', '==', uid),
              limit(30),
            ),
      );
      existingRepIds = new Set(repSnap.docs.map((d) => d.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `laptops/${safeLapId}/reports`);
    }
    for (const snap of list.slice(0, 15)) {
      const safeRepId = sanitizeFirestoreId(snap.id, 'rep');
      if (existingRepIds.has(safeRepId)) {
        result.skipped++;
        continue;
      }
      await createReportDoc(safeLapId, { ...snap, id: safeRepId }, uid);
      result.created++;
    }
  }

  // 5. Agent commands (link by id, hostname, or code; skip orphans)
  for (const cmd of localState.commands.slice(0, 80)) {
    const id = sanitizeFirestoreId(cmd.id, 'cmd');
    const safeLapId = resolveLinkedLaptopId(cmd, knownLaptopIds, lookup.byHost, lookup.byCode);
    if (!safeLapId) {
      result.orphansSkipped++;
      continue;
    }
    if (existingCmds.has(id)) {
      if (!overwriteExisting) {
        result.skipped++;
        continue;
      }
      await updateCommandStatusDoc(id, cmd.status, cmd.resultMessage);
      result.updated++;
      continue;
    }
    await createCommandDoc({ ...cmd, id, laptopId: safeLapId }, uid);
    result.created++;
  }

  // 6. Activity logs (link by id, hostname, or code; skip orphans)
  for (const log of localState.activityLogs.slice(0, 200)) {
    const id = sanitizeFirestoreId(log.id, 'act');
    const safeLapId = resolveLinkedLaptopId(log, knownLaptopIds, lookup.byHost, lookup.byCode);
    if (!safeLapId) {
      result.orphansSkipped++;
      continue;
    }
    const exists = existingActivity.has(id);
    if (exists && !overwriteExisting) {
      result.skipped++;
      continue;
    }
    await upsertActivityLogDoc({ ...log, id, laptopId: safeLapId }, uid, exists);
    if (exists) result.updated++;
    else result.created++;
  }

  return result;
}

export const RETENTION_DAYS = 15;
export const MAX_REPORTS_PER_LAPTOP = 15;

export async function pruneOldCloudRecords(
  uid: string,
  email: string | null | undefined,
  laptopIds: string[],
): Promise<{ deletedActivity: number; deletedReports: number }> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    return { deletedActivity: 0, deletedReports: 0 };
  }
  const admin = isAdminEmail(email);
  const cutoffMs = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const cutoffIso = new Date(cutoffMs).toISOString();
  const cutoffLocal = new Date(cutoffMs);
  const cutoffDate = `${cutoffLocal.getFullYear()}-${String(cutoffLocal.getMonth() + 1).padStart(2, '0')}-${String(cutoffLocal.getDate()).padStart(2, '0')}`;
  let deletedActivity = 0;
  let deletedReports = 0;

  // 1. Prune activity_logs older than RETENTION_DAYS (oldest first, capped per run)
  try {
    const actSnap = await getDocs(scopedQuery('activity_logs', uid, 400, admin));
    const expiredDocs = actSnap.docs
      .map((d) => ({ id: d.id, date: String(d.data().date || '') }))
      .filter((item) => item.date && VALID_DATE_RE.test(item.date) && item.date < cutoffDate)
      .sort((a, b) => a.date.localeCompare(b.date));

    for (const item of expiredDocs) {
      if (deletedActivity >= 50) break;
      await deleteDoc(doc(db, 'activity_logs', item.id));
      deletedActivity += 1;
    }
  } catch {
    // Non-fatal background maintenance
  }

  // 2. Prune old diagnostic reports per laptop (keep newest 3 always, cap at MAX_REPORTS_PER_LAPTOP)
  for (const rawLapId of laptopIds.slice(0, 40)) {
    if (deletedReports >= 40) break;
    const safeLapId = sanitizeFirestoreId(rawLapId, 'lap');
    try {
      const colRef = collection(db, 'laptops', safeLapId, 'reports');
      const repSnap = await getDocs(
        admin ? query(colRef, limit(30)) : query(colRef, where('ownerId', '==', uid), limit(30)),
      );
      const sorted = repSnap.docs
        .map((d) => ({ id: d.id, capturedAtIso: String(d.data().capturedAtIso || '') }))
        .sort((a, b) => b.capturedAtIso.localeCompare(a.capturedAtIso));

      for (let i = 0; i < sorted.length; i++) {
        if (deletedReports >= 40) break;
        if (i < 3) continue; // Always keep the 3 latest snapshots as baseline
        const item = sorted[i];
        const tooMany = i >= MAX_REPORTS_PER_LAPTOP;
        const tooOld = Boolean(item.capturedAtIso && item.capturedAtIso < cutoffIso);
        if (tooMany || tooOld) {
          await deleteDoc(doc(db, 'laptops', safeLapId, 'reports', item.id));
          deletedReports += 1;
        }
      }
    } catch {
      // Non-fatal background maintenance
    }
  }

  return { deletedActivity, deletedReports };
}

function buildSoftwareProfilePayload(profile: SoftwareProfile, ownerId: string) {
  const category: SoftwareCategory =
    profile.category === 'website' || profile.category === 'game_engine'
      ? profile.category
      : 'program';
  const cpuTierNeeded: CpuTierNeeded =
    profile.cpuTierNeeded === 'mid' || profile.cpuTierNeeded === 'high'
      ? profile.cpuTierNeeded
      : 'basic';
  const payload: Record<string, unknown> = {
    ownerId: sanitizeFirestoreId(ownerId, 'usr'),
    name: truncStr(profile.name, 80).trim() || 'Программа',
    category,
    minRamGb: clampInt(profile.minRamGb, 1, 128, 4),
    recRamGb: clampInt(Math.max(profile.minRamGb, profile.recRamGb), 1, 256, 8),
    minSsdFreeGb: clampInt(profile.minSsdFreeGb, 0, 1000, 5),
    needsDedicatedGpu: Boolean(profile.needsDedicatedGpu),
    recommendsDedicatedGpu: Boolean(profile.recommendsDedicatedGpu || profile.needsDedicatedGpu),
    cpuTierNeeded,
    isBrowserBased: Boolean(profile.isBrowserBased),
    summary: truncStr(profile.summary, 400),
  };
  if (profile.cpuRequirementText) {
    payload.cpuRequirementText = truncStr(profile.cpuRequirementText, 160);
  }
  if (profile.gpuRequirementText) {
    payload.gpuRequirementText = truncStr(profile.gpuRequirementText, 160);
  }
  return payload;
}

export async function upsertSoftwareProfileDoc(
  profile: SoftwareProfile,
  uid: string,
): Promise<void> {
  const id = sanitizeFirestoreId(profile.id, 'sw');
  const path = `software_profiles/${id}`;
  const ref = doc(db, 'software_profiles', id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existingOwner = String(snap.data()?.ownerId || uid);
      const payload = buildSoftwareProfilePayload(profile, existingOwner);
      await updateDoc(ref, {
        name: payload.name,
        category: payload.category,
        minRamGb: payload.minRamGb,
        recRamGb: payload.recRamGb,
        minSsdFreeGb: payload.minSsdFreeGb,
        needsDedicatedGpu: payload.needsDedicatedGpu,
        recommendsDedicatedGpu: payload.recommendsDedicatedGpu,
        cpuTierNeeded: payload.cpuTierNeeded,
        isBrowserBased: payload.isBrowserBased,
        summary: payload.summary,
        ...(payload.cpuRequirementText !== undefined ? { cpuRequirementText: payload.cpuRequirementText } : {}),
        ...(payload.gpuRequirementText !== undefined ? { gpuRequirementText: payload.gpuRequirementText } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      const payload = buildSoftwareProfilePayload(profile, uid);
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSoftwareProfileDoc(profileId: string): Promise<void> {
  const id = sanitizeFirestoreId(profileId, 'sw');
  const path = `software_profiles/${id}`;
  try {
    await deleteDoc(doc(db, 'software_profiles', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}


