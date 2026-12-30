/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Laptop,
  LayoutGrid,
  List,
  Lock,
  MapPin,
  Monitor,
  MonitorCheck,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_MANUAL_CHECK,
  HEALTH_LABELS,
  LOCATION_LABELS,
  POWER_TIER_LABELS,
  USAGE_STATUS_LABELS,
  type ActivityLogRecord,
  type AgentCommandRecord,
  type ChassisType,
  type CommandType,
  type DiagnosticSnapshot,
  type HealthStatus,
  type LaptopRecord,
  type LauncherConfig,
  type LiveScreenFrame,
  type LocationKey,
  type PendingAgentReport,
  type PowerTier,
  type SchoolLocation,
  type SchoolSettings,
  type UsageStatus,
} from './types';
import {
  buildLaptopDiagnosticsBreakdown,
  evaluateHealthAndAdvice,
  exportLaptopsCsv,
  getDemoSeedData,
  getNextLaptopCode,
  parseDiagnosticText,
  type ParsedReportResult,
  type SubsystemDiagnostic,
} from './lib/diagnostics';
import {
  clearFolderHandleFromIdb,
  createDefaultLocations,
  ensureFolderPermission,
  loadFolderHandleFromIdb,
  loadLocalState,
  pickSyncFolder,
  readSyncActivity,
  readSyncFolder,
  readSyncScreens,
  saveDbSnapshotToFolder,
  saveLauncherConfigToFolder,
  saveFolderHandleToIdb,
  saveLocalState,
  supportsDirectoryPicker,
  writeCommandToFolder,
  type FolderHandleLike,
  type PersistedState,
  type SyncActivityEntry,
} from './lib/storage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HoverTooltip } from './components/HoverTooltip';
import { LaptopImage } from './components/LaptopImage';
import { LaptopDetailPage } from './components/LaptopDetailPage';
import { LauncherView } from './components/LauncherView';
import { LocationsView } from './components/LocationsView';
import { MonitoringView } from './components/MonitoringView';
import { UploadAgentView } from './components/UploadAgentView';
import { ActivityView } from './components/ActivityView';
import { TrashView } from './components/TrashView';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './lib/firebase';
import {
  RETENTION_DAYS,
  countLocalMigratableData,
  createCommandDoc,
  createReportDoc,
  deleteLaptopDoc,
  fetchLaptopReports,
  migrateLocalStateToFirestore,
  pruneOldCloudRecords,
  subscribeToSchoolCollections,
  updateCommandStatusDoc,
  updateLaptopHeartbeatDoc,
  upsertActivityLogDoc,
  upsertLaptopDoc,
  upsertLocationDoc,
  upsertSettingsDoc,
  type CloudKnownIds,
} from './lib/firestoreSync';
import { AccountHeaderMenu, CloudMigrationModal } from './components/CloudSyncControls';
import { NotificationsBell } from './components/NotificationsBell';
import { AddLaptopModal } from './components/AddLaptopModal';

type NavSection = 'laptops' | 'monitoring' | 'launcher' | 'locations' | 'agent' | 'activity' | 'trash';
type SortOption =
  | 'code_asc'
  | 'power_desc'
  | 'power_asc'
  | 'health_worst'
  | 'health_best'
  | 'ssd_asc'
  | 'battery_desc';

interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

const IGNORED_REPORTS_KEY = 'kiberone_ignored_reports_v1';
const LAST_SYNC_KEY = 'kiberone_last_sync_v1';
const OVERRIDE_MIGRATION_KEY = 'kiberone_override_cleanup_v1';
const LAST_CLEANUP_KEY = 'kiberone_last_cleanup_date_v1';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function loadIgnoredReportIds(): string[] {
  try {
    localStorage.removeItem('kiberone_pending_reports_v1');
    const raw = localStorage.getItem(IGNORED_REPORTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String).slice(-300) : [];
  } catch {
    return [];
  }
}

function saveIgnoredReportIds(ids: string[]): void {
  try {
    localStorage.setItem(IGNORED_REPORTS_KEY, JSON.stringify(ids.slice(-300)));
  } catch {
    // Ignore quota issues
  }
}

function loadLastSyncAt(): string {
  try {
    return localStorage.getItem(LAST_SYNC_KEY) || '';
  } catch {
    return '';
  }
}

function saveLastSyncAt(iso: string): void {
  try {
    if (iso) localStorage.setItem(LAST_SYNC_KEY, iso);
    else localStorage.removeItem(LAST_SYNC_KEY);
  } catch {
    // Ignore
  }
}

function readHashLaptopId(): string | null {
  if (typeof window === 'undefined') return null;
  const match = window.location.hash.match(/^#laptop=([^&]+)$/);
  return match ? decodeURIComponent(match[1]) : null;
}

const POWER_WEIGHT: Record<PowerTier, number> = { strong: 3, medium: 2, weak: 1 };
const HEALTH_WEIGHT: Record<HealthStatus, number> = { red: 3, yellow: 2, green: 1 };

function mergeIncomingActivity(
  prev: ActivityLogRecord[],
  incoming: SyncActivityEntry[],
  laptopsList: LaptopRecord[],
): { next: ActivityLogRecord[]; changed: boolean; touched: ActivityLogRecord[] } {
  if (incoming.length === 0) return { next: prev, changed: false, touched: [] };
  const hostMap = new Map<string, LaptopRecord>();
  for (const lap of laptopsList) {
    if (!lap.deletedAtIso && lap.hostname) {
      hostMap.set(lap.hostname.toUpperCase(), lap);
    }
  }

  const byKey = new Map<string, ActivityLogRecord>();
  const makeKey = (row: {
    laptopId: string;
    hostname?: string;
    startedAtIso?: string;
    date: string;
    appName: string;
    windowTitle?: string;
  }) => {
    const scope = (row.hostname || row.laptopId).toUpperCase();
    const startKey = row.startedAtIso ? row.startedAtIso.slice(0, 19) : row.date;
    return `${scope}|${startKey}|${row.appName.toLowerCase()}|${(row.windowTitle || '').toLowerCase()}`;
  };

  for (const row of prev) {
    byKey.set(makeKey(row), row);
  }

  let changed = false;
  const touched: ActivityLogRecord[] = [];
  for (const item of incoming) {
    const upperHost = item.hostname.toUpperCase();
    const matchedLap = hostMap.get(upperHost);
    const laptopId = matchedLap?.id || `host_${upperHost}`;
    const laptopCode = matchedLap?.code || item.hostname;
    const locationKey: LocationKey = matchedLap?.locationKey || 'pobeda';
    const key = makeKey({
      laptopId,
      hostname: item.hostname,
      startedAtIso: item.startedAtIso,
      date: item.date,
      appName: item.appName,
      windowTitle: item.windowTitle,
    });
    const existing = byKey.get(key);
    if (existing) {
      const needsUpdate =
        item.minutes > existing.minutes ||
        (item.lastSeenAtIso && item.lastSeenAtIso > (existing.lastSeenAtIso || '')) ||
        existing.laptopId !== laptopId ||
        existing.laptopCode !== laptopCode;
      if (needsUpdate) {
        const updatedRow: ActivityLogRecord = {
          ...existing,
          laptopId,
          laptopCode,
          locationKey,
          hostname: item.hostname,
          windowTitle: item.windowTitle || existing.windowTitle,
          minutes: Math.max(existing.minutes, item.minutes),
          lastSeenAtIso:
            item.lastSeenAtIso && item.lastSeenAtIso > (existing.lastSeenAtIso || '')
              ? item.lastSeenAtIso
              : existing.lastSeenAtIso,
        };
        byKey.set(key, updatedRow);
        touched.push(updatedRow);
        changed = true;
      }
    } else {
      const createdRow: ActivityLogRecord = {
        id: makeId('act'),
        ownerId: 'local',
        laptopId,
        laptopCode,
        locationKey,
        hostname: item.hostname,
        date: item.date,
        appName: item.appName,
        windowTitle: item.windowTitle || undefined,
        category: item.category,
        minutes: item.minutes,
        startedAtIso: item.startedAtIso || undefined,
        lastSeenAtIso: item.lastSeenAtIso || item.startedAtIso || undefined,
      };
      byKey.set(key, createdRow);
      touched.push(createdRow);
      changed = true;
    }
  }

  if (!changed) return { next: prev, changed: false, touched: [] };

  const cutoffDate = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const sorted = Array.from(byKey.values())
    .filter((row) => !row.date || row.date >= cutoffDate)
    .sort((a, b) => {
      const aKey = a.startedAtIso || `${a.date}T00:00:00`;
      const bKey = b.startedAtIso || `${b.date}T00:00:00`;
      return bKey.localeCompare(aKey);
    })
    .slice(0, 800);

  return { next: sorted, changed: true, touched };
}

const CARD_NODE_ICONS: Record<'battery' | 'disk' | 'system' | 'security', typeof BatteryCharging> = {
  battery: BatteryCharging,
  disk: HardDrive,
  system: Activity,
  security: ShieldCheck,
};

const CARD_NODE_SHORT_NAMES: Record<'battery' | 'disk' | 'system' | 'security', string> = {
  battery: 'Батарея',
  disk: 'Диск',
  system: 'Система',
  security: 'Защита',
};

function reconcileLaptopDiagnostics(
  lap: LaptopRecord,
  s?: Pick<SchoolSettings, 'batteryWarnPct' | 'diskWarnGb'>,
  clearStaleGenericOverride = false,
): LaptopRecord {
  if (lap.deletedAtIso) return lap;
  if (
    !lap.hostname &&
    !lap.rawReportSnippet &&
    lap.ramGb === 0 &&
    lap.summaryShort.startsWith('Карточка создана вручную')
  ) {
    return lap;
  }
  const evalRes = evaluateHealthAndAdvice(
    {
      ramGb: lap.ramGb,
      ssdFreeGb: lap.ssdFreeGb,
      batteryWearPct: lap.batteryWearPct,
      batteryChargePct: lap.batteryChargePct,
      batteryRuntimeMin: lap.batteryRuntimeMin,
      batteryDead: lap.batteryDead,
      powerOnline: lap.powerOnline,
      smartWarning: lap.smartWarning,
      defenderStatus: lap.defenderStatus,
      unsecuredAccount: lap.unsecuredAccount,
      criticalErrorsCount: lap.criticalErrorsCount,
      installedGames: lap.installedGames || [],
      startupItems: lap.startupItems || [],
      gpu: lap.gpu,
      cpu: lap.cpu,
      manualCheck: lap.manualCheck || DEFAULT_MANUAL_CHECK,
      rawReportSnippet: lap.rawReportSnippet,
    },
    s,
  );
  const shouldClearStale =
    clearStaleGenericOverride &&
    lap.manualOverrideReason === 'Выбрано вручную (Нужен ремонт)' &&
    evalRes.autoHealthStatus !== 'red';
  const nextManualReason = shouldClearStale ? '' : lap.manualOverrideReason;
  return {
    ...lap,
    powerTier: evalRes.powerTier,
    compatibility: evalRes.compatibility,
    autoHealthStatus: evalRes.autoHealthStatus,
    manualOverrideReason: nextManualReason,
    healthStatus: nextManualReason ? lap.healthStatus : evalRes.autoHealthStatus,
    summaryShort: evalRes.summaryShort,
    summaryMaster: evalRes.summaryMaster,
    upgradeAdvice: evalRes.upgradeAdvice,
    actionsForCoord: evalRes.actionsForCoord,
    actionsForMaster: evalRes.actionsForMaster,
  };
}

function DashboardApp() {
  const initialState = useMemo(() => loadLocalState(), []);

  const [section, setSection] = useState<NavSection>('laptops');
  const [locations, setLocations] = useState<SchoolLocation[]>(
    initialState.locations.length === 2 ? initialState.locations : createDefaultLocations(),
  );
  const [laptops, setLaptops] = useState<LaptopRecord[]>(() => {
    let shouldMigrateOverrides = false;
    try {
      shouldMigrateOverrides = localStorage.getItem(OVERRIDE_MIGRATION_KEY) !== '1';
      if (shouldMigrateOverrides) {
        localStorage.setItem(OVERRIDE_MIGRATION_KEY, '1');
      }
    } catch {
      // Ignore storage errors
    }
    return [...initialState.laptops]
      .map((l) => reconcileLaptopDiagnostics(l, initialState.settings, shouldMigrateOverrides))
      .sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true }));
  });
  const [commands, setCommands] = useState<AgentCommandRecord[]>(initialState.commands);
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>(initialState.activityLogs);
  const [snapshots, setSnapshots] = useState<Record<string, DiagnosticSnapshot[]>>(initialState.snapshots);
  const [settings, setSettings] = useState<SchoolSettings>(initialState.settings);
  const [syncFolderPath, setSyncFolderPath] = useState<string>(initialState.syncFolderPath);
  const [updatedAtIso, setUpdatedAtIso] = useState<string>(initialState.updatedAtIso);

  const [selectedLaptopId, setSelectedLaptopId] = useState<string | null>(() => readHashLaptopId());
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [ignoredReportIds, setIgnoredReportIds] = useState<string[]>(() => loadIgnoredReportIds());
  const ignoredReportIdsRef = useRef<string[]>(ignoredReportIds);
  ignoredReportIdsRef.current = ignoredReportIds;
  const [syncingAgent, setSyncingAgent] = useState(false);
  const syncInFlightRef = useRef(false);

  const folderHandleRef = useRef<FolderHandleLike | null>(null);
  const [connectedFolderName, setConnectedFolderName] = useState('');
  const [folderPermissionNeeded, setFolderPermissionNeeded] = useState(false);
  const [lastSyncAtIso, setLastSyncAtIso] = useState(() => loadLastSyncAt());
  const skipNextFolderSaveRef = useRef(false);

  // Live screen monitoring state
  const [liveScreens, setLiveScreens] = useState<Record<string, LiveScreenFrame>>({});
  const liveScreensRef = useRef<Record<string, LiveScreenFrame>>({});
  liveScreensRef.current = liveScreens;
  const [syncingScreens, setSyncingScreens] = useState(false);
  const [autoRefreshScreens, setAutoRefreshScreens] = useState(true);
  const [lastScreenPollAtIso, setLastScreenPollAtIso] = useState('');
  const lastHeartbeatPushRef = useRef<Record<string, { atMs: number; sig: string }>>({});
  const lastActivityPushSigRef = useRef<Record<string, string>>({});
  const cloudActivityIdsRef = useRef<Set<string>>(new Set());
  const cloudLaptopIdsRef = useRef<Set<string>>(new Set());

  // Activity filter & refresh state
  const [activityLaptopFilter, setActivityLaptopFilter] = useState<string>('all');
  const [syncingActivity, setSyncingActivity] = useState(false);

  // Filters & sorting on main view
  const [searchQuery, setSearchQuery] = useState('');
  const [locFilter, setLocFilter] = useState<'all' | LocationKey>('all');
  const [healthFilter, setHealthFilter] = useState<'all' | HealthStatus>('all');
  const [usageFilter, setUsageFilter] = useState<'all' | UsageStatus>('all');
  const [powerFilter, setPowerFilter] = useState<'all' | PowerTier>('all');
  const [sortBy, setSortBy] = useState<SortOption>('code_asc');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const [toast, setToast] = useState<ToastState | null>(null);

  // Firebase Auth & Firestore cloud sync state (localStorage & KIBERone_Sync remain active as fallback/bridge)
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [cloudStatus, setCloudStatus] = useState<'offline' | 'connecting' | 'synced' | 'error'>('offline');
  const [migrateModalOpen, setMigrateModalOpen] = useState(false);
  const [migratingCloud, setMigratingCloud] = useState(false);
  const [cloudKnownIds, setCloudKnownIds] = useState<CloudKnownIds>(() => ({
    hydrated: false,
    locations: new Set(),
    laptops: new Set(),
    commands: new Set(),
    activityLogs: new Set(),
    hasSettings: false,
  }));
  const cloudHydratedRef = useRef({
    locations: false,
    laptops: false,
    commands: false,
    activityLogs: false,
    settings: false,
  });

  const notify = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3800);
  }, []);

  const reportCloudError = useCallback(
    (err: unknown, fallback = 'Не удалось сохранить изменения в аккаунт.') => {
      let msg = fallback;
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message);
          if (parsed?.error) msg = String(parsed.error);
        } catch {
          if (err.message) msg = err.message;
        }
      }
      setCloudStatus('error');
      notify(msg.includes('Missing or insufficient permissions') ? 'Нет прав на сохранение данных.' : fallback, 'error');
    },
    [notify],
  );

  // Track Firebase Auth readiness before any Firestore request
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        setCloudStatus('offline');
        setCloudKnownIds({
          hydrated: false,
          locations: new Set(),
          laptops: new Set(),
          commands: new Set(),
          activityLogs: new Set(),
          hasSettings: false,
        });
        cloudHydratedRef.current = {
          locations: false,
          laptops: false,
          commands: false,
          activityLogs: false,
          settings: false,
        };
      }
    });
    return () => unsub();
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      notify('Вход через Google выполнен', 'success');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
      if (code === 'auth/unauthorized-domain') {
        notify('Этот адрес сайта ещё не разрешён для входа Google.', 'error');
        return;
      }
      if (code === 'auth/popup-blocked') {
        notify('Браузер заблокировал окно входа Google. Разрешите всплывающие окна и повторите.', 'error');
        return;
      }
      if (
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/web-storage-unsupported'
      ) {
        notify('Откройте сайт напрямую в Safari или Chrome (не внутри мессенджера), чтобы войти.', 'error');
        return;
      }
      notify('Не удалось войти через Google. Проверьте всплывающие окна или откройте сайт в Safari/Chrome.', 'error');
    }
  }, [notify]);

  const handleGoogleSignOut = useCallback(async () => {
    try {
      await signOut(auth);
      notify('Вы вышли из Google-аккаунта. Работает локальный режим.', 'info');
    } catch {
      notify('Не удалось выйти из аккаунта.', 'error');
    }
  }, [notify]);

  // Sync browser hash for direct tab / Back button support
  useEffect(() => {
    const onHashChange = () => {
      const idFromHash = readHashLaptopId();
      setSelectedLaptopId(idFromHash);
      if (idFromHash) setSection('laptops');
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const openLaptopPage = useCallback((laptopId: string) => {
    setSelectedLaptopId(laptopId);
    setSection('laptops');
    const targetHash = `#laptop=${encodeURIComponent(laptopId)}`;
    if (window.location.hash !== targetHash) {
      window.history.pushState(null, '', targetHash);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const closeLaptopPage = useCallback(() => {
    setSelectedLaptopId(null);
    if (window.location.hash.startsWith('#laptop=')) {
      window.history.pushState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const currentPersistedState = useMemo<PersistedState>(
    () => ({
      locations,
      laptops,
      commands,
      activityLogs,
      snapshots,
      settings,
      syncFolderPath,
      updatedAtIso,
    }),
    [locations, laptops, commands, activityLogs, snapshots, settings, syncFolderPath, updatedAtIso],
  );

  const currentStateRef = useRef<PersistedState>(currentPersistedState);
  currentStateRef.current = currentPersistedState;

  // Persist to localStorage automatically
  useEffect(() => {
    saveLocalState(currentPersistedState);
  }, [currentPersistedState]);

  useEffect(() => {
    saveLastSyncAt(lastSyncAtIso);
  }, [lastSyncAtIso]);

  // Debounced auto-save of kiberone_db.json into connected Google Drive / Yandex.Disk folder
  useEffect(() => {
    const handle = folderHandleRef.current;
    if (!handle || folderPermissionNeeded) return;
    if (skipNextFolderSaveRef.current) {
      skipNextFolderSaveRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      saveDbSnapshotToFolder(handle, currentPersistedState).catch(() => {
        // Silent background error; user can manually save/reconnect
      });
    }, 600);
    return () => clearTimeout(timer);
  }, [currentPersistedState, folderPermissionNeeded]);

  // Real-time Firestore listeners (strictly gated on authReady + verified user; bounded with limit())
  const activeUid = authUser?.emailVerified ? authUser.uid : '';
  const activeEmail = authUser?.email || '';
  useEffect(() => {
    if (!authReady || !activeUid) return;
    setCloudStatus('connecting');

    const unsubscribe = subscribeToSchoolCollections(activeUid, activeEmail, {
      onLocations: (cloudLocs) => {
        setCloudKnownIds((prev) => ({
          ...prev,
          hydrated: true,
          locations: new Set(cloudLocs.map((l) => l.id)),
        }));
        if (cloudLocs.length > 0 || cloudHydratedRef.current.locations) {
          cloudHydratedRef.current.locations = true;
          if (cloudLocs.length === 2) {
            setLocations(cloudLocs);
          } else if (cloudLocs.length > 0) {
            setLocations((prev) => {
              const map = new Map(prev.map((l) => [l.locationKey, l]));
              for (const c of cloudLocs) map.set(c.locationKey, c);
              return Array.from(map.values()).sort((a, b) => a.sortOrder - b.sortOrder);
            });
          }
        }
        setCloudStatus('synced');
      },
      onLaptops: (cloudLaps) => {
        const nextLapIds = new Set(cloudLaps.map((l) => l.id));
        cloudLaptopIdsRef.current = nextLapIds;
        setCloudKnownIds((prev) => ({
          ...prev,
          hydrated: true,
          laptops: nextLapIds,
        }));
        if (cloudLaps.length > 0 || cloudHydratedRef.current.laptops) {
          cloudHydratedRef.current.laptops = true;
          setLaptops((prev) => {
            const localById = new Map(prev.map((l) => [l.id, l]));
            return cloudLaps
              .map((cl) => {
                const local = localById.get(cl.id);
                return {
                  ...cl,
                  customPhotos: local?.customPhotos,
                  launcherConfig: local?.launcherConfig,
                };
              })
              .sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true }));
          });
        }
        setCloudStatus('synced');
      },
      onCommands: (cloudCmds) => {
        setCloudKnownIds((prev) => ({
          ...prev,
          hydrated: true,
          commands: new Set(cloudCmds.map((c) => c.id)),
        }));
        if (cloudCmds.length > 0 || cloudHydratedRef.current.commands) {
          cloudHydratedRef.current.commands = true;
          setCommands(cloudCmds);
        }
      },
      onActivityLogs: (cloudLogs) => {
        const nextIds = new Set(cloudLogs.map((a) => a.id));
        cloudActivityIdsRef.current = nextIds;
        setCloudKnownIds((prev) => ({
          ...prev,
          hydrated: true,
          activityLogs: nextIds,
        }));
        if (cloudLogs.length > 0 || cloudHydratedRef.current.activityLogs) {
          cloudHydratedRef.current.activityLogs = true;
          setActivityLogs(cloudLogs);
        }
      },
      onSettings: (cloudSettings) => {
        setCloudKnownIds((prev) => ({
          ...prev,
          hydrated: true,
          hasSettings: Boolean(cloudSettings),
        }));
        if (cloudSettings) {
          cloudHydratedRef.current.settings = true;
          setSettings((prev) => ({
            ...cloudSettings,
            launcher: prev.launcher,
          }));
        }
      },
      onError: () => {
        setCloudStatus('error');
      },
    });

    return unsubscribe;
  }, [authReady, activeUid, activeEmail]);

  // One-time read of historical diagnostic reports when a laptop detail card is opened
  useEffect(() => {
    if (!authReady || !activeUid || !selectedLaptopId) return;
    let cancelled = false;
    fetchLaptopReports(selectedLaptopId, activeUid, activeEmail)
      .then((cloudReps) => {
        if (cancelled || cloudReps.length === 0) return;
        setSnapshots((prev) => {
          const existing = prev[selectedLaptopId] || [];
          const byId = new Map<string, DiagnosticSnapshot>();
          for (const r of existing) byId.set(r.id, r);
          for (const r of cloudReps) byId.set(r.id, r);
          const merged = Array.from(byId.values())
            .sort((a, b) => b.capturedAtIso.localeCompare(a.capturedAtIso))
            .slice(0, 20);
          return { ...prev, [selectedLaptopId]: merged };
        });
      })
      .catch(() => {
        // Error already logged via handleFirestoreError
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, activeUid, activeEmail, selectedLaptopId]);

  // Automatic 15-day retention cleanup (runs at most once per calendar day)
  useEffect(() => {
    if (!authReady || !activeUid || !cloudKnownIds.hydrated) return;
    const todayStr = new Date().toISOString().slice(0, 10);
    try {
      if (localStorage.getItem(LAST_CLEANUP_KEY) === todayStr) return;
      localStorage.setItem(LAST_CLEANUP_KEY, todayStr);
    } catch {
      return;
    }

    const cutoffDate = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    setActivityLogs((prev) => {
      const kept = prev.filter((row) => !row.date || row.date >= cutoffDate);
      return kept.length === prev.length ? prev : kept;
    });

    const lapIds = Array.from(cloudKnownIds.laptops);
    if (lapIds.length === 0) return;

    pruneOldCloudRecords(activeUid, activeEmail, lapIds)
      .then((res) => {
        if (res.deletedActivity > 0 || res.deletedReports > 0) {
          const parts: string[] = [];
          if (res.deletedActivity > 0) parts.push(`активность: ${res.deletedActivity}`);
          if (res.deletedReports > 0) parts.push(`отчёты: ${res.deletedReports}`);
          notify(`Автоочистка (старше ${RETENTION_DAYS} дней) — удалено (${parts.join(', ')})`, 'info');
        }
      })
      .catch(() => {
        // Non-fatal background maintenance
      });
  }, [authReady, activeUid, activeEmail, cloudKnownIds.hydrated, cloudKnownIds.laptops, notify]);

  const localMigrationSummary = useMemo(
    () => countLocalMigratableData(currentPersistedState, authUser ? cloudKnownIds : undefined),
    [currentPersistedState, authUser, cloudKnownIds],
  );

  const handleMigrateToCloud = useCallback(
    async (overwriteExisting: boolean) => {
      if (!authUser?.uid || !authUser.emailVerified) return;
      setMigratingCloud(true);
      try {
        const res = await migrateLocalStateToFirestore(
          currentStateRef.current,
          authUser.uid,
          overwriteExisting,
        );
        setMigrateModalOpen(false);
        const parts: string[] = [];
        if (res.created > 0) parts.push(`добавлено: ${res.created}`);
        if (res.updated > 0) parts.push(`обновлено: ${res.updated}`);
        if (res.skipped > 0) parts.push(`уже в аккаунте: ${res.skipped}`);
        if (res.orphansSkipped > 0) parts.push(`пропущено старых записей без карточки ноутбука: ${res.orphansSkipped}`);
        notify(
          parts.length > 0 ? `Перенос завершён — ${parts.join(', ')}` : 'Все данные уже сохранены в аккаунте',
          'success',
        );
      } catch (err) {
        reportCloudError(err, 'Не удалось перенести данные из браузера в аккаунт.');
      } finally {
        setMigratingCloud(false);
      }
    },
    [authUser, notify, reportCloudError],
  );

  const pushLinkedActivityLogs = useCallback(
    (records: ActivityLogRecord[], laptopsList: LaptopRecord[], maxCount = 25) => {
      const uid = auth.currentUser?.emailVerified ? auth.currentUser.uid : '';
      if (!uid || records.length === 0) return;
      const realIds = new Set(laptopsList.filter((l) => !l.deletedAtIso).map((l) => l.id));
      let pushed = 0;
      for (const row of records) {
        if (pushed >= maxCount) break;
        if (!realIds.has(row.laptopId)) continue;
        const sig = `${row.laptopId}|${row.minutes}|${row.lastSeenAtIso || ''}|${row.windowTitle || ''}`;
        if (lastActivityPushSigRef.current[row.id] === sig) continue;
        lastActivityPushSigRef.current[row.id] = sig;
        pushed += 1;
        const knownExists = cloudActivityIdsRef.current.has(row.id);
        upsertActivityLogDoc(row, uid, knownExists)
          .then(() => {
            cloudActivityIdsRef.current.add(row.id);
          })
          .catch(() => {
            delete lastActivityPushSigRef.current[row.id];
          });
      }
    },
    [],
  );

  const touchUpdatedAt = useCallback(() => {
    setUpdatedAtIso(new Date().toISOString());
  }, []);

  const buildRecordFromParsed = useCallback(
    (params: {
      parsed: ParsedReportResult;
      locationKey: LocationKey;
      usageStatus: UsageStatus;
      code: string;
      existing?: LaptopRecord;
      identifyingMarks: string;
      source: 'upload' | 'agent';
      reportAtIso?: string;
      settingsOverride?: SchoolSettings;
    }): { nextRecord: LaptopRecord; snapshot: DiagnosticSnapshot; autoCmdTypes: CommandType[] } => {
      const { parsed, locationKey, usageStatus, code, existing, identifyingMarks, source, reportAtIso } = params;
      const activeSettings = params.settingsOverride || currentStateRef.current.settings;
      const manualCheck = existing?.manualCheck || DEFAULT_MANUAL_CHECK;
      const evalRes = evaluateHealthAndAdvice(
        {
          ramGb: parsed.ramGb,
          ssdFreeGb: parsed.ssdFreeGb,
          batteryWearPct: parsed.batteryWearPct,
          batteryChargePct: parsed.batteryChargePct,
          batteryRuntimeMin: parsed.batteryRuntimeMin,
          batteryDead: parsed.batteryDead,
          powerOnline: parsed.powerOnline,
          smartWarning: parsed.smartWarning,
          defenderStatus: parsed.defenderStatus,
          unsecuredAccount: parsed.unsecuredAccount,
          criticalErrorsCount: parsed.criticalErrorsCount,
          installedGames: parsed.installedGames,
          startupItems: parsed.startupItems,
          gpu: parsed.gpu,
          cpu: parsed.cpu,
          manualCheck,
          rawReportSnippet: parsed.rawReportSnippet,
        },
        activeSettings,
      );

      const nowIso = reportAtIso || new Date().toISOString();
      const laptopId = existing?.id || makeId('lap');
      const keepCustomOverride =
        Boolean(existing?.manualOverrideReason) &&
        !existing?.manualOverrideReason.startsWith('Выбрано вручную (');

      const nextRecord: LaptopRecord = {
        id: laptopId,
        ownerId: 'local',
        code: code.slice(0, 24),
        locationKey,
        usageStatus,
        hostname: parsed.hostname,
        googleRemoteUrl: existing?.googleRemoteUrl,
        chassisType: existing?.chassisType || parsed.chassisType,
        customPhotos: existing?.customPhotos,
        identifyingMarks: identifyingMarks || existing?.identifyingMarks || '',
        model: parsed.model,
        os: parsed.os,
        cpu: parsed.cpu,
        gpu: parsed.gpu,
        ramGb: parsed.ramGb,
        diskTotalGb: parsed.diskTotalGb,
        ssdFreeGb: parsed.ssdFreeGb,
        batteryWearPct: parsed.batteryWearPct,
        batteryCycles: parsed.batteryCycles,
        batteryChargePct: parsed.batteryChargePct,
        batteryRuntimeMin: parsed.batteryRuntimeMin,
        batteryDead: parsed.batteryDead,
        powerOnline: parsed.powerOnline,
        powerTier: evalRes.powerTier,
        healthStatus: keepCustomOverride && existing ? existing.healthStatus : evalRes.autoHealthStatus,
        autoHealthStatus: evalRes.autoHealthStatus,
        manualOverrideReason: keepCustomOverride && existing ? existing.manualOverrideReason : '',
        summaryShort: evalRes.summaryShort,
        summaryMaster: evalRes.summaryMaster,
        upgradeAdvice: evalRes.upgradeAdvice,
        defenderStatus: parsed.defenderStatus,
        unsecuredAccount: parsed.unsecuredAccount,
        smartWarning: parsed.smartWarning,
        criticalErrorsCount: parsed.criticalErrorsCount,
        flags: parsed.flags,
        actionsForCoord: evalRes.actionsForCoord,
        actionsForMaster: evalRes.actionsForMaster,
        installedGames: parsed.installedGames,
        startupItems: parsed.startupItems,
        compatibility: evalRes.compatibility,
        manualCheck,
        rawReportSnippet: parsed.rawReportSnippet,
        agentConnected: source === 'agent' ? true : existing?.agentConnected ?? false,
        lastSeenAtIso: source === 'agent' ? nowIso : existing?.lastSeenAtIso || nowIso,
        lastReportAtIso: nowIso,
      };

      const snapshot: DiagnosticSnapshot = {
        id: makeId('rep'),
        ownerId: 'local',
        source,
        capturedAtIso: nowIso,
        ssdFreeGb: parsed.ssdFreeGb,
        batteryWearPct: parsed.batteryWearPct,
        ramGb: parsed.ramGb,
        healthStatus: evalRes.autoHealthStatus,
        summaryShort: evalRes.summaryShort.slice(0, 600),
      };

      const autoCmdTypes: CommandType[] = [];
      if (
        activeSettings.autoCleanTemp &&
        parsed.ssdFreeGb > 0 &&
        parsed.ssdFreeGb < activeSettings.diskWarnGb &&
        parsed.hostname
      ) {
        autoCmdTypes.push('clean_temp');
      }
      if (
        activeSettings.autoDefenderScan &&
        parsed.defenderStatus === 'Defender выключен' &&
        parsed.hostname
      ) {
        autoCmdTypes.push('defender_quick_scan');
      }

      return { nextRecord, snapshot, autoCmdTypes };
    },
    [],
  );

  const syncFolder = useCallback(
    async (overrideHandle?: FolderHandleLike, silent = false) => {
      const handle = overrideHandle || folderHandleRef.current;
      if (!handle) {
        if (!silent) notify('Сначала подключите общую папку Google Диска или Яндекс.Диска.', 'info');
        return;
      }
      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;

      setSyncingAgent(true);
      try {
        const perm = await ensureFolderPermission(handle, !silent);
        if (perm !== 'granted') {
          setFolderPermissionNeeded(true);
          if (!silent) {
            notify('Нажмите «Разрешить» в окне браузера, чтобы открыть доступ к папке синхронизации.', 'info');
          }
          return;
        }
        setFolderPermissionNeeded(false);

        const result = await readSyncFolder(handle);
        const nowIso = new Date().toISOString();
        setLastSyncAtIso(nowIso);

        let mergedAny = false;
        const localState = currentStateRef.current;
        let workingLaptops = [...localState.laptops];
        let workingSettings = localState.settings;
        let workingCommands = [...localState.commands];
        let workingActivity = [...localState.activityLogs];
        let workingSnapshots = { ...localState.snapshots };

        if (
          result.remoteDb &&
          result.remoteDb.updatedAtIso > localState.updatedAtIso &&
          (result.remoteDb.laptops.length > 0 || localState.laptops.length === 0)
        ) {
          skipNextFolderSaveRef.current = true;
          const rdb = result.remoteDb;
          setLocations(
            Array.isArray(rdb.locations) && rdb.locations.length === 2 ? rdb.locations : createDefaultLocations(),
          );
          workingSettings = rdb.settings || localState.settings;
          workingLaptops = [...rdb.laptops]
            .map((l) => reconcileLaptopDiagnostics(l, workingSettings))
            .sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true }));
          setLaptops(workingLaptops);
          if (Array.isArray(rdb.commands)) {
            workingCommands = rdb.commands;
            setCommands(workingCommands);
          }
          if (Array.isArray(rdb.activityLogs)) {
            workingActivity = rdb.activityLogs;
            setActivityLogs(workingActivity);
          }
          if (rdb.snapshots && typeof rdb.snapshots === 'object') {
            workingSnapshots = rdb.snapshots;
            setSnapshots(workingSnapshots);
          }
          if (rdb.settings) setSettings(rdb.settings);
          if (rdb.syncFolderPath) setSyncFolderPath(rdb.syncFolderPath);
          setUpdatedAtIso(rdb.updatedAtIso);
          mergedAny = true;

          // Ensure laptops pulled from kiberone_db.json are also pushed to cloud if missing there
          if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
            const uid = auth.currentUser.uid;
            for (const lap of workingLaptops) {
              if (!cloudLaptopIdsRef.current.has(lap.id)) {
                cloudLaptopIdsRef.current.add(lap.id);
                upsertLaptopDoc(lap, uid, false).catch(() => {
                  cloudLaptopIdsRef.current.delete(lap.id);
                });
              }
            }
          }
        } else if (!result.remoteDb && localState.laptops.length > 0) {
          await saveDbSnapshotToFolder(handle, localState).catch(() => {});
        }

        let updatedCmdCount = 0;
        if (result.commandResults.length > 0) {
          const nextCmds = workingCommands.map((cmd) => {
            const found = result.commandResults.find((r) => r.commandId === cmd.id);
            if (!found) return cmd;
            if (cmd.status !== found.status || cmd.resultMessage !== found.resultMessage) {
              updatedCmdCount++;
              return {
                ...cmd,
                status: found.status,
                resultMessage: found.resultMessage.slice(0, 950),
              };
            }
            return cmd;
          });
          if (updatedCmdCount > 0) {
            workingCommands = nextCmds;
            setCommands(nextCmds);
            touchUpdatedAt();
            if (auth.currentUser?.emailVerified) {
              for (const r of result.commandResults) {
                updateCommandStatusDoc(r.commandId, r.status, r.resultMessage.slice(0, 950)).catch(() => {});
              }
            }
          }
          try {
            const resDir = await handle.getDirectoryHandle('command_results', { create: true });
            for (const r of result.commandResults) {
              await resDir.removeEntry(r.sourceFileName).catch(() => {});
            }
          } catch {
            // Ignore cleanup errors
          }
        }

        const seenIds = new Set(ignoredReportIdsRef.current);
        const knownHosts = new Set(
          workingLaptops
            .map((l) => (l.hostname || '').trim().toUpperCase())
            .filter(Boolean),
        );
        const freshReports = [...result.incomingReports]
          .filter((r) => {
            if (!seenIds.has(r.id)) return true;
            // Re-import if this PC's report is still in Drive but no card exists for it (neither active nor trashed)
            const repHost = (r.hostname || '').trim().toUpperCase();
            return Boolean(repHost && !knownHosts.has(repHost));
          })
          .sort((a, b) => a.receivedAtIso.localeCompare(b.receivedAtIso));

        const updatedCodes: string[] = [];
        const addedCodes: string[] = [];
        const processedIds: string[] = [];
        const reportActivities: SyncActivityEntry[] = [];
        const queuedAutoCommands: AgentCommandRecord[] = [];

        if (freshReports.length > 0) {
          for (const rep of freshReports) {
            const parsed = parseDiagnosticText(rep.reportText, rep.batteryHtml, workingSettings.whitelistApps);
            const activeCodes = workingLaptops.filter((l) => !l.deletedAtIso).map((l) => l.code);
            const existing = workingLaptops.find(
              (l) => !l.deletedAtIso && l.hostname && l.hostname.toUpperCase() === parsed.hostname.toUpperCase(),
            );
            const targetCode = existing ? existing.code : getNextLaptopCode(activeCodes);
            const { nextRecord, snapshot, autoCmdTypes } = buildRecordFromParsed({
              parsed,
              locationKey: existing ? existing.locationKey : 'pobeda',
              usageStatus: existing ? existing.usageStatus : 'active',
              code: targetCode,
              existing,
              identifyingMarks: existing?.identifyingMarks || '',
              source: 'agent',
              reportAtIso: rep.receivedAtIso,
              settingsOverride: workingSettings,
            });

            workingLaptops = [
              ...workingLaptops.filter((l) => l.id !== nextRecord.id),
              nextRecord,
            ].sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true }));

            workingSnapshots = {
              ...workingSnapshots,
              [nextRecord.id]: [snapshot, ...(workingSnapshots[nextRecord.id] || [])].slice(0, 15),
            };

            if (rep.activity && rep.activity.length > 0) {
              for (const a of rep.activity.slice(0, 8)) {
                reportActivities.push({
                  hostname: parsed.hostname || targetCode,
                  appName: a.appName.slice(0, 100),
                  windowTitle: (a.windowTitle || '').slice(0, 160),
                  category: (['study', 'browser', 'game', 'system'].includes(a.category)
                    ? a.category
                    : 'system') as ActivityLogRecord['category'],
                  minutes: Math.max(1, Math.min(1440, Math.round(a.minutes))),
                  date: a.date || rep.receivedAtIso.slice(0, 10),
                  startedAtIso: a.startedAtIso || rep.receivedAtIso,
                  lastSeenAtIso: a.lastSeenAtIso || a.startedAtIso || rep.receivedAtIso,
                });
              }
            }

            for (const cmdType of autoCmdTypes) {
              queuedAutoCommands.push({
                id: makeId('cmd'),
                ownerId: 'local',
                laptopId: nextRecord.id,
                laptopCode: nextRecord.code,
                hostname: nextRecord.hostname || 'UNKNOWN',
                commandType: cmdType,
                status: 'queued',
                initiatedBy: 'auto_rule',
                resultMessage: '',
                createdAtIso: new Date().toISOString(),
              });
            }

            processedIds.push(rep.id);
            if (existing) {
              if (!updatedCodes.includes(targetCode)) updatedCodes.push(targetCode);
            } else {
              addedCodes.push(targetCode);
            }
          }

          if (queuedAutoCommands.length > 0) {
            workingCommands = [...queuedAutoCommands, ...workingCommands].slice(0, 80);
            setCommands(workingCommands);
            for (const autoCmd of queuedAutoCommands) {
              await writeCommandToFolder(handle, autoCmd).catch(() => {});
            }
          }

          const nextIgnored = [...ignoredReportIdsRef.current, ...processedIds].slice(-300);
          ignoredReportIdsRef.current = nextIgnored;
          setIgnoredReportIds(nextIgnored);
          saveIgnoredReportIds(nextIgnored);
          setLaptops(workingLaptops);
          setSnapshots(workingSnapshots);
          touchUpdatedAt();

          if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
            const uid = auth.currentUser.uid;
            for (const lap of workingLaptops) {
              if (updatedCodes.includes(lap.code) || addedCodes.includes(lap.code)) {
                upsertLaptopDoc(lap, uid).catch(() => {});
                const latestSnap = workingSnapshots[lap.id]?.[0];
                if (latestSnap) createReportDoc(lap.id, latestSnap, uid).catch(() => {});
              }
            }
            for (const autoCmd of queuedAutoCommands) {
              createCommandDoc(autoCmd, uid).catch(() => {});
            }
          }
        }

        const screenFrames = await readSyncScreens(handle, liveScreensRef.current);
        setLiveScreens((prev) => {
          const nextUrls = new Set(Object.values(screenFrames).map((f) => f.imageUrl));
          Object.values(prev).forEach((old) => {
            if (old.imageUrl && !nextUrls.has(old.imageUrl)) {
              URL.revokeObjectURL(old.imageUrl);
            }
          });
          return screenFrames;
        });
        setLastScreenPollAtIso(new Date().toISOString());

        // Update online heartbeat timestamps & active window from screens/*.json (and push throttled text-only heartbeat to cloud)
        let heartbeatChanged = false;
        const nowPushMs = Date.now();
        const canPushCloud = Boolean(auth.currentUser?.uid && auth.currentUser.emailVerified);
        const withHeartbeats = workingLaptops.map((lap) => {
          if (lap.deletedAtIso || !lap.hostname) return lap;
          const frame = screenFrames[lap.hostname.toUpperCase()];
          if (!frame?.capturedAtIso) return lap;

          const nextApp = frame.activeApp || lap.activeApp;
          const nextTitle = frame.activeWindowTitle || lap.activeWindowTitle;
          const isNewer = !lap.lastSeenAtIso || frame.capturedAtIso > lap.lastSeenAtIso;
          const appChanged = nextApp !== lap.activeApp || nextTitle !== lap.activeWindowTitle;

          if (canPushCloud) {
            const sig = `${nextApp || ''}|${nextTitle || ''}`;
            const prevPush = lastHeartbeatPushRef.current[lap.id];
            const shouldPush =
              !prevPush ||
              (sig !== prevPush.sig && nowPushMs - prevPush.atMs >= 30_000) ||
              nowPushMs - prevPush.atMs >= 90_000;
            if (shouldPush) {
              lastHeartbeatPushRef.current[lap.id] = { atMs: nowPushMs, sig };
              updateLaptopHeartbeatDoc(lap.id, {
                lastSeenAtIso: frame.capturedAtIso,
                activeApp: nextApp || '',
                activeWindowTitle: nextTitle || '',
              }).catch(() => {});
            }
          }

          if (!isNewer && !appChanged) return lap;
          heartbeatChanged = true;
          return {
            ...lap,
            agentConnected: true,
            lastSeenAtIso: isNewer ? frame.capturedAtIso : lap.lastSeenAtIso,
            activeApp: nextApp,
            activeWindowTitle: nextTitle,
          };
        });
        if (heartbeatChanged) {
          workingLaptops = withHeartbeats;
          setLaptops(withHeartbeats);
        }

        const incomingActivity = await readSyncActivity(handle);
        const allIncomingActivity = [...reportActivities, ...incomingActivity];
        let activityChanged = false;
        if (allIncomingActivity.length > 0) {
          const merged = mergeIncomingActivity(workingActivity, allIncomingActivity, workingLaptops);
          if (merged.changed) {
            activityChanged = true;
            setActivityLogs(merged.next);
            pushLinkedActivityLogs(merged.touched, workingLaptops);
          }
        }

        if (freshReports.length > 0 || updatedCmdCount > 0 || mergedAny) {
          const parts: string[] = [];
          if (mergedAny) parts.push('база синхронизирована');
          if (updatedCodes.length > 0) parts.push(`обновлены: ${updatedCodes.join(', ')}`);
          if (addedCodes.length > 0) parts.push(`добавлены: ${addedCodes.join(', ')}`);
          if (updatedCmdCount > 0) parts.push(`выполнено команд: ${updatedCmdCount}`);
          notify(`Данные обновлены: ${parts.join(', ')}`, 'success');
        } else if (!silent) {
          notify(
            activityChanged || heartbeatChanged
              ? 'Данные из папки обновлены'
              : 'Папка проверена — всё актуально',
            activityChanged || heartbeatChanged ? 'success' : 'info',
          );
        }
      } catch {
        if (!silent) {
          notify('Не удалось прочитать папку. Проверьте доступ к диску и повторите.', 'error');
        }
      } finally {
        syncInFlightRef.current = false;
        setSyncingAgent(false);
      }
    },
    [buildRecordFromParsed, notify, pushLinkedActivityLogs, touchUpdatedAt],
  );

  const refreshScreens = useCallback(
    async (silent = false) => {
      const handle = folderHandleRef.current;
      if (!handle) {
        if (!silent) notify('Сначала подключите общую папку Google Диска или Яндекс.Диска.', 'info');
        return;
      }
      setSyncingScreens(true);
      try {
        const perm = await ensureFolderPermission(handle, !silent);
        if (perm !== 'granted') {
          setFolderPermissionNeeded(true);
          if (!silent) notify('Разрешите браузеру доступ к папке синхронизации.', 'info');
          return;
        }
        setFolderPermissionNeeded(false);
        const nextScreens = await readSyncScreens(handle, liveScreensRef.current);
        setLiveScreens((prev) => {
          const nextUrls = new Set(Object.values(nextScreens).map((f) => f.imageUrl));
          Object.values(prev).forEach((old) => {
            if (old.imageUrl && !nextUrls.has(old.imageUrl)) {
              URL.revokeObjectURL(old.imageUrl);
            }
          });
          return nextScreens;
        });
        setLastScreenPollAtIso(new Date().toISOString());
      } catch {
        if (!silent) notify('Не удалось прочитать папку экранов.', 'error');
      } finally {
        setSyncingScreens(false);
      }
    },
    [notify],
  );

  // Auto-poll live screens every 10s while Monitoring tab is open
  useEffect(() => {
    if (section !== 'monitoring' || !autoRefreshScreens || !connectedFolderName || folderPermissionNeeded) {
      return;
    }
    refreshScreens(true);
    const id = setInterval(() => {
      refreshScreens(true);
    }, 10000);
    return () => clearInterval(id);
  }, [section, autoRefreshScreens, connectedFolderName, folderPermissionNeeded, refreshScreens]);

  const refreshActivity = useCallback(
    async (silent = false) => {
      const handle = folderHandleRef.current;
      if (!handle) {
        if (!silent) notify('Сначала подключите общую папку Google Диска или Яндекс.Диска.', 'info');
        return;
      }
      setSyncingActivity(true);
      try {
        const perm = await ensureFolderPermission(handle, !silent);
        if (perm !== 'granted') {
          setFolderPermissionNeeded(true);
          if (!silent) notify('Разрешите браузеру доступ к папке синхронизации.', 'info');
          return;
        }
        setFolderPermissionNeeded(false);
        const incoming = await readSyncActivity(handle);
        const currLaptops = currentStateRef.current.laptops;
        const merged = mergeIncomingActivity(currentStateRef.current.activityLogs, incoming, currLaptops);
        const changed = merged.changed;
        if (changed) {
          setActivityLogs(merged.next);
          pushLinkedActivityLogs(merged.touched, currLaptops);
        }
        if (!silent) {
          notify(
            changed ? 'Журнал активности обновлён' : 'Новых записей активности пока нет',
            changed ? 'success' : 'info',
          );
        }
      } catch {
        if (!silent) notify('Не удалось прочитать папку активности.', 'error');
      } finally {
        setSyncingActivity(false);
      }
    },
    [notify, pushLinkedActivityLogs],
  );

  // Refresh activity quietly when switching to the Activity tab
  useEffect(() => {
    if (section !== 'activity' || !connectedFolderName || folderPermissionNeeded) return;
    refreshActivity(true);
  }, [section, connectedFolderName, folderPermissionNeeded, refreshActivity]);

  // Restore saved Google Drive / Yandex.Disk folder handle after page reload
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = await loadFolderHandleFromIdb();
      if (!saved || cancelled) return;
      folderHandleRef.current = saved;
      setConnectedFolderName(saved.name);
      const perm = await ensureFolderPermission(saved, false);
      if (cancelled) return;
      if (perm === 'granted') {
        setFolderPermissionNeeded(false);
        await syncFolder(saved, true);
      } else {
        setFolderPermissionNeeded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [syncFolder]);

  // Background auto-sync every 45s across all tabs so reports apply automatically
  useEffect(() => {
    if (!connectedFolderName || folderPermissionNeeded) return;
    const id = setInterval(() => {
      syncFolder(undefined, true);
    }, 45000);
    return () => clearInterval(id);
  }, [connectedFolderName, folderPermissionNeeded, syncFolder]);

  const handleConnectFolder = async () => {
    if (!supportsDirectoryPicker()) {
      notify('Выбор папки работает в Chrome и Edge. В других браузерах перетаскивайте файлы вручную.', 'info');
      return;
    }
    try {
      const handle = await pickSyncFolder();
      folderHandleRef.current = handle;
      setConnectedFolderName(handle.name);
      setFolderPermissionNeeded(false);
      await saveFolderHandleToIdb(handle);
      await syncFolder(handle);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      notify('Не удалось открыть папку синхронизации.', 'error');
    }
  };

  const handleDisconnectFolder = async () => {
    folderHandleRef.current = null;
    setConnectedFolderName('');
    setFolderPermissionNeeded(false);
    setLastSyncAtIso('');
    setLiveScreens((prev) => {
      Object.values(prev).forEach((old) => old.imageUrl && URL.revokeObjectURL(old.imageUrl));
      return {};
    });
    await clearFolderHandleFromIdb();
    notify('Папка синхронизации отключена. Локальная база сохранена в браузере.', 'info');
  };

  const handleSaveDbToFolder = async () => {
    const handle = folderHandleRef.current;
    if (!handle) {
      notify('Сначала подключите общую папку.', 'info');
      return;
    }
    try {
      const perm = await ensureFolderPermission(handle, true);
      if (perm !== 'granted') {
        setFolderPermissionNeeded(true);
        notify('Разрешите браузеру запись в папку синхронизации.', 'info');
        return;
      }
      setFolderPermissionNeeded(false);
      await saveDbSnapshotToFolder(handle, currentPersistedState);
      setLastSyncAtIso(new Date().toISOString());
      notify('База сохранена в файл kiberone_db.json', 'success');
    } catch {
      notify('Ошибка записи в папку. Проверьте права доступа.', 'error');
    }
  };

  const handleSaveLauncherConfigToFolder = async (
    payload: Record<string, unknown>,
    hostname?: string,
  ) => {
    const handle = folderHandleRef.current;
    if (!handle) {
      notify('Сначала подключите общую папку в разделе «Агент и отчёты».', 'info');
      return;
    }
    try {
      const perm = await ensureFolderPermission(handle, true);
      if (perm !== 'granted') {
        setFolderPermissionNeeded(true);
        notify('Разрешите браузеру запись в папку синхронизации.', 'info');
        return;
      }
      setFolderPermissionNeeded(false);
      const fileName = await saveLauncherConfigToFolder(handle, payload, hostname);
      setLastSyncAtIso(new Date().toISOString());
      notify(`Правила лаунчера сохранены в ${fileName}`, 'success');
    } catch {
      notify('Не удалось записать файл правил лаунчера. Проверьте права доступа.', 'error');
    }
  };

  const handleSaveLaptopLauncher = async (laptopId: string, config?: LauncherConfig) => {
    await handleSaveLaptop(laptopId, { launcherConfig: config });
    notify(
      config ? 'Индивидуальные правила ноутбука сохранены' : 'Ноутбук переведён на общий шаблон лаунчера',
      'success',
    );
  };

  const handleUnlockBrowsers = async (laptop?: LaptopRecord) => {
    const targets = laptop
      ? [laptop]
      : activeLaptops.filter((l) => Boolean(l.hostname));
    if (targets.length === 0) {
      notify('Ограничения отключены в настройках. Для ноутбуков без агента запустите «Сброс браузеров».', 'info');
      return;
    }
    for (const target of targets) {
      await handleQueueCommand(target, 'unlock_browsers');
    }
  };

  const handleUpdateLocation = async (
    loc: SchoolLocation,
    updates: { name: string; address: string; description: string },
  ) => {
    const nextLoc: SchoolLocation = {
      ...loc,
      name: updates.name.slice(0, 64),
      address: updates.address.slice(0, 200),
      description: updates.description.slice(0, 400),
    };
    setLocations((prev) => prev.map((l) => (l.id === loc.id ? nextLoc : l)));
    touchUpdatedAt();
    if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
      upsertLocationDoc(nextLoc, auth.currentUser.uid).catch((err) => reportCloudError(err));
    }
    notify('Описание локации обновлено', 'success');
  };

  const handleSaveLaptop = async (laptopId: string, patch: Partial<LaptopRecord>) => {
    let updatedTarget: LaptopRecord | null = null;
    setLaptops((prev) =>
      prev
        .map((l) => {
          if (l.id !== laptopId) return l;
          updatedTarget = { ...l, ...patch };
          return updatedTarget;
        })
        .sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true })),
    );
    touchUpdatedAt();
    const hasCloudFields = Object.keys(patch).some(
      (k) => k !== 'customPhotos' && k !== 'launcherConfig',
    );
    if (hasCloudFields && auth.currentUser?.uid && auth.currentUser.emailVerified) {
      const base = currentStateRef.current.laptops.find((l) => l.id === laptopId);
      const target = updatedTarget || (base ? { ...base, ...patch } : null);
      if (target) {
        upsertLaptopDoc(target, auth.currentUser.uid).catch((err) => reportCloudError(err));
      }
    }
  };

  const handleMoveToTrash = async (laptopId: string) => {
    const target = laptops.find((l) => l.id === laptopId);
    const deletedAtIso = new Date().toISOString();
    setLaptops((prev) =>
      prev.map((l) => (l.id === laptopId ? { ...l, deletedAtIso } : l)),
    );
    closeLaptopPage();
    touchUpdatedAt();
    if (target && auth.currentUser?.uid && auth.currentUser.emailVerified) {
      upsertLaptopDoc({ ...target, deletedAtIso }, auth.currentUser.uid).catch((err) =>
        reportCloudError(err),
      );
    }
    notify(`${target?.code || 'Ноутбук'} перемещён в корзину`, 'info');
  };

  const handleRestoreLaptop = async (laptopId: string) => {
    const target = laptops.find((l) => l.id === laptopId);
    setLaptops((prev) =>
      prev.map((l) => {
        if (l.id !== laptopId) return l;
        const copy = { ...l };
        delete copy.deletedAtIso;
        return copy;
      }),
    );
    touchUpdatedAt();
    if (target && auth.currentUser?.uid && auth.currentUser.emailVerified) {
      const copy = { ...target };
      delete copy.deletedAtIso;
      upsertLaptopDoc(copy, auth.currentUser.uid).catch((err) => reportCloudError(err));
    }
    notify(`${target?.code || 'Ноутбук'} восстановлен`, 'success');
  };

  const handlePermanentDeleteLaptop = async (laptopId: string) => {
    setLaptops((prev) => prev.filter((l) => l.id !== laptopId));
    setSnapshots((prev) => {
      const next = { ...prev };
      delete next[laptopId];
      return next;
    });
    if (selectedLaptopId === laptopId) closeLaptopPage();
    touchUpdatedAt();
    if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
      deleteLaptopDoc(laptopId).catch((err) => reportCloudError(err));
    }
    notify('Карточка удалена навсегда', 'info');
  };

  const handleEmptyTrash = async () => {
    const trashedIds = new Set(laptops.filter((l) => Boolean(l.deletedAtIso)).map((l) => l.id));
    setLaptops((prev) => prev.filter((l) => !l.deletedAtIso));
    setSnapshots((prev) => {
      const next = { ...prev };
      for (const id of trashedIds) delete next[id];
      return next;
    });
    touchUpdatedAt();
    if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
      for (const id of trashedIds) {
        deleteLaptopDoc(id).catch((err) => reportCloudError(err));
      }
    }
    notify('Корзина очищена', 'info');
  };

  const handleQueueCommand = async (
    laptop: LaptopRecord,
    commandType: CommandType,
    initiatedBy: 'coordinator' | 'auto_rule' = 'coordinator',
  ) => {
    const cmdId = makeId('cmd');
    const newCmd: AgentCommandRecord = {
      id: cmdId,
      ownerId: auth.currentUser?.uid || 'local',
      laptopId: laptop.id,
      laptopCode: laptop.code,
      hostname: laptop.hostname || 'UNKNOWN',
      commandType,
      status: 'queued',
      initiatedBy,
      resultMessage: '',
      createdAtIso: new Date().toISOString(),
    };
    setCommands((prev) => [newCmd, ...prev].slice(0, 80));
    touchUpdatedAt();
    if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
      createCommandDoc(newCmd, auth.currentUser.uid).catch((err) => reportCloudError(err));
    }

    if (folderHandleRef.current) {
      try {
        const perm = await ensureFolderPermission(folderHandleRef.current, true);
        if (perm !== 'granted') {
          setFolderPermissionNeeded(true);
          notify('Нажмите «Разрешить» для папки синхронизации, чтобы отправить команду.', 'info');
          return;
        }
        setFolderPermissionNeeded(false);
        await writeCommandToFolder(folderHandleRef.current, newCmd);
        notify(`Команда записана в папку для ${laptop.code}`, 'success');
      } catch {
        notify('Не удалось записать команду в папку синхронизации.', 'error');
      }
    } else {
      notify(
        'Команда сохранена в журнале. Подключите папку Google Диск / Яндекс.Диск, чтобы ноутбук её получил.',
        'info',
      );
    }
  };

  const handleImportParsed = async (params: {
    parsed: ParsedReportResult;
    locationKey: LocationKey;
    usageStatus: UsageStatus;
    code: string;
    existingLaptopId?: string;
    identifyingMarks: string;
    source: 'upload' | 'agent';
    activity?: PendingAgentReport['activity'];
  }) => {
    const {
      parsed,
      locationKey,
      usageStatus,
      code,
      existingLaptopId,
      identifyingMarks,
      source,
      activity,
    } = params;
    const existing = existingLaptopId ? laptops.find((l) => l.id === existingLaptopId) : undefined;
    const nowIso = new Date().toISOString();
    const { nextRecord, snapshot, autoCmdTypes } = buildRecordFromParsed({
      parsed,
      locationKey,
      usageStatus,
      code,
      existing,
      identifyingMarks,
      source,
      reportAtIso: nowIso,
    });
    const laptopId = nextRecord.id;

    setLaptops((prev) => {
      const rest = prev.filter((l) => l.id !== laptopId);
      return [...rest, nextRecord].sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true }));
    });

    setSnapshots((prev) => ({
      ...prev,
      [laptopId]: [snapshot, ...(prev[laptopId] || [])].slice(0, 15),
    }));

    if (activity && activity.length > 0) {
      const mapped: SyncActivityEntry[] = activity.slice(0, 8).map((a) => ({
        hostname: parsed.hostname || code,
        appName: a.appName.slice(0, 100),
        windowTitle: (a.windowTitle || '').slice(0, 160),
        category: (['study', 'browser', 'game', 'system'].includes(a.category)
          ? a.category
          : 'system') as ActivityLogRecord['category'],
        minutes: Math.max(1, Math.min(1440, Math.round(a.minutes))),
        date: a.date || nowIso.slice(0, 10),
        startedAtIso: a.startedAtIso || nowIso,
        lastSeenAtIso: a.lastSeenAtIso || a.startedAtIso || nowIso,
      }));
      setActivityLogs((prev) => mergeIncomingActivity(prev, mapped, [...laptops.filter((l) => l.id !== laptopId), nextRecord]).next);
    }

    if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
      const uid = auth.currentUser.uid;
      upsertLaptopDoc(nextRecord, uid)
        .then(() => createReportDoc(laptopId, snapshot, uid))
        .catch((err) => reportCloudError(err));
    }

    for (const cmdType of autoCmdTypes) {
      await handleQueueCommand(nextRecord, cmdType, 'auto_rule');
    }

    touchUpdatedAt();
    openLaptopPage(laptopId);
    notify(existing ? `Ноутбук ${code} обновлён` : `Ноутбук ${code} добавлен`, 'success');
  };

  const handleCreateFullManual = async (params: {
    code: string;
    locationKey: LocationKey;
    usageStatus: UsageStatus;
    healthStatus?: HealthStatus;
    model: string;
    cpu?: string;
    gpu?: string;
    ramGb?: number;
    diskTotalGb?: number;
    ssdFreeGb?: number;
    batteryWearPct?: number;
    chassisType: ChassisType;
    customPhotos?: string[];
    identifyingMarks: string;
  }) => {
    const laptopId = makeId('lap');
    const ram = params.ramGb ?? 8;
    const diskTotal = params.diskTotalGb ?? 0;
    const ssdFree = params.ssdFreeGb ?? 0;
    const wear = params.batteryWearPct ?? 0;
    const cpu = params.cpu || '';
    const gpu = params.gpu || '';

    const evalRes = evaluateHealthAndAdvice(
      {
        ramGb: ram,
        ssdFreeGb: ssdFree,
        batteryWearPct: wear,
        powerOnline: true,
        smartWarning: false,
        defenderStatus: 'Не проверено',
        unsecuredAccount: false,
        criticalErrorsCount: 0,
        installedGames: [],
        startupItems: [],
        gpu,
        cpu,
        manualCheck: DEFAULT_MANUAL_CHECK,
      },
      settings,
    );

    const chosenHealth = params.healthStatus || evalRes.autoHealthStatus;
    const isManualOverride = Boolean(params.healthStatus && params.healthStatus !== evalRes.autoHealthStatus);

    const newLap: LaptopRecord = {
      id: laptopId,
      ownerId: 'local',
      code: params.code,
      locationKey: params.locationKey,
      usageStatus: params.usageStatus,
      hostname: '',
      chassisType: params.chassisType,
      customPhotos: params.customPhotos?.length ? params.customPhotos : undefined,
      identifyingMarks: params.identifyingMarks,
      model: params.model,
      os: '',
      cpu,
      gpu,
      ramGb: ram,
      diskTotalGb: diskTotal,
      ssdFreeGb: ssdFree,
      batteryWearPct: wear,
      batteryCycles: 0,
      powerOnline: true,
      powerTier: evalRes.powerTier,
      healthStatus: chosenHealth,
      autoHealthStatus: evalRes.autoHealthStatus,
      manualOverrideReason: isManualOverride ? `Выбрано вручную (${HEALTH_LABELS[chosenHealth]})` : '',
      summaryShort:
        ram > 0
          ? evalRes.summaryShort
          : 'Карточка создана вручную — загрузите отчёт или отредактируйте характеристики.',
      summaryMaster: ram > 0 ? evalRes.summaryMaster : 'Данные внесены вручную.',
      upgradeAdvice: evalRes.upgradeAdvice,
      defenderStatus: 'Не проверено',
      unsecuredAccount: false,
      smartWarning: false,
      criticalErrorsCount: 0,
      flags: [],
      actionsForCoord: ram > 0 ? evalRes.actionsForCoord : ['Загрузить отчёт диагностики или заполнить поля вручную.'],
      actionsForMaster: evalRes.actionsForMaster,
      installedGames: [],
      startupItems: [],
      compatibility: evalRes.compatibility,
      manualCheck: DEFAULT_MANUAL_CHECK,
      rawReportSnippet: '',
      agentConnected: false,
      lastSeenAtIso: '',
      lastReportAtIso: '',
    };
    setLaptops((prev) =>
      [...prev, newLap].sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true })),
    );
    touchUpdatedAt();
    if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
      upsertLaptopDoc(newLap, auth.currentUser.uid).catch((err) => reportCloudError(err));
    }
    openLaptopPage(laptopId);
    notify(`Карточка ${params.code} создана`, 'success');
  };

  const handleUpdateSettings = async (updates: Partial<SchoolSettings>) => {
    const nextSettings: SchoolSettings = { ...currentStateRef.current.settings, ...updates };
    setSettings(nextSettings);
    touchUpdatedAt();
    const hasCloudFields = Object.keys(updates).some((k) => k !== 'launcher');
    if (hasCloudFields && auth.currentUser?.uid && auth.currentUser.emailVerified) {
      upsertSettingsDoc(nextSettings, auth.currentUser.uid).catch((err) => reportCloudError(err));
    }
    notify('Настройки сохранены', 'success');
  };

  const handleLoadDemo = async () => {
    const seed = getDemoSeedData('local');
    const codeToId = new Map<string, string>();
    const newLaptops: LaptopRecord[] = [];
    let added = 0;

    for (const lap of seed.laptops) {
      const existing = laptops.find((l) => !l.deletedAtIso && l.code.toUpperCase() === lap.code.toUpperCase());
      if (existing) {
        codeToId.set(lap.code, existing.id);
        continue;
      }
      const id = makeId('lap');
      codeToId.set(lap.code, id);
      newLaptops.push({ ...lap, id, ownerId: 'local' });
      added++;
    }

    if (added > 0) {
      const newActs: ActivityLogRecord[] = seed.activities
        .map((act): ActivityLogRecord | null => {
          const lid = codeToId.get(act.laptopCode);
          if (!lid) return null;
          return {
            id: makeId('act'),
            ownerId: 'local',
            laptopId: lid,
            laptopCode: act.laptopCode,
            locationKey: act.locationKey,
            date: act.date,
            appName: act.appName,
            windowTitle: act.windowTitle,
            category: act.category,
            minutes: act.minutes,
            startedAtIso: act.startedAtIso,
            lastSeenAtIso: act.lastSeenAtIso,
          };
        })
        .filter((x): x is ActivityLogRecord => x !== null);

      setLaptops((prev) =>
        [...prev, ...newLaptops].sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true })),
      );
      setActivityLogs((prev) => [...newActs, ...prev].slice(0, 800));
      touchUpdatedAt();
      if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
        const uid = auth.currentUser.uid;
        Promise.all(newLaptops.map((lap) => upsertLaptopDoc(lap, uid)))
          .then(() => Promise.all(newActs.slice(0, 30).map((act) => upsertActivityLogDoc(act, uid))))
          .catch((err) => reportCloudError(err));
      }
      closeLaptopPage();
      setSection('laptops');
      notify(`Загружено демо-ноутбуков: ${added}`, 'success');
    } else {
      notify('Демо-ноутбуки уже есть в вашей базе', 'info');
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(currentPersistedState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kiberone_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('JSON-бэкап сохранён', 'success');
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed.laptops)) {
        notify('Некорректный формат файла бэкапа.', 'error');
        return;
      }

      const nextLaptops = [...laptops];
      let count = 0;

      for (const raw of parsed.laptops.slice(0, 100)) {
        if (!raw?.code) continue;
        const codeStr = String(raw.code).slice(0, 24);
        const existingIdx = nextLaptops.findIndex((l) => l.code.toUpperCase() === codeStr.toUpperCase());
        const id = existingIdx >= 0 ? nextLaptops[existingIdx].id : makeId('lap');
        const safeLoc: LocationKey = raw.locationKey === 'mongora' ? 'mongora' : 'pobeda';
        const safeUsage: UsageStatus = ['active', 'reserve', 'repair'].includes(raw.usageStatus)
          ? raw.usageStatus
          : 'active';

        const cleanDoc: LaptopRecord = {
          id,
          ownerId: 'local',
          code: codeStr,
          locationKey: safeLoc,
          usageStatus: safeUsage,
          hostname: String(raw.hostname || '').slice(0, 80),
          googleRemoteUrl:
            typeof raw.googleRemoteUrl === 'string' && /^https?:\/\//i.test(raw.googleRemoteUrl)
              ? raw.googleRemoteUrl.slice(0, 400)
              : undefined,
          chassisType: (['dark_office', 'silver_ultrabook', 'black_gaming', 'light_compact'].includes(raw.chassisType)
            ? raw.chassisType
            : 'dark_office') as ChassisType,
          customPhotos: Array.isArray(raw.customPhotos) ? raw.customPhotos.slice(0, 4).map(String) : undefined,
          identifyingMarks: String(raw.identifyingMarks || '').slice(0, 300),
          model: String(raw.model || '').slice(0, 160),
          os: String(raw.os || '').slice(0, 160),
          cpu: String(raw.cpu || '').slice(0, 160),
          gpu: String(raw.gpu || '').slice(0, 200),
          ramGb: Number(raw.ramGb) || 0,
          diskTotalGb: Number(raw.diskTotalGb) || 0,
          ssdFreeGb: Number(raw.ssdFreeGb) || 0,
          batteryWearPct: Number(raw.batteryWearPct) || 0,
          batteryCycles: Math.round(Number(raw.batteryCycles) || 0),
          batteryChargePct: typeof raw.batteryChargePct === 'number' ? raw.batteryChargePct : undefined,
          batteryRuntimeMin: typeof raw.batteryRuntimeMin === 'number' ? raw.batteryRuntimeMin : undefined,
          batteryDead: typeof raw.batteryDead === 'boolean' ? raw.batteryDead : undefined,
          powerOnline: Boolean(raw.powerOnline ?? true),
          powerTier: (['strong', 'medium', 'weak'].includes(raw.powerTier) ? raw.powerTier : 'medium') as PowerTier,
          healthStatus: (['green', 'yellow', 'red'].includes(raw.healthStatus)
            ? raw.healthStatus
            : 'green') as HealthStatus,
          autoHealthStatus: (['green', 'yellow', 'red'].includes(raw.autoHealthStatus)
            ? raw.autoHealthStatus
            : 'green') as HealthStatus,
          manualOverrideReason: String(raw.manualOverrideReason || '').slice(0, 300),
          summaryShort: String(raw.summaryShort || '').slice(0, 600),
          summaryMaster: String(raw.summaryMaster || '').slice(0, 2000),
          upgradeAdvice: String(raw.upgradeAdvice || '').slice(0, 800),
          defenderStatus: String(raw.defenderStatus || 'Не проверено').slice(0, 120),
          unsecuredAccount: Boolean(raw.unsecuredAccount),
          smartWarning: Boolean(raw.smartWarning),
          criticalErrorsCount: Math.round(Number(raw.criticalErrorsCount) || 0),
          flags: Array.isArray(raw.flags) ? raw.flags.slice(0, 20).map(String) : [],
          actionsForCoord: Array.isArray(raw.actionsForCoord) ? raw.actionsForCoord.slice(0, 15).map(String) : [],
          actionsForMaster: Array.isArray(raw.actionsForMaster) ? raw.actionsForMaster.slice(0, 15).map(String) : [],
          installedGames: Array.isArray(raw.installedGames) ? raw.installedGames.slice(0, 30).map(String) : [],
          startupItems: Array.isArray(raw.startupItems) ? raw.startupItems.slice(0, 40).map(String) : [],
          compatibility:
            raw.compatibility && typeof raw.compatibility === 'object'
              ? raw.compatibility
              : { Scratch: 'great', Python: 'great', Figma: 'great', Minecraft: 'ok', Roblox: 'ok', Blender: 'ok', Unity: 'slow' },
          manualCheck: raw.manualCheck && typeof raw.manualCheck === 'object' ? raw.manualCheck : DEFAULT_MANUAL_CHECK,
          rawReportSnippet: String(raw.rawReportSnippet || '').slice(0, 12000),
          launcherConfig:
            raw.launcherConfig && typeof raw.launcherConfig === 'object'
              ? (raw.launcherConfig as LauncherConfig)
              : undefined,
          agentConnected: Boolean(raw.agentConnected),
          lastSeenAtIso: String(raw.lastSeenAtIso || '').slice(0, 40),
          lastReportAtIso: String(raw.lastReportAtIso || '').slice(0, 40),
          deletedAtIso: raw.deletedAtIso ? String(raw.deletedAtIso) : undefined,
        };

        const reconciledDoc = reconcileLaptopDiagnostics(cleanDoc, settings);
        if (existingIdx >= 0) {
          nextLaptops[existingIdx] = reconciledDoc;
        } else {
          nextLaptops.push(reconciledDoc);
        }
        count++;
      }

      setLaptops(nextLaptops.sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true })));
      if (Array.isArray(parsed.activityLogs)) {
        setActivityLogs(parsed.activityLogs.slice(0, 800));
      }
      if (parsed.snapshots && typeof parsed.snapshots === 'object') {
        setSnapshots(parsed.snapshots);
      }
      touchUpdatedAt();
      notify(`Импортировано записей: ${count}`, 'success');
    } catch {
      notify('Ошибка при чтении JSON-файла.', 'error');
    }
  };

  const activeLaptops = useMemo(() => laptops.filter((l) => !l.deletedAtIso), [laptops]);
  const trashedLaptops = useMemo(() => laptops.filter((l) => Boolean(l.deletedAtIso)), [laptops]);

  const filteredAndSortedLaptops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = activeLaptops.filter((l) => {
      if (locFilter !== 'all' && l.locationKey !== locFilter) return false;
      if (healthFilter !== 'all' && l.healthStatus !== healthFilter) return false;
      if (usageFilter !== 'all' && l.usageStatus !== usageFilter) return false;
      if (powerFilter !== 'all' && l.powerTier !== powerFilter) return false;
      if (q) {
        const hay =
          `${l.code} ${l.model} ${l.hostname} ${l.identifyingMarks} ${l.summaryShort} ${l.manualCheck?.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'power_desc': {
          const tierDiff = POWER_WEIGHT[b.powerTier] - POWER_WEIGHT[a.powerTier];
          if (tierDiff !== 0) return tierDiff;
          if (b.ramGb !== a.ramGb) return b.ramGb - a.ramGb;
          return (b.ssdFreeGb || 0) - (a.ssdFreeGb || 0);
        }
        case 'power_asc': {
          const tierDiff = POWER_WEIGHT[a.powerTier] - POWER_WEIGHT[b.powerTier];
          if (tierDiff !== 0) return tierDiff;
          if (a.ramGb !== b.ramGb) return a.ramGb - b.ramGb;
          return (a.ssdFreeGb || 0) - (b.ssdFreeGb || 0);
        }
        case 'health_worst': {
          const hDiff = HEALTH_WEIGHT[b.healthStatus] - HEALTH_WEIGHT[a.healthStatus];
          if (hDiff !== 0) return hDiff;
          return a.code.localeCompare(b.code, 'ru', { numeric: true });
        }
        case 'health_best': {
          const hDiff = HEALTH_WEIGHT[a.healthStatus] - HEALTH_WEIGHT[b.healthStatus];
          if (hDiff !== 0) return hDiff;
          return a.code.localeCompare(b.code, 'ru', { numeric: true });
        }
        case 'ssd_asc':
          return (a.ssdFreeGb || 9999) - (b.ssdFreeGb || 9999);
        case 'battery_desc':
          return b.batteryWearPct - a.batteryWearPct;
        case 'code_asc':
        default:
          return a.code.localeCompare(b.code, 'ru', { numeric: true });
      }
    });
  }, [activeLaptops, locFilter, healthFilter, usageFilter, powerFilter, searchQuery, sortBy]);

  const locationStats = useMemo(() => {
    return (['pobeda', 'mongora'] as LocationKey[]).map((key) => {
      const list = activeLaptops.filter((l) => l.locationKey === key);
      const locMeta = locations.find((x) => x.locationKey === key);
      return {
        key,
        name: locMeta?.name || LOCATION_LABELS[key],
        total: list.length,
        ready: list.filter((l) => l.usageStatus === 'active' && l.healthStatus === 'green').length,
        attention: list.filter((l) => l.healthStatus === 'yellow').length,
        broken: list.filter((l) => l.healthStatus === 'red').length,
        active: list.filter((l) => l.usageStatus === 'active').length,
        reserve: list.filter((l) => l.usageStatus === 'reserve').length,
        repair: list.filter((l) => l.usageStatus === 'repair').length,
        strong: list.filter((l) => l.powerTier === 'strong').length,
        medium: list.filter((l) => l.powerTier === 'medium').length,
        weak: list.filter((l) => l.powerTier === 'weak').length,
      };
    });
  }, [activeLaptops, locations]);

  const selectedLaptop = useMemo(
    () => activeLaptops.find((l) => l.id === selectedLaptopId) || null,
    [activeLaptops, selectedLaptopId],
  );

  const selectedSnapshots = selectedLaptopId ? snapshots[selectedLaptopId] || [] : [];

  const liveScreensCount = useMemo(() => Object.keys(liveScreens).length, [liveScreens]);

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: typeof Laptop;
    badge?: number;
    hint: string;
  }> = [
    {
      id: 'laptops',
      label: 'Ноутбуки',
      icon: Laptop,
      hint: 'Весь парк ноутбуков: фильтры по филиалу и состоянию, цветные значки узлов и подробные карточки.',
    },
    {
      id: 'monitoring',
      label: 'Мониторинг',
      icon: Monitor,
      badge: liveScreensCount || undefined,
      hint: 'Показывает, какие ноутбуки сейчас в сети, какая программа или сайт открыты у ученика и снимки экранов.',
    },
    {
      id: 'launcher',
      label: 'Лаунчер',
      icon: Lock,
      hint: 'Лёгкий лаунчер урока: выбор разрешённых программ, папок и сайтов (с замочком по PIN-коду или режимом «Чистый стол») для всех браузеров сразу.',
    },
    {
      id: 'locations',
      label: 'Локации',
      icon: MapPin,
      hint: 'Разделение по классам «Победа» и «Монгора»: готовность к урокам и перенос ноутбуков между филиалами.',
    },
    {
      id: 'agent',
      label: 'Агент и отчёты',
      icon: UploadCloud,
      hint: 'Подключение общей папки KIBERone_Sync, скачивание агента или разовой проверки, авто-правила и резервные копии.',
    },
    {
      id: 'activity',
      label: 'Активность',
      icon: Activity,
      hint: 'Журнал программ и вкладок браузера по времени: во сколько и сколько минут работали ученики на каждом ПК.',
    },
    {
      id: 'trash',
      label: 'Корзина',
      icon: Trash2,
      badge: trashedLaptops.length || undefined,
      hint: 'Удалённые карточки ноутбуков. Можно восстановить обратно в работу или удалить навсегда.',
    },
  ];

  const sectionTitle =
    section === 'laptops' && selectedLaptop
      ? `${selectedLaptop.code} — ${selectedLaptop.model || 'Карточка ноутбука'}`
      : section === 'laptops'
        ? 'Ноутбуки'
        : section === 'monitoring'
          ? 'Мониторинг экранов'
          : section === 'launcher'
            ? 'Лаунчер урока'
            : section === 'locations'
              ? 'Локации'
              : section === 'agent'
                ? 'Агент и отчёты'
                : section === 'activity'
                  ? 'Аналитика активности'
                  : 'Корзина';

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:sticky lg:top-0 lg:h-screen w-60 bg-white border-r border-[#E5E7EB] flex-col shrink-0 no-print">
        <div className="h-16 px-5 border-b border-[#E5E7EB] flex items-center gap-2.5 shrink-0">
          <span className="w-8 h-8 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0">
            <MonitorCheck className="w-4 h-4" />
          </span>
          <span className="font-semibold text-[15px] text-[#111827] tracking-tight whitespace-nowrap shrink-0">
            KIBERone
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <HoverTooltip
                key={item.id}
                title={item.label}
                description={item.hint}
                placement="right"
                className="block w-full"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (item.id !== 'laptops') closeLaptopPage();
                    else if (section === 'laptops' && selectedLaptopId) closeLaptopPage();
                    setSection(item.id);
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between transition-colors ${
                    active ? 'bg-blue-50 text-[#2563EB]' : 'text-[#475569] hover:bg-[#F3F4F6] hover:text-[#111827]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </span>
                  {item.badge ? (
                    <span className="font-mono text-xs text-[#2563EB] font-semibold tabular-nums">{item.badge}</span>
                  ) : null}
                </button>
              </HoverTooltip>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E5E7EB] space-y-2.5 shrink-0">
          {authUser && localMigrationSummary.total > 0 && (
            <button
              type="button"
              onClick={() => setMigrateModalOpen(true)}
              className="w-full px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] flex items-center justify-center gap-1.5 transition-colors"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Перенести данные ({localMigrationSummary.total})</span>
            </button>
          )}
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#111827] truncate">
              {connectedFolderName ? `Папка: ${connectedFolderName}` : 'Локальная база'}
            </div>
            <div className="text-[11px] text-[#64748B] truncate">
              {connectedFolderName && folderPermissionNeeded
                ? 'Нажмите ниже для доступа'
                : connectedFolderName && lastSyncAtIso
                  ? `Обновлено ${new Date(lastSyncAtIso).toLocaleTimeString('ru-RU')}`
                  : connectedFolderName
                    ? 'Папка подключена'
                    : 'Google Диск не подключён'}
            </div>
          </div>
          <HoverTooltip
            title={connectedFolderName ? 'Синхронизация с общей папкой' : 'Подключение папки'}
            description={
              connectedFolderName
                ? 'Проверяет папку KIBERone_Sync прямо сейчас. Обычно сайт сам обновляет её каждые 45 секунд.'
                : 'Укажите папку Google Диска или Яндекс.Диска, чтобы отчёты и активность приходили автоматически.'
            }
            placement="right"
            className="block w-full"
          >
            <button
              type="button"
              onClick={connectedFolderName ? () => syncFolder() : handleConnectFolder}
              disabled={syncingAgent}
              className={`w-full px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-2 transition-colors disabled:opacity-60 ${
                connectedFolderName && folderPermissionNeeded
                  ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                  : 'text-[#111827] bg-[#F3F4F6] hover:bg-[#E5E7EB]'
              }`}
            >
              {connectedFolderName ? (
                <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncingAgent ? 'animate-spin' : ''}`} />
              ) : (
                <FolderOpen className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                {connectedFolderName
                  ? folderPermissionNeeded
                    ? 'Подтвердить доступ'
                    : 'Синхронизировать'
                  : 'Подключить папку'}
              </span>
            </button>
          </HoverTooltip>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0">
        {/* Top Bar Contract */}
        <header className="h-16 bg-white border-b border-[#E5E7EB] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden w-7 h-7 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0">
              <MonitorCheck className="w-4 h-4" />
            </span>
            <h1 className="text-base sm:text-lg font-semibold text-[#111827] truncate whitespace-nowrap">
              {sectionTitle}
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <NotificationsBell
              laptops={activeLaptops}
              screens={liveScreens}
              settings={settings}
              onOpenLaptop={(id) => openLaptopPage(id)}
              onOpenMonitoring={() => {
                closeLaptopPage();
                setSection('monitoring');
              }}
              onNotify={notify}
            />
            <AccountHeaderMenu
              authReady={authReady}
              user={authUser}
              cloudStatus={cloudStatus}
              localSummary={localMigrationSummary}
              onSignIn={handleGoogleSignIn}
              onSignOut={handleGoogleSignOut}
              onOpenMigrate={() => setMigrateModalOpen(true)}
            />
            {section !== 'agent' && (
              <HoverTooltip
                title="Создать карточку вручную"
                description="Подходит для нового ноутбука без установленного агента: можно сразу указать номер, филиал, фото и приметы."
                placement="bottom"
              >
                <button
                  type="button"
                  onClick={() => setAddModalOpen(true)}
                  aria-label="Добавить ноутбук"
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Добавить ноутбук</span>
                </button>
              </HoverTooltip>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {section === 'laptops' && selectedLaptop ? (
            <LaptopDetailPage
              laptop={selectedLaptop}
              allLaptops={activeLaptops}
              commands={commands}
              snapshots={selectedSnapshots}
              whitelistApps={settings.whitelistApps}
              settings={settings}
              onBack={closeLaptopPage}
              onSave={handleSaveLaptop}
              onMoveToTrash={handleMoveToTrash}
              onQueueCommand={(lap, type) => handleQueueCommand(lap, type, 'coordinator')}
              onOpenActivity={(lapId) => {
                setActivityLaptopFilter(lapId);
                closeLaptopPage();
                setSection('activity');
              }}
              onNotify={notify}
            />
          ) : section === 'laptops' ? (
            <div className="space-y-6 animate-fade-up">
              {/* Two-location overview cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                {locationStats.map((st) => {
                  const isSelected = locFilter === st.key;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setLocFilter(isSelected ? 'all' : st.key)}
                      className={`text-left bg-white rounded-2xl p-5 border transition-all ${
                        isSelected
                          ? 'border-[#2563EB] ring-1 ring-[#2563EB]/20'
                          : 'border-[#E5E7EB] hover:border-[#CBD5E1]'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-[#111827] flex items-center gap-2">
                            <MapPin className="w-4 h-4 text-[#2563EB]" />
                            {st.name}
                          </div>
                          <div className="text-xs text-[#64748B] mt-1">
                            В работе {st.active} · В резерве {st.reserve} · В ремонте {st.repair}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-2xl font-mono font-semibold text-[#111827] tabular-nums leading-none">
                            {st.total}
                          </div>
                          <div className="text-[11px] text-[#64748B] mt-1">всего</div>
                        </div>
                      </div>

                      <div className="mt-4 pt-3.5 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-3 font-medium">
                          <span className="text-[#16A34A] tabular-nums">Готовы {st.ready}</span>
                          <span className="text-[#D97706] tabular-nums">Внимание {st.attention}</span>
                          <span className="text-[#DC2626] tabular-nums">Ремонт {st.broken}</span>
                        </div>
                        <div className="text-[#64748B] tabular-nums">
                          Сильные {st.strong} · Средние {st.medium} · Слабые {st.weak}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Search, Filters, Sorting & Add Laptop Toolbar */}
              <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Поиск по номеру NB-01, модели, имени ПК или приметам..."
                      className="w-full pl-9 pr-3 py-2 text-sm bg-[#F8FAFC] border border-[#E5E7EB] rounded-xl focus:outline-none focus:border-[#2563EB] focus:bg-white"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <HoverTooltip
                      title="Удалённый рабочий стол Google"
                      description="Открывает список всех подключённых школьных ноутбуков в браузере, чтобы управлять экраном и помогать ученику."
                      placement="top"
                    >
                      <a
                        href="https://remotedesktop.google.com/access"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5E7EB] hover:bg-[#F8FAFC] text-[#111827] rounded-xl transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[#2563EB]" />
                        Экраны Google
                      </a>
                    </HoverTooltip>

                    <div className="inline-flex items-center p-0.5 bg-[#F3F4F6] rounded-xl">
                      <button
                        type="button"
                        onClick={() => setViewMode('grid')}
                        className={`p-1.5 rounded-lg transition-colors ${viewMode === 'grid' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#64748B]'}`}
                        title="Витрина карточек"
                      >
                        <LayoutGrid className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('table')}
                        className={`p-1.5 rounded-lg transition-colors ${viewMode === 'table' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#64748B]'}`}
                        title="Таблица с быстрой правкой"
                      >
                        <List className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F1F5F9]">
                  <select
                    aria-label="Сортировка"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="px-3 py-1.5 text-xs font-medium bg-blue-50/70 border border-blue-200 rounded-xl text-[#1D4ED8]"
                  >
                    <option value="code_asc">Сортировка: по номеру (NB-01...)</option>
                    <option value="power_desc">От самого сильного к слабому</option>
                    <option value="power_asc">От слабого к сильному</option>
                    <option value="health_worst">Сначала проблемные</option>
                    <option value="health_best">Сначала готовые к уроку</option>
                    <option value="ssd_asc">Меньше места на SSD</option>
                    <option value="battery_desc">Больше износ батареи</option>
                  </select>

                  <select
                    aria-label="Фильтр локации"
                    value={locFilter}
                    onChange={(e) => setLocFilter(e.target.value as 'all' | LocationKey)}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] rounded-xl text-[#111827]"
                  >
                    <option value="all">Обе локации</option>
                    <option value="pobeda">Победа</option>
                    <option value="mongora">Монгора</option>
                  </select>

                  <select
                    aria-label="Технический статус"
                    value={healthFilter}
                    onChange={(e) => setHealthFilter(e.target.value as 'all' | HealthStatus)}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] rounded-xl text-[#111827]"
                  >
                    <option value="all">Все зоны</option>
                    <option value="green">Готов к уроку</option>
                    <option value="yellow">Внимание</option>
                    <option value="red">Нужен ремонт</option>
                  </select>

                  <select
                    aria-label="Статус использования"
                    value={usageFilter}
                    onChange={(e) => setUsageFilter(e.target.value as 'all' | UsageStatus)}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] rounded-xl text-[#111827]"
                  >
                    <option value="all">Любое использование</option>
                    <option value="active">В работе</option>
                    <option value="reserve">В резерве</option>
                    <option value="repair">В ремонте</option>
                  </select>

                  <select
                    aria-label="Категория мощности"
                    value={powerFilter}
                    onChange={(e) => setPowerFilter(e.target.value as 'all' | PowerTier)}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] rounded-xl text-[#111827]"
                  >
                    <option value="all">Любая мощность</option>
                    <option value="strong">Сильные</option>
                    <option value="medium">Средние</option>
                    <option value="weak">Слабые</option>
                  </select>
                </div>
              </div>

              {/* Empty / Catalog views */}
              {activeLaptops.length === 0 ? (
                <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center">
                  <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center mx-auto mb-3">
                    <Laptop className="w-6 h-6" />
                  </div>
                  <h2 className="text-lg font-semibold text-[#111827]">База ноутбуков пока пуста</h2>
                  <p className="text-sm text-[#64748B] max-w-md mx-auto mt-1.5 mb-6">
                    Добавьте ноутбук вручную со своей фотографией, загрузите отчёт диагностики или посмотрите готовый пример парка по Победе и Монгоре.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setAddModalOpen(true)}
                      className="px-4 py-2.5 bg-[#2563EB] text-white text-sm font-medium rounded-xl hover:bg-[#1D4ED8] transition-colors"
                    >
                      Добавить ноутбук
                    </button>
                    <button
                      type="button"
                      onClick={() => setSection('agent')}
                      className="px-4 py-2.5 bg-white border border-[#E5E7EB] text-[#111827] text-sm font-medium rounded-xl hover:bg-[#F8FAFC] transition-colors"
                    >
                      Загрузить отчёт
                    </button>
                    <button
                      type="button"
                      onClick={handleLoadDemo}
                      className="px-4 py-2.5 bg-white border border-[#E5E7EB] text-[#111827] text-sm font-medium rounded-xl hover:bg-[#F8FAFC] transition-colors"
                    >
                      Загрузить демо-парк
                    </button>
                  </div>
                </div>
              ) : filteredAndSortedLaptops.length === 0 ? (
                <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center text-sm text-[#64748B]">
                  По выбранным фильтрам ноутбуки не найдены.{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setLocFilter('all');
                      setHealthFilter('all');
                      setUsageFilter('all');
                      setPowerFilter('all');
                    }}
                    className="text-[#2563EB] font-medium hover:underline ml-1"
                  >
                    Сбросить фильтры
                  </button>
                </div>
              ) : viewMode === 'grid' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-stretch">
                  {filteredAndSortedLaptops.map((lap) => {
                    const StatusIcon =
                      lap.healthStatus === 'green'
                        ? CheckCircle2
                        : lap.healthStatus === 'yellow'
                          ? AlertTriangle
                          : XCircle;
                    const statusColor =
                      lap.healthStatus === 'green'
                        ? 'text-[#16A34A]'
                        : lap.healthStatus === 'yellow'
                          ? 'text-[#D97706]'
                          : 'text-[#DC2626]';
                    const breakdown = buildLaptopDiagnosticsBreakdown(lap, settings);
                    const verdictLabel =
                      breakdown.overallFixMode === 'master'
                        ? 'Нужен мастер'
                        : breakdown.overallFixMode === 'self'
                          ? 'Поправимо самим'
                          : 'Всё работает';
                    const verdictTone =
                      breakdown.overallFixMode === 'master'
                        ? 'text-[#DC2626]'
                        : breakdown.overallFixMode === 'self'
                          ? 'text-[#D97706]'
                          : 'text-[#16A34A]';

                    return (
                      <div
                        key={lap.id}
                        className="relative group bg-white border border-[#E5E7EB] hover:border-[#2563EB]/70 rounded-2xl transition-transform duration-150 hover:-translate-y-0.5 flex flex-col"
                      >
                        <button
                          type="button"
                          onClick={() => openLaptopPage(lap.id)}
                          className="text-left flex-1 flex flex-col rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                        >
                          {/* Storefront-style 4:3 product image */}
                          <div className="aspect-[4/3] w-full bg-[#F8FAFC] border-b border-[#F1F5F9] overflow-hidden rounded-t-2xl">
                            <LaptopImage
                              chassisType={lap.chassisType}
                              customSrc={lap.customPhotos?.[0]}
                              code={lap.code}
                              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                            />
                          </div>

                          <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-lg font-bold text-[#111827] group-hover:text-[#2563EB] transition-colors">
                                  {lap.code}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${statusColor}`}
                                >
                                  <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                                  {HEALTH_LABELS[lap.healthStatus]}
                                </span>
                              </div>

                              <div className="text-xs text-[#64748B] mt-1 truncate">
                                {LOCATION_LABELS[lap.locationKey]} · {USAGE_STATUS_LABELS[lap.usageStatus]} ·{' '}
                                {POWER_TIER_LABELS[lap.powerTier]} · ОЗУ {lap.ramGb || '—'} ГБ
                              </div>

                              <div className="text-[15px] font-semibold text-[#111827] mt-2 truncate">
                                {lap.model || 'Модель не указана'}
                              </div>

                              <p className="text-xs text-[#475569] line-clamp-2 leading-relaxed mt-1.5">
                                {lap.summaryShort}
                              </p>
                              {lap.manualOverrideReason && lap.healthStatus !== lap.autoHealthStatus && (
                                <p className="text-[11px] text-[#B45309] mt-1.5 truncate">
                                  Вручную: {lap.manualOverrideReason} (по отчёту: {HEALTH_LABELS[lap.autoHealthStatus]})
                                </p>
                              )}
                            </div>

                            {lap.identifyingMarks && (
                              <p className="text-[11px] text-[#64748B] truncate pt-1">
                                Приметы: {lap.identifyingMarks}
                              </p>
                            )}
                          </div>

                          {/* 4 Color-Coded Subsystem Icons Footer: Батарея, Диск, Система, Защита */}
                          <div className="px-4 py-3 border-t border-[#F1F5F9] grid grid-cols-4 gap-2 text-[11px] font-mono tabular-nums bg-[#FAFAFB] rounded-b-2xl">
                            {breakdown.cardNodes.map((node) => {
                              const k = node.key as 'battery' | 'disk' | 'system' | 'security';
                              const NodeIcon = CARD_NODE_ICONS[k];
                              const tone =
                                node.status === 'ok'
                                  ? 'text-[#16A34A]'
                                  : node.status === 'warn'
                                    ? 'text-[#D97706]'
                                    : 'text-[#DC2626]';
                              return (
                                <span
                                  key={node.key}
                                  title={`${CARD_NODE_SHORT_NAMES[k]}: ${node.humanSummary}`}
                                  className={`inline-flex items-center justify-center gap-1 font-medium whitespace-nowrap ${tone}`}
                                >
                                  <NodeIcon className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{node.shortBadge}</span>
                                </span>
                              );
                            })}
                          </div>
                        </button>

                        {/* Hover Quick-Stats Popover */}
                        <div className="hidden md:block opacity-0 pointer-events-none group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute left-3 right-3 bottom-[52px] z-20 bg-white border border-[#E5E7EB] rounded-xl shadow-lg p-3.5 space-y-2">
                          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#F1F5F9]">
                            <span className="text-xs font-mono font-bold text-[#111827]">{lap.code} · Быстрая сводка</span>
                            <span className={`text-[11px] font-semibold whitespace-nowrap ${verdictTone}`}>
                              {verdictLabel}
                            </span>
                          </div>
                          <div className="divide-y divide-[#F1F5F9] text-xs">
                            {breakdown.cardNodes.map((node: SubsystemDiagnostic) => {
                              const k = node.key as 'battery' | 'disk' | 'system' | 'security';
                              const NodeIcon = CARD_NODE_ICONS[k];
                              const tone =
                                node.status === 'ok'
                                  ? 'text-[#16A34A]'
                                  : node.status === 'warn'
                                    ? 'text-[#D97706]'
                                    : 'text-[#DC2626]';
                              const stText =
                                node.status === 'ok' ? 'Норма' : node.status === 'warn' ? 'Внимание' : 'Ремонт';
                              return (
                                <div key={node.key} className="py-1.5 flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-[#334155]">
                                    <NodeIcon className={`w-3.5 h-3.5 shrink-0 ${tone}`} />
                                    {CARD_NODE_SHORT_NAMES[k]}
                                  </span>
                                  <span className={`font-mono tabular-nums font-medium whitespace-nowrap ${tone}`}>
                                    {node.shortBadge} · {stText}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                          <div className="pt-1.5 border-t border-[#F1F5F9] text-[11px] text-[#475569] leading-snug line-clamp-2">
                            {lap.summaryShort}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-[#64748B] border-b border-[#E5E7EB] bg-[#FAFAFB]">
                          <th className="py-3 px-4 font-medium">Номер</th>
                          <th className="py-3 px-3 font-medium">Локация</th>
                          <th className="py-3 px-3 font-medium">Использование</th>
                          <th className="py-3 px-3 font-medium">Состояние</th>
                          <th className="py-3 px-3 font-medium">Мощность</th>
                          <th className="py-3 px-3 font-medium">Модель / Приметы</th>
                          <th className="py-3 px-3 font-medium text-right">ОЗУ</th>
                          <th className="py-3 px-3 font-medium text-right">SSD</th>
                          <th className="py-3 px-4 font-medium text-right">АКБ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {filteredAndSortedLaptops.map((lap) => (
                          <tr
                            key={lap.id}
                            onClick={() => openLaptopPage(lap.id)}
                            className="hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                          >
                            <td className="py-3 px-4 font-mono font-semibold text-[#111827] whitespace-nowrap">
                              {lap.code}
                            </td>
                            <td className="py-3 px-3 text-[#475569] whitespace-nowrap">
                              {LOCATION_LABELS[lap.locationKey]}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <select
                                aria-label={`Использование ${lap.code}`}
                                value={lap.usageStatus}
                                onChange={(e) =>
                                  handleSaveLaptop(lap.id, { usageStatus: e.target.value as UsageStatus })
                                }
                                className="px-2 py-1 text-xs bg-white border border-[#E5E7EB] rounded-lg text-[#111827]"
                              >
                                <option value="active">В работе</option>
                                <option value="reserve">В резерве</option>
                                <option value="repair">В ремонте</option>
                              </select>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <select
                                aria-label={`Состояние ${lap.code}`}
                                value={lap.healthStatus}
                                onChange={(e) => {
                                  const next = e.target.value as HealthStatus;
                                  handleSaveLaptop(lap.id, {
                                    healthStatus: next,
                                    manualOverrideReason:
                                      next === lap.autoHealthStatus
                                        ? ''
                                        : `Выбрано вручную (${HEALTH_LABELS[next]})`,
                                  });
                                }}
                                className={`px-2 py-1 text-xs font-medium bg-white border border-[#E5E7EB] rounded-lg ${
                                  lap.healthStatus === 'green'
                                    ? 'text-[#16A34A]'
                                    : lap.healthStatus === 'yellow'
                                      ? 'text-[#D97706]'
                                      : 'text-[#DC2626]'
                                }`}
                              >
                                <option value="green">Готов к уроку</option>
                                <option value="yellow">Внимание</option>
                                <option value="red">Нужен ремонт</option>
                              </select>
                            </td>
                            <td className="py-3 px-3 text-xs text-[#475569] whitespace-nowrap">
                              {POWER_TIER_LABELS[lap.powerTier]}
                            </td>
                            <td className="py-3 px-3 min-w-[200px]">
                              <div className="text-[#111827] truncate max-w-xs">{lap.model || '—'}</div>
                              {lap.identifyingMarks && (
                                <div className="text-xs text-[#64748B] truncate max-w-xs">{lap.identifyingMarks}</div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                              {lap.ramGb || '—'} ГБ
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                              {lap.ssdFreeGb || '—'} ГБ
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                              {lap.batteryWearPct}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {section === 'monitoring' && (
            <MonitoringView
              laptops={activeLaptops}
              screens={liveScreens}
              connectedFolderName={connectedFolderName}
              folderPermissionNeeded={folderPermissionNeeded}
              syncingScreens={syncingScreens}
              autoRefresh={autoRefreshScreens}
              lastScreenPollAtIso={lastScreenPollAtIso}
              onToggleAutoRefresh={setAutoRefreshScreens}
              onRefreshScreens={() => refreshScreens(false)}
              onConnectFolder={handleConnectFolder}
              onOpenLaptop={(id) => openLaptopPage(id)}
              onGoToAgent={() => setSection('agent')}
              canConnectFolder={supportsDirectoryPicker()}
              isSignedIn={Boolean(authUser)}
              onSignIn={handleGoogleSignIn}
            />
          )}

          {section === 'locations' && (
            <LocationsView
              locations={locations}
              laptops={activeLaptops}
              onUpdateLocation={handleUpdateLocation}
              onSelectLaptop={(id) => openLaptopPage(id)}
              onMoveLaptop={(id, toLoc) => handleSaveLaptop(id, { locationKey: toLoc })}
            />
          )}

          {section === 'launcher' && (
            <LauncherView
              laptops={activeLaptops}
              settings={settings}
              syncFolderPath={syncFolderPath}
              connectedFolderName={connectedFolderName}
              onUpdateSettings={handleUpdateSettings}
              onSaveLaptopLauncher={handleSaveLaptopLauncher}
              onSaveLauncherConfigToFolder={handleSaveLauncherConfigToFolder}
              onUnlockBrowsers={handleUnlockBrowsers}
              onNotify={notify}
            />
          )}

          {section === 'agent' && (
            <UploadAgentView
              laptops={activeLaptops}
              settings={settings}
              syncingAgent={syncingAgent}
              syncFolderPath={syncFolderPath}
              connectedFolderName={connectedFolderName}
              folderPermissionNeeded={folderPermissionNeeded}
              lastSyncAtIso={lastSyncAtIso}
              onChangeSyncFolderPath={(val) => {
                setSyncFolderPath(val);
                touchUpdatedAt();
              }}
              onConnectFolder={handleConnectFolder}
              onDisconnectFolder={handleDisconnectFolder}
              onSaveDbToFolder={handleSaveDbToFolder}
              onSyncAgent={() => syncFolder()}
              onImportParsed={handleImportParsed}
              onUpdateSettings={handleUpdateSettings}
              onExportCsv={() => exportLaptopsCsv(activeLaptops, LOCATION_LABELS)}
              onExportJson={handleExportJson}
              onImportJson={handleImportJson}
              onLoadDemo={handleLoadDemo}
              onNotify={notify}
            />
          )}

          {section === 'activity' && (
            <ActivityView
              logs={activityLogs}
              laptops={activeLaptops}
              selectedLaptopId={activityLaptopFilter}
              onSelectLaptopId={setActivityLaptopFilter}
              connectedFolderName={connectedFolderName}
              syncingActivity={syncingActivity}
              onRefreshActivity={() => refreshActivity(false)}
              onOpenLaptopById={(id) => openLaptopPage(id)}
              onGoToAgent={() => setSection('agent')}
              onLinkHostToLaptop={async (hostname, laptopId) => {
                const target = activeLaptops.find((l) => l.id === laptopId);
                if (!target) return;
                const upper = hostname.trim().toUpperCase();
                const updatedLaptop: LaptopRecord = target.hostname
                  ? target
                  : { ...target, hostname: hostname.trim() };
                if (!target.hostname) {
                  await handleSaveLaptop(target.id, { hostname: hostname.trim() });
                }
                const relinked: ActivityLogRecord[] = [];
                const activeIds = new Set(activeLaptops.map((l) => l.id));
                const nextLogs = activityLogs.map((row) => {
                  const rowHost = (row.hostname || row.laptopCode || '').trim().toUpperCase();
                  if (row.laptopId === `host_${upper}` || (!activeIds.has(row.laptopId) && rowHost === upper)) {
                    const nextRow: ActivityLogRecord = {
                      ...row,
                      laptopId: target.id,
                      laptopCode: target.code,
                      locationKey: target.locationKey,
                      hostname: row.hostname || hostname.trim(),
                    };
                    relinked.push(nextRow);
                    return nextRow;
                  }
                  return row;
                });
                setActivityLogs(nextLogs);
                touchUpdatedAt();
                pushLinkedActivityLogs(
                  relinked,
                  [...activeLaptops.filter((l) => l.id !== target.id), updatedLaptop],
                  40,
                );
                notify(`Привязано к ${target.code}: ${relinked.length} записей`, 'success');
              }}
              onCreateLaptopForHost={async (hostname, locationKey) => {
                const cleanHost = hostname.trim();
                const upper = cleanHost.toUpperCase();
                const usedNums = new Set(
                  activeLaptops
                    .map((l) => l.code.match(/(\d+)$/))
                    .filter((m): m is RegExpMatchArray => Boolean(m))
                    .map((m) => Number(m[1])),
                );
                let nextNum = 1;
                while (usedNums.has(nextNum)) nextNum += 1;
                const code = `NB-${String(nextNum).padStart(2, '0')}`;
                const nowIso = new Date().toISOString();
                const newLap: LaptopRecord = {
                  id: makeId('lap'),
                  ownerId: auth.currentUser?.uid || 'local',
                  code,
                  locationKey,
                  usageStatus: 'active',
                  hostname: cleanHost,
                  chassisType: 'dark_office',
                  identifyingMarks: '',
                  model: 'Новый ПК (из журнала активности)',
                  os: '',
                  cpu: '',
                  gpu: '',
                  ramGb: 8,
                  diskTotalGb: 0,
                  ssdFreeGb: 0,
                  batteryWearPct: 0,
                  batteryCycles: 0,
                  powerOnline: true,
                  powerTier: 'medium',
                  healthStatus: 'green',
                  autoHealthStatus: 'green',
                  manualOverrideReason: '',
                  summaryShort: 'Карточка создана из журнала активности. Запустите полный отчёт агента для характеристик.',
                  summaryMaster: '',
                  upgradeAdvice: '',
                  defenderStatus: 'Не проверено',
                  unsecuredAccount: false,
                  smartWarning: false,
                  criticalErrorsCount: 0,
                  flags: [],
                  actionsForCoord: [],
                  actionsForMaster: [],
                  installedGames: [],
                  startupItems: [],
                  compatibility: {},
                  manualCheck: DEFAULT_MANUAL_CHECK,
                  rawReportSnippet: '',
                  agentConnected: true,
                  lastSeenAtIso: nowIso,
                  lastReportAtIso: '',
                };
                setLaptops((prev) =>
                  [...prev, newLap].sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true })),
                );
                const relinked: ActivityLogRecord[] = [];
                const activeIds = new Set(activeLaptops.map((l) => l.id));
                const nextLogs = activityLogs.map((row) => {
                  const rowHost = (row.hostname || row.laptopCode || '').trim().toUpperCase();
                  if (row.laptopId === `host_${upper}` || (!activeIds.has(row.laptopId) && rowHost === upper)) {
                    const nextRow: ActivityLogRecord = {
                      ...row,
                      laptopId: newLap.id,
                      laptopCode: newLap.code,
                      locationKey: newLap.locationKey,
                      hostname: row.hostname || cleanHost,
                    };
                    relinked.push(nextRow);
                    return nextRow;
                  }
                  return row;
                });
                setActivityLogs(nextLogs);
                touchUpdatedAt();
                const uid = auth.currentUser?.emailVerified ? auth.currentUser.uid : '';
                if (uid) {
                  try {
                    await upsertLaptopDoc(newLap, uid, false);
                    pushLinkedActivityLogs(relinked, [...activeLaptops, newLap], 40);
                  } catch (err) {
                    reportCloudError(err);
                  }
                }
                notify(`Создана карточка ${code} и привязано записей: ${relinked.length}`, 'success');
              }}
              onDeleteUnlinkedHost={async (hostname) => {
                const cleanHost = hostname.trim();
                const upper = cleanHost.toUpperCase();
                const activeIds = new Set(activeLaptops.map((l) => l.id));
                const nextLogs = activityLogs.filter((row) => {
                  const rowHost = (row.hostname || row.laptopCode || '').trim().toUpperCase();
                  return !(row.laptopId === `host_${upper}` || (!activeIds.has(row.laptopId) && rowHost === upper));
                });
                const removedCount = activityLogs.length - nextLogs.length;
                setActivityLogs(nextLogs);
                touchUpdatedAt();
                let removedFile = false;
                if (folderHandleRef.current) {
                  try {
                    const perm = await ensureFolderPermission(folderHandleRef.current, false);
                    if (perm === 'granted') {
                      const actDir = await folderHandleRef.current.getDirectoryHandle('activity', { create: false });
                      await actDir.removeEntry(`${cleanHost}.json`);
                      removedFile = true;
                    }
                  } catch {
                    // File may already be absent or named differently
                  }
                }
                notify(
                  removedFile
                    ? `Удалены старые записи (${removedCount}) и файл ${cleanHost}.json с Диска`
                    : `Удалены старые записи для ${cleanHost} (${removedCount})`,
                  'info',
                );
              }}
            />
          )}

          {section === 'trash' && (
            <TrashView
              trashedLaptops={trashedLaptops}
              onRestore={handleRestoreLaptop}
              onPermanentDelete={handlePermanentDeleteLaptop}
              onEmptyTrash={handleEmptyTrash}
              onBackToLaptops={() => setSection('laptops')}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 min-h-14 bg-white border-t border-[#E5E7EB] flex items-center justify-start sm:justify-around overflow-x-auto px-1 pb-[env(safe-area-inset-bottom)] z-30 no-print">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id !== 'laptops') closeLaptopPage();
                else if (section === 'laptops' && selectedLaptopId) closeLaptopPage();
                setSection(item.id);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium px-2.5 py-1.5 shrink-0 min-w-[60px] ${
                active ? 'text-[#2563EB]' : 'text-[#64748B]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">{item.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>

      {/* Add Laptop Modal */}
      {addModalOpen && (
        <AddLaptopModal
          existingLaptops={activeLaptops}
          onClose={() => setAddModalOpen(false)}
          onCreate={handleCreateFullManual}
          onNotify={notify}
        />
      )}

      {/* Safe localStorage -> Firestore Migration Modal */}
      {migrateModalOpen && authUser && (
        <CloudMigrationModal
          localSummary={localMigrationSummary}
          userEmail={authUser.email || ''}
          migrating={migratingCloud}
          onConfirm={handleMigrateToCloud}
          onClose={() => setMigrateModalOpen(false)}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-50 no-print flex justify-end pointer-events-none">
          <div
            className={`px-4 py-2.5 rounded-xl text-sm font-medium shadow-lg border ${
              toast.tone === 'success'
                ? 'bg-[#111827] text-white border-[#111827]'
                : toast.tone === 'error'
                  ? 'bg-red-600 text-white border-red-700'
                  : 'bg-white text-[#111827] border-[#E5E7EB]'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DashboardApp />
    </ErrorBoundary>
  );
}
