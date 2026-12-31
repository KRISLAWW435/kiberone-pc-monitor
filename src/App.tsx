/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Cpu,
  Laptop,
  Lock,
  Menu,
  Monitor,
  Plus,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  DEFAULT_MANUAL_CHECK,
  HEALTH_LABELS,
  LOCATION_LABELS,
  type ActivityLogRecord,
  type AgentCommandRecord,
  type ChassisType,
  type CommandType,
  type DiagnosticSnapshot,
  type HealthStatus,
  type LaptopRecord,
  type LauncherConfig,
  type LocationKey,
  type PendingAgentReport,
  type PersonalDeviceRecord,
  type PowerTier,
  type SchoolLocation,
  type SchoolSettings,
  type SoftwareProfile,
  type UsageStatus,
} from './types';
import {
  evaluateHealthAndAdvice,
  exportLaptopsCsv,
  getDemoSeedData,
  getNextLaptopCode,
  type ParsedReportResult,
} from './lib/diagnostics';
import { getLaptopPowerScore } from './lib/powerAndSoftware';
import { createDefaultPersonalDevices } from './lib/personalDevices';
import {
  createDefaultLocations,
  isMobileDevice,
  loadLocalState,
  saveLocalState,
  supportsDirectoryPicker,
  type PersistedState,
  type SyncActivityEntry,
} from './lib/storage';
import {
  HEALTH_WEIGHT,
  LAST_CLEANUP_KEY,
  OVERRIDE_MIGRATION_KEY,
  loadIgnoredReportIds,
  makeId,
  mergeIncomingActivity,
  readHashLaptopId,
  reconcileLaptopDiagnostics,
  toLocalDateKey,
  type NavSection,
  type SortOption,
  type ToastState,
} from './lib/syncHelpers';
import { useFolderSync } from './hooks/useFolderSync';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HoverTooltip } from './components/HoverTooltip';
import { AppSidebar, type NavItemConfig } from './components/AppSidebar';
import { LaptopsCatalogView } from './components/LaptopsCatalogView';
import { LaptopDetailPage } from './components/LaptopDetailPage';
import { LauncherView } from './components/LauncherView';
import { MonitoringView } from './components/MonitoringView';
import { UploadAgentView } from './components/UploadAgentView';
import { ActivityView } from './components/ActivityView';
import { MyPcView } from './components/MyPcView';
import { TrashView } from './components/TrashView';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './lib/firebase';
import {
  RETENTION_DAYS,
  countLocalMigratableData,
  createCommandDoc,
  createReportDoc,
  deleteCommandDoc,
  deleteLaptopDoc,
  deleteSoftwareProfileDoc,
  fetchLaptopReports,
  migrateLocalStateToFirestore,
  pruneOldCloudRecords,
  subscribeToSchoolCollections,
  updateCommandStatusDoc,
  upsertActivityLogDoc,
  upsertLaptopDoc,
  upsertLocationDoc,
  upsertSettingsDoc,
  upsertSoftwareProfileDoc,
  type CloudKnownIds,
} from './lib/firestoreSync';
import { AccountHeaderMenu, CloudMigrationModal } from './components/CloudSyncControls';
import { NotificationsBell } from './components/NotificationsBell';
import { AddLaptopModal } from './components/AddLaptopModal';

// Core types and sync/diagnostics helpers live in src/lib/syncHelpers.ts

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
  const [revision, setRevision] = useState<number>(initialState.revision || 0);
  const [deletedLaptopIds, setDeletedLaptopIds] = useState<string[]>(() => initialState.deletedLaptopIds || []);
  const [customSoftwareProfiles, setCustomSoftwareProfiles] = useState<SoftwareProfile[]>(
    () => initialState.customSoftwareProfiles || [],
  );
  const [personalDevices, setPersonalDevices] = useState<PersonalDeviceRecord[]>(
    () => initialState.personalDevices ?? createDefaultPersonalDevices(),
  );

  const [selectedLaptopId, setSelectedLaptopId] = useState<string | null>(() => readHashLaptopId());
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [ignoredReportIds, setIgnoredReportIds] = useState<string[]>(() => loadIgnoredReportIds());
  const ignoredReportIdsRef = useRef<string[]>(ignoredReportIds);
  ignoredReportIdsRef.current = ignoredReportIds;

  // Live screen monitoring toggle & cloud sync refs
  const [autoRefreshScreens, setAutoRefreshScreens] = useState(true);
  const lastActivityPushSigRef = useRef<Record<string, string>>({});
  const cloudActivityIdsRef = useRef<Set<string>>(new Set());
  const cloudLaptopIdsRef = useRef<Set<string>>(new Set());

  // Activity filter state
  const [activityLaptopFilter, setActivityLaptopFilter] = useState<string>('all');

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

  const lastThrottledNotifyRef = useRef<Record<string, number>>({});
  const notifyThrottled = useCallback(
    (key: string, message: string, tone: 'info' | 'success' | 'error' = 'error', cooldownMs = 120000) => {
      const now = Date.now();
      const prev = lastThrottledNotifyRef.current[key] || 0;
      if (now - prev < cooldownMs) return;
      lastThrottledNotifyRef.current[key] = now;
      notify(message, tone);
    },
    [notify],
  );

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
      revision,
      deletedLaptopIds,
      customSoftwareProfiles,
      personalDevices,
    }),
    [
      locations,
      laptops,
      commands,
      activityLogs,
      snapshots,
      settings,
      syncFolderPath,
      updatedAtIso,
      revision,
      deletedLaptopIds,
      customSoftwareProfiles,
      personalDevices,
    ],
  );

  const currentStateRef = useRef<PersistedState>(currentPersistedState);
  currentStateRef.current = currentPersistedState;

  // Persist to localStorage automatically
  useEffect(() => {
    const res = saveLocalState(currentPersistedState);
    if (!res.ok) {
      notifyThrottled(
        'local_save',
        res.quotaExceeded
          ? 'Память браузера заполнена — удалите лишние фото ноутбуков или сохраняйте базу в папку Диска.'
          : 'Не удалось сохранить изменения в памяти браузера.',
        'error',
      );
    }
  }, [currentPersistedState, notifyThrottled]);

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
    setRevision((r) => r + 1);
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

  const {
    syncingAgent,
    connectedFolderName,
    folderPermissionNeeded,
    lastSyncAtIso,
    liveScreens,
    syncingScreens,
    lastScreenPollAtIso,
    syncingActivity,
    markSkipNextFolderSave,
    markCommandRelayed,
    syncFolder,
    refreshScreens,
    refreshActivity,
    handleConnectFolder,
    handleDisconnectFolder,
    handleSaveDbToFolder,
    handleSaveLauncherConfigToFolder,
    removeHostFilesFromFolder,
    removeCommandsFromSyncFolder,
    writeQueuedCommandToFolder,
  } = useFolderSync({
    section,
    autoRefreshScreens,
    currentPersistedState,
    currentStateRef,
    ignoredReportIdsRef,
    setIgnoredReportIds,
    cloudHydratedRef,
    cloudLaptopIdsRef,
    commands,
    setDeletedLaptopIds,
    setLocations,
    setLaptops,
    setCommands,
    setActivityLogs,
    setSnapshots,
    setSettings,
    setSyncFolderPath,
    setUpdatedAtIso,
    setRevision,
    touchUpdatedAt,
    buildRecordFromParsed,
    pushLinkedActivityLogs,
    notify,
    notifyThrottled,
  });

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
          markSkipNextFolderSave();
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
      onSoftwareProfiles: (cloudProfiles) => {
        if (cloudProfiles.length > 0) {
          setCustomSoftwareProfiles((prev) => {
            const byId = new Map<string, SoftwareProfile>();
            for (const p of prev) byId.set(p.id, p);
            for (const cp of cloudProfiles) byId.set(cp.id, cp);
            return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
          });
        }
      },
      onLaptops: (cloudLaps) => {
        const prevCloudIds = cloudLaptopIdsRef.current;
        const nextLapIds = new Set(cloudLaps.map((l) => l.id));
        const removedFromCloud: string[] = [];
        prevCloudIds.forEach((id) => {
          if (!nextLapIds.has(id)) removedFromCloud.push(id);
        });
        if (removedFromCloud.length > 0) {
          setDeletedLaptopIds((prev) => Array.from(new Set([...prev, ...removedFromCloud])).slice(-500));
        }
        cloudLaptopIdsRef.current = nextLapIds;
        setCloudKnownIds((prev) => ({
          ...prev,
          hydrated: true,
          laptops: nextLapIds,
        }));
        if (cloudLaps.length > 0 || cloudHydratedRef.current.laptops) {
          cloudHydratedRef.current.laptops = true;
          markSkipNextFolderSave();
          setLaptops((prev) => {
            const localById = new Map(prev.map((l) => [l.id, l]));
            const merged: LaptopRecord[] = cloudLaps.map((cl) => {
              const local = localById.get(cl.id);
              return {
                ...cl,
                customPhotos: local?.customPhotos,
                launcherConfig: local?.launcherConfig,
              };
            });
            // Keep local-only laptops that were never in the cloud snapshot yet
            for (const local of prev) {
              if (!nextLapIds.has(local.id) && !prevCloudIds.has(local.id)) {
                merged.push(local);
              }
            }
            return merged.sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true }));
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
          markSkipNextFolderSave();
          setCommands(cloudCmds);
        }
      },
      onActivityLogs: (cloudLogs) => {
        const prevCloudIds = cloudActivityIdsRef.current;
        const nextIds = new Set(cloudLogs.map((a) => a.id));
        cloudActivityIdsRef.current = nextIds;
        setCloudKnownIds((prev) => ({
          ...prev,
          hydrated: true,
          activityLogs: nextIds,
        }));
        if (cloudLogs.length > 0 || cloudHydratedRef.current.activityLogs) {
          cloudHydratedRef.current.activityLogs = true;
          markSkipNextFolderSave();
          setActivityLogs((prev) => {
            const unsyncedLocal = prev.filter(
              (row) => !nextIds.has(row.id) && !prevCloudIds.has(row.id),
            );
            if (unsyncedLocal.length === 0) return cloudLogs;
            return [...cloudLogs, ...unsyncedLocal].sort((a, b) => {
              const aKey = a.startedAtIso || `${a.date}T00:00:00`;
              const bKey = b.startedAtIso || `${b.date}T00:00:00`;
              return bKey.localeCompare(aKey);
            });
          });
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
          markSkipNextFolderSave();
          setSettings((prev) => ({
            ...cloudSettings,
            launcher: cloudSettings.launcher ?? prev.launcher,
          }));
        }
      },
      onError: () => {
        setCloudStatus('error');
      },
    });

    return () => {
      unsubscribe();
      cloudLaptopIdsRef.current = new Set();
      cloudActivityIdsRef.current = new Set();
    };
  }, [authReady, activeUid, activeEmail, markSkipNextFolderSave]);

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

  // Automatic 15-day retention cleanup (runs at most once per local calendar day)
  const cleanupInFlightRef = useRef(false);
  useEffect(() => {
    if (!authReady || !activeUid || !cloudKnownIds.hydrated || cleanupInFlightRef.current) return;
    const todayStr = toLocalDateKey(new Date());
    try {
      if (localStorage.getItem(LAST_CLEANUP_KEY) === todayStr) return;
    } catch {
      return;
    }

    const lapIds = Array.from(cloudKnownIds.laptops);
    if (lapIds.length === 0) return;

    const cutoffDate = toLocalDateKey(new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000));
    setActivityLogs((prev) => {
      const kept = prev.filter((row) => !row.date || row.date >= cutoffDate);
      return kept.length === prev.length ? prev : kept;
    });

    cleanupInFlightRef.current = true;
    pruneOldCloudRecords(activeUid, activeEmail, lapIds)
      .then((res) => {
        try {
          localStorage.setItem(LAST_CLEANUP_KEY, todayStr);
        } catch {
          // Ignore storage quota errors
        }
        if (res.deletedActivity > 0 || res.deletedReports > 0) {
          const parts: string[] = [];
          if (res.deletedActivity > 0) parts.push(`активность: ${res.deletedActivity}`);
          if (res.deletedReports > 0) parts.push(`отчёты: ${res.deletedReports}`);
          notify(`Автоочистка (старше ${RETENTION_DAYS} дней) — удалено (${parts.join(', ')})`, 'info');
        }
      })
      .catch(() => {
        // Retry on next load
      })
      .finally(() => {
        cleanupInFlightRef.current = false;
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

  const handleSaveCustomProfile = async (profile: SoftwareProfile) => {
    setCustomSoftwareProfiles((prev) => {
      const next = prev.filter((p) => p.id !== profile.id);
      next.push(profile);
      return next.sort((a, b) => a.name.localeCompare(b.name, 'ru')).slice(0, 40);
    });
    touchUpdatedAt();
    if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
      upsertSoftwareProfileDoc(profile, auth.currentUser.uid).catch((err) => {
        console.warn('Could not sync software profile to Firestore:', err);
      });
    }
    notify(`Профиль «${profile.name}» сохранён`, 'success');
  };

  const handleDeleteCustomProfile = async (profileId: string) => {
    setCustomSoftwareProfiles((prev) => prev.filter((p) => p.id !== profileId));
    touchUpdatedAt();
    if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
      deleteSoftwareProfileDoc(profileId).catch((err) => {
        console.warn('Could not delete software profile from Firestore:', err);
      });
    }
    notify('Профиль программы удалён', 'info');
  };

  const handleSavePersonalDevice = (device: PersonalDeviceRecord) => {
    setPersonalDevices((prev) => {
      const idx = prev.findIndex((d) => d.id === device.id);
      if (idx === -1) return [...prev, device];
      const next = [...prev];
      next[idx] = device;
      return next;
    });
    touchUpdatedAt();
  };

  const handleDeletePersonalDevice = (deviceId: string) => {
    setPersonalDevices((prev) => prev.filter((d) => d.id !== deviceId));
    touchUpdatedAt();
  };

  const handleImportPersonalDevices = (incoming: PersonalDeviceRecord[]): number => {
    if (!Array.isArray(incoming) || incoming.length === 0) return 0;
    const normalized: PersonalDeviceRecord[] = incoming
      .filter((item) => item && typeof item === 'object')
      .slice(0, 50)
      .map((raw, idx) => ({
        id:
          typeof raw.id === 'string' && raw.id.trim()
            ? raw.id.trim().slice(0, 80)
            : `personal_imp_${Date.now().toString(36)}_${idx}`,
        name: String(raw.name || raw.computerName || `Устройство ${idx + 1}`).slice(0, 100),
        ownerRole:
          raw.ownerRole === 'mine' || raw.ownerRole === 'manager' || raw.ownerRole === 'staff'
            ? raw.ownerRole
            : 'mine',
        deviceType: raw.deviceType === 'laptop' ? 'laptop' : 'desktop',
        status: raw.status === 'active' ? 'active' : 'reserve',
        computerName: raw.computerName ? String(raw.computerName).slice(0, 80) : '',
        model: raw.model ? String(raw.model).slice(0, 140) : '',
        os: raw.os ? String(raw.os).slice(0, 140) : '',
        cpu: String(raw.cpu || '').slice(0, 160),
        gpu: String(raw.gpu || '').slice(0, 180),
        ramGb: Math.max(0, Number(raw.ramGb) || 0),
        ssdTotalGb: Math.max(0, Number(raw.ssdTotalGb) || 0),
        ssdFreeGb: Math.max(0, Number(raw.ssdFreeGb) || 0),
        ssdHealth: String(raw.ssdHealth || 'Healthy').slice(0, 60),
        startupCount: Math.max(0, Math.round(Number(raw.startupCount) || 0)),
        startupNames: Array.isArray(raw.startupNames)
          ? raw.startupNames.slice(0, 30).map((s) => String(s).slice(0, 100))
          : undefined,
        defenderEnabled:
          typeof raw.defenderEnabled === 'boolean' ? raw.defenderEnabled : null,
        defenderAgeDays:
          typeof raw.defenderAgeDays === 'number' ? raw.defenderAgeDays : null,
        criticalErrorsCount: Math.max(0, Math.round(Number(raw.criticalErrorsCount) || 0)),
        criticalErrorsSummary: raw.criticalErrorsSummary
          ? String(raw.criticalErrorsSummary).slice(0, 300)
          : undefined,
        errorHighlights: Array.isArray(raw.errorHighlights)
          ? raw.errorHighlights.slice(0, 20).map((s) => String(s).slice(0, 240))
          : undefined,
        batteryPresent: Boolean(raw.batteryPresent ?? raw.deviceType === 'laptop'),
        batteryWearPct:
          typeof raw.batteryWearPct === 'number' ? raw.batteryWearPct : undefined,
        batteryRuntimeMin:
          typeof raw.batteryRuntimeMin === 'number' ? raw.batteryRuntimeMin : undefined,
        batteryDead: typeof raw.batteryDead === 'boolean' ? raw.batteryDead : undefined,
        notes: raw.notes ? String(raw.notes).slice(0, 500) : '',
        updatedAtIso:
          typeof raw.updatedAtIso === 'string' && raw.updatedAtIso
            ? raw.updatedAtIso.slice(0, 40)
            : new Date().toISOString(),
      }));

    if (normalized.length === 0) return 0;

    setPersonalDevices((prev) => {
      const next = [...prev];
      for (const item of normalized) {
        const hostUpper = (item.computerName || '').trim().toUpperCase();
        const matchIdx = next.findIndex(
          (d) =>
            d.id === item.id ||
            (hostUpper && (d.computerName || '').trim().toUpperCase() === hostUpper),
        );
        if (matchIdx >= 0) {
          next[matchIdx] = { ...item, id: next[matchIdx].id };
        } else {
          next.push(item);
        }
      }
      return next;
    });
    touchUpdatedAt();
    return normalized.length;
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
    const target = laptops.find((l) => l.id === laptopId);
    setDeletedLaptopIds((prev) => Array.from(new Set([...prev, laptopId])).slice(-500));
    setLaptops((prev) => prev.filter((l) => l.id !== laptopId));
    setSnapshots((prev) => {
      const next = { ...prev };
      delete next[laptopId];
      return next;
    });
    setActivityLogs((prev) => prev.filter((row) => row.laptopId !== laptopId));
    setCommands((prev) => prev.filter((cmd) => cmd.laptopId !== laptopId));
    if (selectedLaptopId === laptopId) closeLaptopPage();
    touchUpdatedAt();
    if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
      deleteLaptopDoc(laptopId, auth.currentUser.uid, auth.currentUser.email).catch((err) => reportCloudError(err));
    }
    if (target?.hostname) {
      void removeHostFilesFromFolder(target.hostname);
    }
    notify('Карточка и её история удалены навсегда', 'info');
  };

  const handleEmptyTrash = async () => {
    const trashedList = laptops.filter((l) => Boolean(l.deletedAtIso));
    const trashedIds = new Set(trashedList.map((l) => l.id));
    if (trashedIds.size > 0) {
      setDeletedLaptopIds((prev) => Array.from(new Set([...prev, ...Array.from(trashedIds)])).slice(-500));
    }
    setLaptops((prev) => prev.filter((l) => !l.deletedAtIso));
    setSnapshots((prev) => {
      const next = { ...prev };
      for (const id of trashedIds) delete next[id];
      return next;
    });
    setActivityLogs((prev) => prev.filter((row) => !trashedIds.has(row.laptopId)));
    setCommands((prev) => prev.filter((cmd) => !trashedIds.has(cmd.laptopId)));
    touchUpdatedAt();
    if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
      const uid = auth.currentUser.uid;
      const email = auth.currentUser.email;
      for (const id of trashedIds) {
        deleteLaptopDoc(id, uid, email).catch((err) => reportCloudError(err));
      }
    }
    for (const lap of trashedList) {
      if (lap.hostname) {
        void removeHostFilesFromFolder(lap.hostname);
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
    markCommandRelayed(cmdId);
    setCommands((prev) => [newCmd, ...prev].slice(0, 80));
    touchUpdatedAt();

    const isSignedInVerified = Boolean(auth.currentUser?.uid && auth.currentUser.emailVerified);
    const cloudCreatePromise = isSignedInVerified
      ? createCommandDoc(newCmd, auth.currentUser!.uid)
      : Promise.resolve();

    const written = await writeQueuedCommandToFolder(newCmd, LOCATION_LABELS[laptop.locationKey]);
    if (written) {
      setCommands((prev) =>
        prev.map((c) =>
          c.id === cmdId && c.status === 'queued'
            ? { ...c, status: 'sent', resultMessage: c.resultMessage || 'Передано в папку KIBERone_Sync' }
            : c,
        ),
      );
      if (isSignedInVerified) {
        cloudCreatePromise
          .then(() => updateCommandStatusDoc(cmdId, 'sent', 'Передано в папку KIBERone_Sync'))
          .catch((err) => reportCloudError(err));
      }
    } else {
      cloudCreatePromise.catch((err) => reportCloudError(err));
    }
  };

  const handleBulkUpdateLaptops = async (
    laptopIds: string[],
    patch: Partial<LaptopRecord>,
    customMessage?: string,
  ) => {
    const idSet = new Set(laptopIds);
    if (idSet.size === 0) return;

    const updatedTargets: LaptopRecord[] = [];
    setLaptops((prev) =>
      prev
        .map((l) => {
          if (!idSet.has(l.id)) return l;
          const next = { ...l, ...patch };
          updatedTargets.push(next);
          return next;
        })
        .sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true })),
    );
    touchUpdatedAt();

    const hasCloudFields = Object.keys(patch).some(
      (k) => k !== 'customPhotos' && k !== 'launcherConfig',
    );
    if (hasCloudFields && auth.currentUser?.uid && auth.currentUser.emailVerified) {
      const uid = auth.currentUser.uid;
      const targetsToSync =
        updatedTargets.length > 0
          ? updatedTargets
          : currentStateRef.current.laptops
              .filter((l) => idSet.has(l.id))
              .map((l) => ({ ...l, ...patch }));
      Promise.all(targetsToSync.map((t) => upsertLaptopDoc(t, uid))).catch((err) =>
        reportCloudError(err),
      );
    }

    notify(customMessage || `Обновлено карточек: ${idSet.size}`, 'success');
  };

  const handleBulkQueueCommand = async (laptopIds: string[], commandType: CommandType) => {
    const idSet = new Set(laptopIds);
    const selected = activeLaptops.filter((l) => idSet.has(l.id));
    if (selected.length === 0) return;

    const targets = selected.filter((l) => Boolean(l.hostname?.trim()));
    const skippedCount = selected.length - targets.length;
    if (targets.length === 0) {
      notify('У выбранных ноутбуков не указано имя ПК (агент ещё не подключался)', 'error');
      return;
    }

    const nowIso = new Date().toISOString();
    const uid = auth.currentUser?.uid || 'local';
    const isSignedInVerified = Boolean(auth.currentUser?.uid && auth.currentUser.emailVerified);

    const createdCmds: AgentCommandRecord[] = targets.map((lap) => {
      const cmdId = makeId('cmd');
      markCommandRelayed(cmdId);
      return {
        id: cmdId,
        ownerId: uid,
        laptopId: lap.id,
        laptopCode: lap.code,
        hostname: lap.hostname || 'UNKNOWN',
        commandType,
        status: 'queued',
        initiatedBy: 'coordinator',
        resultMessage: '',
        createdAtIso: nowIso,
      };
    });

    setCommands((prev) => [...createdCmds, ...prev].slice(0, 80));
    touchUpdatedAt();

    const cloudCreatePromises = isSignedInVerified
      ? createdCmds.map((cmd) =>
          createCommandDoc(cmd, auth.currentUser!.uid).catch((err) => {
            reportCloudError(err);
          }),
        )
      : [];

    const sentIds: string[] = [];
    for (let i = 0; i < createdCmds.length; i++) {
      const cmd = createdCmds[i];
      const lap = targets[i];
      const written = await writeQueuedCommandToFolder(cmd, LOCATION_LABELS[lap.locationKey], true);
      if (written) {
        sentIds.push(cmd.id);
      }
    }

    if (sentIds.length > 0) {
      const sentSet = new Set(sentIds);
      setCommands((prev) =>
        prev.map((c) =>
          sentSet.has(c.id) && c.status === 'queued'
            ? { ...c, status: 'sent', resultMessage: c.resultMessage || 'Передано в папку KIBERone_Sync' }
            : c,
        ),
      );
      if (isSignedInVerified) {
        Promise.all(cloudCreatePromises)
          .then(() =>
            Promise.all(
              sentIds.map((id) =>
                updateCommandStatusDoc(id, 'sent', 'Передано в папку KIBERone_Sync').catch((err) =>
                  reportCloudError(err),
                ),
              ),
            ),
          )
          .catch(() => {});
      }
    }

    const skippedSuffix = skippedCount > 0 ? ` (пропущено без имени ПК: ${skippedCount})` : '';
    if (sentIds.length > 0) {
      notify(
        `Команда отправлена в KIBERone_Sync для ${sentIds.length} ПК${skippedSuffix}`,
        'success',
      );
    } else {
      notify(
        `Команда поставлена в облачную очередь для ${createdCmds.length} ПК${skippedSuffix}`,
        'info',
      );
    }
  };

  const handleCancelCommand = async (commandId: string) => {
    setCommands((prev) => prev.filter((c) => c.id !== commandId));
    touchUpdatedAt();
    void removeCommandsFromSyncFolder([commandId]);
    if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
      deleteCommandDoc(commandId).catch((err) => reportCloudError(err));
    }
    notify('Команда отменена и удалена из очереди', 'info');
  };

  const handleClearCommands = async (opts: {
    laptopId?: string;
    mode: 'pending' | 'finished' | 'all';
  }) => {
    const toRemove = commands.filter((c) => {
      if (opts.laptopId && c.laptopId !== opts.laptopId) return false;
      const isPending = c.status === 'queued' || c.status === 'sent';
      if (opts.mode === 'pending') return isPending;
      if (opts.mode === 'finished') return !isPending;
      return true;
    });
    if (toRemove.length === 0) return;

    const removeSet = new Set(toRemove.map((c) => c.id));
    const pendingIds = toRemove
      .filter((c) => c.status === 'queued' || c.status === 'sent')
      .map((c) => c.id);

    setCommands((prev) => prev.filter((c) => !removeSet.has(c.id)));
    touchUpdatedAt();
    if (pendingIds.length > 0) {
      void removeCommandsFromSyncFolder(pendingIds);
    }
    if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
      Promise.all(toRemove.map((c) => deleteCommandDoc(c.id))).catch((err) =>
        reportCloudError(err),
      );
    }
    notify(`Очищено команд: ${toRemove.length}`, 'info');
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
    if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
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
          const scoreDiff = getLaptopPowerScore(b).total - getLaptopPowerScore(a).total;
          if (scoreDiff !== 0) return scoreDiff;
          if (b.ramGb !== a.ramGb) return b.ramGb - a.ramGb;
          return (b.ssdFreeGb || 0) - (a.ssdFreeGb || 0);
        }
        case 'power_asc': {
          const scoreDiff = getLaptopPowerScore(a).total - getLaptopPowerScore(b).total;
          if (scoreDiff !== 0) return scoreDiff;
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

  const onlineMonitoringCount = useMemo(() => {
    const now = Date.now();
    const onlineThresholdMs = 3 * 60 * 1000;
    const seenIds = new Set<string>();
    const matchedHosts = new Set<string>();

    for (const lap of activeLaptops) {
      const hostKey = (lap.hostname || '').trim().toUpperCase();
      const frame = (hostKey && liveScreens[hostKey]) || liveScreens[lap.code.toUpperCase()];
      if (frame) matchedHosts.add(frame.hostname.toUpperCase());
      const latestIso =
        frame?.capturedAtIso && (!lap.lastSeenAtIso || frame.capturedAtIso > lap.lastSeenAtIso)
          ? frame.capturedAtIso
          : lap.lastSeenAtIso || '';
      if (latestIso) {
        const ts = new Date(latestIso).getTime();
        if (!Number.isNaN(ts) && now - ts <= onlineThresholdMs) {
          seenIds.add(lap.id);
        }
      }
    }

    for (const frame of Object.values(liveScreens)) {
      const hostKey = frame.hostname.toUpperCase();
      if (matchedHosts.has(hostKey)) continue;
      const ts = new Date(frame.capturedAtIso).getTime();
      if (!Number.isNaN(ts) && now - ts <= onlineThresholdMs) {
        seenIds.add(`unreg_${hostKey}`);
      }
    }
    return seenIds.size;
  }, [activeLaptops, liveScreens]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const isMobile = isMobileDevice();
  const canConnectFolder = supportsDirectoryPicker();

  const navItems: NavItemConfig[] = [
    {
      id: 'laptops',
      label: 'Ноутбуки',
      icon: Laptop,
      hint: 'Весь парк, филиалы Победа и Монгора, индекс мощности 1–100, сравнение моделей и проверка под программы.',
    },
    {
      id: 'monitoring',
      label: 'Мониторинг',
      icon: Monitor,
      badge: onlineMonitoringCount || undefined,
      hint: 'Показывает, какие ноутбуки сейчас в сети, какая программа или сайт открыты у ученика и снимки экранов.',
    },
    ...(!isMobile
      ? [
          {
            id: 'launcher' as NavSection,
            label: 'Лаунчер',
            icon: Lock,
            hint: 'Лёгкий лаунчер урока: выбор разрешённых программ, папок и сайтов (с замочком по PIN-коду или режимом «Чистый стол») для всех браузеров сразу.',
          },
        ]
      : []),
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
      id: 'my_pc',
      label: 'Моё ПК',
      icon: Cpu,
      badge: personalDevices.length || undefined,
      hint: 'Проверка вашего ПК и ноутбука управляющей: скрипт запуска, характеристики, что плохо и что улучшить. Хранится отдельно от школьных ноутбуков.',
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
            : section === 'agent'
              ? 'Агент и отчёты'
              : section === 'activity'
                ? 'Аналитика активности'
                : section === 'my_pc'
                  ? 'Моё ПК'
                  : 'Корзина';

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col lg:flex-row">
      <AppSidebar
        navItems={navItems}
        section={section}
        mobileMenuOpen={mobileMenuOpen}
        onCloseMobileMenu={() => setMobileMenuOpen(false)}
        onSelectSection={(id) => {
          if (id !== 'laptops') closeLaptopPage();
          else if (section === 'laptops' && selectedLaptopId) closeLaptopPage();
          setSection(id);
        }}
        showMigrationButton={Boolean(authUser)}
        migrationTotal={localMigrationSummary.total}
        onOpenMigrate={() => setMigrateModalOpen(true)}
        connectedFolderName={connectedFolderName}
        folderPermissionNeeded={folderPermissionNeeded}
        lastSyncAtIso={lastSyncAtIso}
        syncingAgent={syncingAgent}
        isSignedIn={Boolean(authUser)}
        canConnectFolder={canConnectFolder}
        onSyncFolder={() => {
          void syncFolder();
        }}
        onConnectFolder={() => {
          void handleConnectFolder();
        }}
      />

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract */}
        <header className="h-16 bg-white border-b border-[#E5E7EB] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Открыть меню"
              className="lg:hidden p-2 -ml-1 rounded-xl text-[#475569] hover:text-[#111827] hover:bg-[#F3F4F6] transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <img
              src="./favicon.svg?v=2"
              alt="KIBERone"
              className="lg:hidden w-7 h-7 rounded-lg shrink-0 select-none"
              draggable={false}
            />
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
            {section !== 'agent' && section !== 'my_pc' && (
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
              onOpenLaptop={(id) => openLaptopPage(id)}
              onSave={handleSaveLaptop}
              onMoveToTrash={handleMoveToTrash}
              onQueueCommand={(lap, type) => handleQueueCommand(lap, type, 'coordinator')}
              onCancelCommand={handleCancelCommand}
              onClearCommands={handleClearCommands}
              onOpenActivity={(lapId) => {
                setActivityLaptopFilter(lapId);
                closeLaptopPage();
                setSection('activity');
              }}
              onNotify={notify}
            />
          ) : section === 'laptops' ? (
            <LaptopsCatalogView
              locations={locations}
              locationStats={locationStats}
              allActiveLaptops={activeLaptops}
              activeLaptopsCount={activeLaptops.length}
              filteredAndSortedLaptops={filteredAndSortedLaptops}
              settings={settings}
              customSoftwareProfiles={customSoftwareProfiles}
              onSaveCustomProfile={handleSaveCustomProfile}
              onDeleteCustomProfile={handleDeleteCustomProfile}
              onUpdateLocation={handleUpdateLocation}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              sortBy={sortBy}
              onSortByChange={setSortBy}
              locFilter={locFilter}
              onLocFilterChange={setLocFilter}
              healthFilter={healthFilter}
              onHealthFilterChange={setHealthFilter}
              usageFilter={usageFilter}
              onUsageFilterChange={setUsageFilter}
              powerFilter={powerFilter}
              onPowerFilterChange={setPowerFilter}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              onOpenLaptop={openLaptopPage}
              onSaveLaptop={handleSaveLaptop}
              onBulkUpdateLaptops={handleBulkUpdateLaptops}
              onBulkQueueCommand={handleBulkQueueCommand}
              onOpenAddModal={() => setAddModalOpen(true)}
              onOpenAgentSection={() => setSection('agent')}
              onLoadDemo={handleLoadDemo}
            />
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
              commands={commands}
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
              onOpenLaptop={(id) => openLaptopPage(id)}
              onCancelCommand={handleCancelCommand}
              onClearCommands={handleClearCommands}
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
                const code = getNextLaptopCode(
                  activeLaptops.map((l) => l.code),
                  locationKey === 'mongora' ? 'M' : 'P',
                );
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
                const { removedActivity, removedReports } = await removeHostFilesFromFolder(cleanHost);
                const extras: string[] = [];
                if (removedActivity) extras.push(`${cleanHost}.json`);
                if (removedReports > 0) extras.push(`отчётов: ${removedReports}`);
                notify(
                  extras.length > 0
                    ? `Удалены старые записи (${removedCount}) и с Диска (${extras.join(', ')})`
                    : `Удалены старые записи для ${cleanHost} (${removedCount})`,
                  'info',
                );
              }}
            />
          )}

          {section === 'my_pc' && (
            <MyPcView
              devices={personalDevices}
              schoolLaptops={activeLaptops}
              onSaveDevice={handleSavePersonalDevice}
              onImportDevices={handleImportPersonalDevices}
              onDeleteDevice={handleDeletePersonalDevice}
              onNotify={notify}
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
        <div className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-50 no-print flex justify-end pointer-events-none">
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
