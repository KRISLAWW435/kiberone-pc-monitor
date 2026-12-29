/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  FolderOpen,
  Laptop,
  LayoutGrid,
  List,
  MapPin,
  MonitorCheck,
  Plus,
  RefreshCw,
  Search,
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
  type LocationKey,
  type PendingAgentReport,
  type PowerTier,
  type SchoolLocation,
  type SchoolSettings,
  type UsageStatus,
} from './types';
import {
  computeCompatibility,
  evaluateHealthAndAdvice,
  exportLaptopsCsv,
  getDemoSeedData,
  type ParsedReportResult,
} from './lib/diagnostics';
import {
  createDefaultLocations,
  loadLocalState,
  pickSyncFolder,
  readSyncFolder,
  saveDbSnapshotToFolder,
  saveLocalState,
  supportsDirectoryPicker,
  writeCommandToFolder,
  type FolderHandleLike,
  type PersistedState,
} from './lib/storage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LaptopImage } from './components/LaptopImage';
import { LaptopDrawer } from './components/LaptopDrawer';
import { LocationsView } from './components/LocationsView';
import { UploadAgentView } from './components/UploadAgentView';
import { ActivityView } from './components/ActivityView';

type NavSection = 'laptops' | 'locations' | 'agent' | 'activity';

interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

const IGNORED_REPORTS_KEY = 'kiberone_ignored_reports_v1';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function loadIgnoredReportIds(): string[] {
  try {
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

function DashboardApp() {
  const initialState = useMemo(() => loadLocalState(), []);

  const [section, setSection] = useState<NavSection>('laptops');
  const [locations, setLocations] = useState<SchoolLocation[]>(
    initialState.locations.length === 2 ? initialState.locations : createDefaultLocations(),
  );
  const [laptops, setLaptops] = useState<LaptopRecord[]>(() =>
    [...initialState.laptops].sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true })),
  );
  const [commands, setCommands] = useState<AgentCommandRecord[]>(initialState.commands);
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>(initialState.activityLogs);
  const [snapshots, setSnapshots] = useState<Record<string, DiagnosticSnapshot[]>>(initialState.snapshots);
  const [settings, setSettings] = useState<SchoolSettings>(initialState.settings);
  const [syncFolderPath, setSyncFolderPath] = useState<string>(initialState.syncFolderPath);
  const [updatedAtIso, setUpdatedAtIso] = useState<string>(initialState.updatedAtIso);

  const [selectedLaptopId, setSelectedLaptopId] = useState<string | null>(null);
  const [pendingReports, setPendingReports] = useState<PendingAgentReport[]>([]);
  const [ignoredReportIds, setIgnoredReportIds] = useState<string[]>(() => loadIgnoredReportIds());
  const [syncingAgent, setSyncingAgent] = useState(false);

  const folderHandleRef = useRef<FolderHandleLike | null>(null);
  const [connectedFolderName, setConnectedFolderName] = useState('');
  const [lastSyncAtIso, setLastSyncAtIso] = useState('');
  const skipNextFolderSaveRef = useRef(false);

  // Filters on main view
  const [searchQuery, setSearchQuery] = useState('');
  const [locFilter, setLocFilter] = useState<'all' | LocationKey>('all');
  const [healthFilter, setHealthFilter] = useState<'all' | HealthStatus>('all');
  const [usageFilter, setUsageFilter] = useState<'all' | UsageStatus>('all');
  const [powerFilter, setPowerFilter] = useState<'all' | PowerTier>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3800);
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

  // Persist to localStorage automatically on every change
  useEffect(() => {
    saveLocalState(currentPersistedState);
  }, [currentPersistedState]);

  // Debounced auto-save of kiberone_db.json into connected Google Drive / Yandex.Disk folder
  useEffect(() => {
    const handle = folderHandleRef.current;
    if (!handle) return;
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
  }, [currentPersistedState]);

  const touchUpdatedAt = useCallback(() => {
    setUpdatedAtIso(new Date().toISOString());
  }, []);

  const markReportProcessed = useCallback((reportId: string) => {
    setPendingReports((prev) => prev.filter((r) => r.id !== reportId));
    setIgnoredReportIds((prev) => {
      if (prev.includes(reportId)) return prev;
      const next = [...prev, reportId].slice(-300);
      saveIgnoredReportIds(next);
      return next;
    });
  }, []);

  const syncFolder = useCallback(
    async (overrideHandle?: FolderHandleLike) => {
      const handle = overrideHandle || folderHandleRef.current;
      if (!handle) {
        notify('Сначала подключите общую папку Google Диска или Яндекс.Диска.', 'info');
        return;
      }

      setSyncingAgent(true);
      try {
        const result = await readSyncFolder(handle);
        const nowIso = new Date().toISOString();
        setLastSyncAtIso(nowIso);

        let mergedAny = false;

        // 1) Load newer remote kiberone_db.json if it exists
        if (result.remoteDb && result.remoteDb.updatedAtIso > updatedAtIso) {
          skipNextFolderSaveRef.current = true;
          const rdb = result.remoteDb;
          setLocations(
            Array.isArray(rdb.locations) && rdb.locations.length === 2 ? rdb.locations : createDefaultLocations(),
          );
          setLaptops(
            [...rdb.laptops].sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true })),
          );
          if (Array.isArray(rdb.commands)) setCommands(rdb.commands);
          if (Array.isArray(rdb.activityLogs)) setActivityLogs(rdb.activityLogs);
          if (rdb.snapshots && typeof rdb.snapshots === 'object') setSnapshots(rdb.snapshots);
          if (rdb.settings) setSettings(rdb.settings);
          if (rdb.syncFolderPath) setSyncFolderPath(rdb.syncFolderPath);
          setUpdatedAtIso(rdb.updatedAtIso);
          mergedAny = true;
        }

        // 2) Apply executed command results from command_results/
        let updatedCmdCount = 0;
        if (result.commandResults.length > 0) {
          setCommands((prev) =>
            prev.map((cmd) => {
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
            }),
          );
          // Remove processed result files so they don't pile up
          try {
            const resDir = await handle.getDirectoryHandle('command_results', { create: true });
            for (const r of result.commandResults) {
              await resDir.removeEntry(r.sourceFileName).catch(() => {});
            }
          } catch {
            // Ignore cleanup errors
          }
          if (updatedCmdCount > 0) touchUpdatedAt();
        }

        // 3) Check incoming reports from reports/
        const freshReports = result.incomingReports.filter((r) => !ignoredReportIds.includes(r.id));
        setPendingReports(freshReports);

        // Soft-update heartbeat / RustDesk ID for known laptops whose report is newer
        let updatedHeartbeats = 0;
        if (freshReports.length > 0) {
          setLaptops((prev) =>
            prev.map((lap) => {
              if (!lap.hostname) return lap;
              const match = freshReports.find(
                (r) => r.hostname.toUpperCase() === lap.hostname.toUpperCase(),
              );
              if (!match) return lap;
              if (lap.lastSeenAtIso && match.receivedAtIso <= lap.lastSeenAtIso) return lap;
              updatedHeartbeats++;
              return {
                ...lap,
                agentConnected: true,
                lastSeenAtIso: match.receivedAtIso,
                powerOnline: match.powerOnline,
                rustdeskId: lap.rustdeskId || match.rustdeskId || '',
              };
            }),
          );
        }

        if (freshReports.length > 0 || updatedCmdCount > 0 || mergedAny || updatedHeartbeats > 0) {
          const parts: string[] = [];
          if (mergedAny) parts.push('база обновлена из папки');
          if (freshReports.length > 0) parts.push(`новых отчётов: ${freshReports.length}`);
          if (updatedCmdCount > 0) parts.push(`ответов команд: ${updatedCmdCount}`);
          notify(`Синхронизация завершена: ${parts.join(', ')}`, 'success');
        } else {
          notify('Папка проверена — новых отчётов и изменений пока нет', 'info');
        }
      } catch {
        notify('Не удалось прочитать папку. Проверьте доступ к Google Диску и повторите.', 'error');
      } finally {
        setSyncingAgent(false);
      }
    },
    [ignoredReportIds, notify, touchUpdatedAt, updatedAtIso],
  );

  const handleConnectFolder = async () => {
    if (!supportsDirectoryPicker()) {
      notify('Выбор папки работает в Chrome и Edge. В других браузерах перетаскивайте файлы вручную.', 'info');
      return;
    }
    try {
      const handle = await pickSyncFolder();
      folderHandleRef.current = handle;
      setConnectedFolderName(handle.name);
      await syncFolder(handle);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      notify('Не удалось открыть папку синхронизации.', 'error');
    }
  };

  const handleSaveDbToFolder = async () => {
    const handle = folderHandleRef.current;
    if (!handle) {
      notify('Сначала подключите общую папку.', 'info');
      return;
    }
    try {
      await saveDbSnapshotToFolder(handle, currentPersistedState);
      setLastSyncAtIso(new Date().toISOString());
      notify('База сохранена в файл kiberone_db.json', 'success');
    } catch {
      notify('Ошибка записи в папку. Проверьте права доступа.', 'error');
    }
  };

  const handleUpdateLocation = async (
    loc: SchoolLocation,
    updates: { name: string; address: string; description: string },
  ) => {
    setLocations((prev) =>
      prev.map((l) =>
        l.id === loc.id
          ? {
              ...l,
              name: updates.name.slice(0, 64),
              address: updates.address.slice(0, 200),
              description: updates.description.slice(0, 400),
            }
          : l,
      ),
    );
    touchUpdatedAt();
    notify('Описание локации обновлено', 'success');
  };

  const handleSaveLaptop = async (laptopId: string, patch: Partial<LaptopRecord>) => {
    setLaptops((prev) =>
      prev
        .map((l) => (l.id === laptopId ? { ...l, ...patch } : l))
        .sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true })),
    );
    touchUpdatedAt();
  };

  const handleDeleteLaptop = async (laptopId: string) => {
    setLaptops((prev) => prev.filter((l) => l.id !== laptopId));
    setSnapshots((prev) => {
      const next = { ...prev };
      delete next[laptopId];
      return next;
    });
    setSelectedLaptopId(null);
    touchUpdatedAt();
    notify('Ноутбук удалён из базы', 'info');
  };

  const handleQueueCommand = async (
    laptop: LaptopRecord,
    commandType: CommandType,
    initiatedBy: 'coordinator' | 'auto_rule' = 'coordinator',
  ) => {
    const cmdId = makeId('cmd');
    const newCmd: AgentCommandRecord = {
      id: cmdId,
      ownerId: 'local',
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

    if (folderHandleRef.current) {
      try {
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
    rustdeskId: string;
    source: 'upload' | 'agent';
    activity?: PendingAgentReport['activity'];
    pendingReportId?: string;
  }) => {
    const {
      parsed,
      locationKey,
      usageStatus,
      code,
      existingLaptopId,
      identifyingMarks,
      rustdeskId,
      source,
      activity,
      pendingReportId,
    } = params;
    const existing = existingLaptopId ? laptops.find((l) => l.id === existingLaptopId) : undefined;
    const manualCheck = existing?.manualCheck || DEFAULT_MANUAL_CHECK;

    const evalRes = evaluateHealthAndAdvice(
      {
        ramGb: parsed.ramGb,
        ssdFreeGb: parsed.ssdFreeGb,
        batteryWearPct: parsed.batteryWearPct,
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
      },
      settings,
    );

    const nowIso = new Date().toISOString();
    const laptopId = existing?.id || makeId('lap');
    const nextRecord: LaptopRecord = {
      id: laptopId,
      ownerId: 'local',
      code: code.slice(0, 24),
      locationKey,
      usageStatus,
      hostname: parsed.hostname,
      rustdeskId: rustdeskId || existing?.rustdeskId || '',
      chassisType: existing?.chassisType || parsed.chassisType,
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
      powerOnline: parsed.powerOnline,
      powerTier: evalRes.powerTier,
      healthStatus: existing?.manualOverrideReason ? existing.healthStatus : evalRes.autoHealthStatus,
      autoHealthStatus: evalRes.autoHealthStatus,
      manualOverrideReason: existing?.manualOverrideReason || '',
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

    setLaptops((prev) => {
      const rest = prev.filter((l) => l.id !== laptopId);
      return [...rest, nextRecord].sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true }));
    });

    const newSnapshot: DiagnosticSnapshot = {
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
    setSnapshots((prev) => ({
      ...prev,
      [laptopId]: [newSnapshot, ...(prev[laptopId] || [])].slice(0, 15),
    }));

    if (activity && activity.length > 0) {
      const newActs: ActivityLogRecord[] = activity.slice(0, 6).map((a) => ({
        id: makeId('act'),
        ownerId: 'local',
        laptopId,
        laptopCode: code,
        locationKey,
        date: a.date || nowIso.slice(0, 10),
        appName: a.appName.slice(0, 100),
        category: (['study', 'browser', 'game', 'system'].includes(a.category)
          ? a.category
          : 'system') as ActivityLogRecord['category'],
        minutes: Math.max(0, Math.min(1440, Math.round(a.minutes))),
      }));
      setActivityLogs((prev) => [...newActs, ...prev].slice(0, 200));
    }

    if (pendingReportId) {
      markReportProcessed(pendingReportId);
    }

    // Safe auto-remediation rules
    if (
      settings.autoCleanTemp &&
      parsed.ssdFreeGb > 0 &&
      parsed.ssdFreeGb < settings.diskWarnGb &&
      parsed.hostname
    ) {
      await handleQueueCommand(nextRecord, 'clean_temp', 'auto_rule');
    }
    if (
      settings.autoDefenderScan &&
      parsed.defenderStatus === 'Defender выключен' &&
      parsed.hostname
    ) {
      await handleQueueCommand(nextRecord, 'defender_quick_scan', 'auto_rule');
    }

    touchUpdatedAt();
    setSelectedLaptopId(laptopId);
    setSection('laptops');
    notify(existing ? `Ноутбук ${code} обновлён` : `Ноутбук ${code} добавлен`, 'success');
  };

  const handleCreateManual = async (params: {
    code: string;
    locationKey: LocationKey;
    usageStatus: UsageStatus;
    model: string;
    chassisType: ChassisType;
    identifyingMarks: string;
    rustdeskId: string;
  }) => {
    const laptopId = makeId('lap');
    const newLap: LaptopRecord = {
      id: laptopId,
      ownerId: 'local',
      code: params.code,
      locationKey: params.locationKey,
      usageStatus: params.usageStatus,
      hostname: '',
      rustdeskId: params.rustdeskId,
      chassisType: params.chassisType,
      identifyingMarks: params.identifyingMarks,
      model: params.model,
      os: '',
      cpu: '',
      gpu: '',
      ramGb: 0,
      diskTotalGb: 0,
      ssdFreeGb: 0,
      batteryWearPct: 0,
      batteryCycles: 0,
      powerOnline: true,
      powerTier: 'medium',
      healthStatus: 'green',
      autoHealthStatus: 'green',
      manualOverrideReason: '',
      summaryShort: 'Карточка создана вручную — загрузите отчёт или подключите агент для полной диагностики.',
      summaryMaster: 'Нет данных телеметрии.',
      upgradeAdvice: 'Загрузите диагностический отчёт для оценки апгрейда.',
      defenderStatus: 'Не проверено',
      unsecuredAccount: false,
      smartWarning: false,
      criticalErrorsCount: 0,
      flags: [],
      actionsForCoord: ['Запустить скрипт диагностики или установить агент.'],
      actionsForMaster: [],
      installedGames: [],
      startupItems: [],
      compatibility: computeCompatibility(8, '', '', 50),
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
    setSelectedLaptopId(laptopId);
    setSection('laptops');
    notify(`Карточка ${params.code} создана`, 'success');
  };

  const handleUpdateSettings = async (updates: Partial<SchoolSettings>) => {
    setSettings((prev) => ({ ...prev, ...updates }));
    touchUpdatedAt();
    notify('Настройки сохранены', 'success');
  };

  const handleLoadDemo = async () => {
    const seed = getDemoSeedData('local');
    const codeToId = new Map<string, string>();
    const newLaptops: LaptopRecord[] = [];
    let added = 0;

    for (const lap of seed.laptops) {
      const existing = laptops.find((l) => l.code.toUpperCase() === lap.code.toUpperCase());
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
        .map((act) => {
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
            category: act.category,
            minutes: act.minutes,
          };
        })
        .filter((x): x is ActivityLogRecord => Boolean(x));

      setLaptops((prev) =>
        [...prev, ...newLaptops].sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true })),
      );
      setActivityLogs((prev) => [...newActs, ...prev].slice(0, 200));
      touchUpdatedAt();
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
          rustdeskId: String(raw.rustdeskId || '').slice(0, 40),
          chassisType: (['dark_office', 'silver_ultrabook', 'black_gaming', 'light_compact'].includes(raw.chassisType)
            ? raw.chassisType
            : 'dark_office') as ChassisType,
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
              : computeCompatibility(8, '', '', 50),
          manualCheck: raw.manualCheck && typeof raw.manualCheck === 'object' ? raw.manualCheck : DEFAULT_MANUAL_CHECK,
          rawReportSnippet: String(raw.rawReportSnippet || '').slice(0, 12000),
          agentConnected: Boolean(raw.agentConnected),
          lastSeenAtIso: String(raw.lastSeenAtIso || '').slice(0, 40),
          lastReportAtIso: String(raw.lastReportAtIso || '').slice(0, 40),
        };

        if (existingIdx >= 0) {
          nextLaptops[existingIdx] = cleanDoc;
        } else {
          nextLaptops.push(cleanDoc);
        }
        count++;
      }

      setLaptops(nextLaptops.sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true })));
      if (Array.isArray(parsed.activityLogs)) {
        setActivityLogs(parsed.activityLogs.slice(0, 200));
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

  const filteredLaptops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return laptops.filter((l) => {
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
  }, [laptops, locFilter, healthFilter, usageFilter, powerFilter, searchQuery]);

  const locationStats = useMemo(() => {
    return (['pobeda', 'mongora'] as LocationKey[]).map((key) => {
      const list = laptops.filter((l) => l.locationKey === key);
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
  }, [laptops, locations]);

  const selectedLaptop = useMemo(
    () => laptops.find((l) => l.id === selectedLaptopId) || null,
    [laptops, selectedLaptopId],
  );

  const selectedSnapshots = selectedLaptopId ? snapshots[selectedLaptopId] || [] : [];

  const navItems: Array<{ id: NavSection; label: string; icon: typeof Laptop; badge?: number }> = [
    { id: 'laptops', label: 'Ноутбуки', icon: Laptop },
    { id: 'locations', label: 'Локации', icon: MapPin },
    { id: 'agent', label: 'Агент и отчёты', icon: UploadCloud, badge: pendingReports.length || undefined },
    { id: 'activity', label: 'Активность', icon: Activity },
  ];

  const sectionTitle =
    section === 'laptops'
      ? 'Ноутбуки'
      : section === 'locations'
        ? 'Локации'
        : section === 'agent'
          ? 'Агент и отчёты'
          : 'Аналитика активности';

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-60 bg-white border-r border-[#E5E7EB] flex-col shrink-0 no-print">
        <div className="h-16 px-5 border-b border-[#E5E7EB] flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0">
            <MonitorCheck className="w-4 h-4" />
          </span>
          <span className="font-semibold text-[15px] text-[#111827] tracking-tight whitespace-nowrap shrink-0">
            KIBERone
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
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
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E5E7EB] space-y-2.5">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#111827] truncate">
              {connectedFolderName ? `Папка: ${connectedFolderName}` : 'Локальная база'}
            </div>
            <div className="text-[11px] text-[#64748B] truncate">
              {connectedFolderName && lastSyncAtIso
                ? `Обновлено ${new Date(lastSyncAtIso).toLocaleTimeString('ru-RU')}`
                : 'Google Диск не подключён'}
            </div>
          </div>
          <button
            type="button"
            onClick={connectedFolderName ? () => syncFolder() : handleConnectFolder}
            disabled={syncingAgent}
            className="w-full px-3 py-1.5 text-xs font-medium text-[#111827] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-lg flex items-center gap-2 transition-colors disabled:opacity-60"
          >
            {connectedFolderName ? (
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncingAgent ? 'animate-spin' : ''}`} />
            ) : (
              <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">{connectedFolderName ? 'Синхронизировать' : 'Подключить папку'}</span>
          </button>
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
          <button
            type="button"
            onClick={() => setSection('agent')}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Добавить отчёт
          </button>
        </header>

        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {section === 'laptops' && (
            <div className="space-y-6 animate-fade-up">
              {/* Two-location instant overview cards (Победа & Монгора) */}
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

              {/* Filter Toolbar */}
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Поиск по номеру NB-01, модели, имени ПК или приметам..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Фильтр локации"
                    value={locFilter}
                    onChange={(e) => setLocFilter(e.target.value as 'all' | LocationKey)}
                    className="px-3 py-2 text-xs font-medium bg-white border border-[#E5E7EB] rounded-xl text-[#111827]"
                  >
                    <option value="all">Обе локации</option>
                    <option value="pobeda">Победа</option>
                    <option value="mongora">Монгора</option>
                  </select>

                  <select
                    aria-label="Технический статус"
                    value={healthFilter}
                    onChange={(e) => setHealthFilter(e.target.value as 'all' | HealthStatus)}
                    className="px-3 py-2 text-xs font-medium bg-white border border-[#E5E7EB] rounded-xl text-[#111827]"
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
                    className="px-3 py-2 text-xs font-medium bg-white border border-[#E5E7EB] rounded-xl text-[#111827]"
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
                    className="px-3 py-2 text-xs font-medium bg-white border border-[#E5E7EB] rounded-xl text-[#111827]"
                  >
                    <option value="all">Любая мощность</option>
                    <option value="strong">Сильные</option>
                    <option value="medium">Средние</option>
                    <option value="weak">Слабые</option>
                  </select>

                  <div className="inline-flex items-center p-0.5 bg-[#E5E7EB]/60 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      className={`p-1.5 rounded-lg transition-colors ${viewMode === 'grid' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#64748B]'}`}
                      title="Карточки с фото"
                    >
                      <LayoutGrid className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('table')}
                      className={`p-1.5 rounded-lg transition-colors ${viewMode === 'table' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#64748B]'}`}
                      title="Компактный список"
                    >
                      <List className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Empty / Data views */}
              {laptops.length === 0 ? (
                <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center">
                  <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center mx-auto mb-3">
                    <Laptop className="w-6 h-6" />
                  </div>
                  <h2 className="text-lg font-semibold text-[#111827]">База ноутбуков пока пуста</h2>
                  <p className="text-sm text-[#64748B] max-w-md mx-auto mt-1.5 mb-6">
                    Подключите общую папку Google Диск / Яндекс.Диск, загрузите первый отчёт или добавьте демо-парк по Победе и Монгоре (включая KIBER-BDM7RCE как NB-01).
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSection('agent')}
                      className="px-4 py-2.5 bg-[#2563EB] text-white text-sm font-medium rounded-xl hover:bg-[#1D4ED8] transition-colors"
                    >
                      Подключить папку / отчёт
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
              ) : filteredLaptops.length === 0 ? (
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
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
                  {filteredLaptops.map((lap) => {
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
                    return (
                      <button
                        key={lap.id}
                        type="button"
                        onClick={() => setSelectedLaptopId(lap.id)}
                        className="text-left bg-white border border-[#E5E7EB] hover:border-[#2563EB]/60 rounded-2xl overflow-hidden transition-colors flex flex-col group"
                      >
                        <div className="p-4 flex items-start gap-3.5">
                          <LaptopImage
                            chassisType={lap.chassisType}
                            code={lap.code}
                            className="w-24 h-18 rounded-xl border border-[#E5E7EB] shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-base font-bold text-[#111827] group-hover:text-[#2563EB] transition-colors">
                                {lap.code}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${statusColor}`}
                              >
                                <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                                {HEALTH_LABELS[lap.healthStatus]}
                              </span>
                            </div>
                            <div className="text-xs text-[#64748B] mt-0.5 truncate">
                              {LOCATION_LABELS[lap.locationKey]} · {USAGE_STATUS_LABELS[lap.usageStatus]} ·{' '}
                              {POWER_TIER_LABELS[lap.powerTier]}
                            </div>
                            <div className="text-xs font-medium text-[#111827] mt-1.5 truncate">
                              {lap.model || 'Модель не указана'}
                            </div>
                          </div>
                        </div>

                        <div className="px-4 pb-3 flex-1">
                          <p className="text-xs text-[#475569] line-clamp-2 leading-relaxed">{lap.summaryShort}</p>
                          {lap.identifyingMarks && (
                            <p className="text-[11px] text-[#64748B] mt-1.5 truncate">
                              Приметы: {lap.identifyingMarks}
                            </p>
                          )}
                        </div>

                        <div className="px-4 py-2.5 border-t border-[#F1F5F9] flex items-center justify-between text-[11px] font-mono text-[#475569] tabular-nums bg-[#FAFAFB]">
                          <span>ОЗУ {lap.ramGb || '—'} ГБ</span>
                          <span className={lap.ssdFreeGb > 0 && lap.ssdFreeGb < 25 ? 'text-[#D97706] font-semibold' : ''}>
                            SSD {lap.ssdFreeGb || '—'} ГБ
                          </span>
                          <span
                            className={
                              lap.batteryWearPct >= 55
                                ? 'text-[#DC2626] font-semibold'
                                : lap.batteryWearPct >= 25
                                  ? 'text-[#D97706]'
                                  : ''
                            }
                          >
                            АКБ −{lap.batteryWearPct}%
                          </span>
                        </div>
                      </button>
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
                          <th className="py-3 px-3 font-medium">Статус</th>
                          <th className="py-3 px-3 font-medium">Зона</th>
                          <th className="py-3 px-3 font-medium">Модель / Приметы</th>
                          <th className="py-3 px-3 font-medium text-right">ОЗУ</th>
                          <th className="py-3 px-3 font-medium text-right">SSD</th>
                          <th className="py-3 px-4 font-medium text-right">Износ АКБ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {filteredLaptops.map((lap) => (
                          <tr
                            key={lap.id}
                            onClick={() => setSelectedLaptopId(lap.id)}
                            className="hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                          >
                            <td className="py-3 px-4 font-mono font-semibold text-[#111827] whitespace-nowrap">
                              {lap.code}
                            </td>
                            <td className="py-3 px-3 text-[#475569] whitespace-nowrap">
                              {LOCATION_LABELS[lap.locationKey]}
                            </td>
                            <td className="py-3 px-3 text-xs text-[#475569] whitespace-nowrap">
                              {USAGE_STATUS_LABELS[lap.usageStatus]}
                            </td>
                            <td
                              className={`py-3 px-3 text-xs font-medium whitespace-nowrap ${
                                lap.healthStatus === 'green'
                                  ? 'text-[#16A34A]'
                                  : lap.healthStatus === 'yellow'
                                    ? 'text-[#D97706]'
                                    : 'text-[#DC2626]'
                              }`}
                            >
                              {HEALTH_LABELS[lap.healthStatus]}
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
          )}

          {section === 'locations' && (
            <LocationsView
              locations={locations}
              laptops={laptops}
              onUpdateLocation={handleUpdateLocation}
              onSelectLaptop={(id) => {
                setSelectedLaptopId(id);
                setSection('laptops');
              }}
              onMoveLaptop={(id, toLoc) => handleSaveLaptop(id, { locationKey: toLoc })}
            />
          )}

          {section === 'agent' && (
            <UploadAgentView
              laptops={laptops}
              settings={settings}
              pendingReports={pendingReports}
              syncingAgent={syncingAgent}
              syncFolderPath={syncFolderPath}
              connectedFolderName={connectedFolderName}
              lastSyncAtIso={lastSyncAtIso}
              onChangeSyncFolderPath={(val) => {
                setSyncFolderPath(val);
                touchUpdatedAt();
              }}
              onConnectFolder={handleConnectFolder}
              onSaveDbToFolder={handleSaveDbToFolder}
              onSyncAgent={() => syncFolder()}
              onIgnorePending={markReportProcessed}
              onImportParsed={handleImportParsed}
              onCreateManual={handleCreateManual}
              onUpdateSettings={handleUpdateSettings}
              onExportCsv={() => exportLaptopsCsv(laptops, LOCATION_LABELS)}
              onExportJson={handleExportJson}
              onImportJson={handleImportJson}
              onLoadDemo={handleLoadDemo}
              onNotify={notify}
            />
          )}

          {section === 'activity' && (
            <ActivityView
              logs={activityLogs}
              onOpenLaptopById={(id) => {
                setSelectedLaptopId(id);
                setSection('laptops');
              }}
              onGoToAgent={() => setSection('agent')}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 h-14 bg-white border-t border-[#E5E7EB] flex items-center justify-around z-30 no-print">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium px-2 py-1 ${
                active ? 'text-[#2563EB]' : 'text-[#64748B]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="whitespace-nowrap">{item.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>

      {/* Slide-over Laptop Card */}
      {selectedLaptop && (
        <LaptopDrawer
          laptop={selectedLaptop}
          allLaptops={laptops}
          commands={commands}
          snapshots={selectedSnapshots}
          whitelistApps={settings.whitelistApps}
          onClose={() => setSelectedLaptopId(null)}
          onSave={handleSaveLaptop}
          onDelete={handleDeleteLaptop}
          onQueueCommand={(lap, type) => handleQueueCommand(lap, type, 'coordinator')}
          onNotify={notify}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-16 lg:bottom-6 right-4 sm:right-6 z-50 no-print">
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
