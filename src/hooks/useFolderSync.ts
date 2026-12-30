import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import {
  LOCATION_LABELS,
  type ActivityLogRecord,
  type AgentCommandRecord,
  type CommandType,
  type DiagnosticSnapshot,
  type LaptopRecord,
  type LiveScreenFrame,
  type LocationKey,
  type SchoolLocation,
  type SchoolSettings,
  type UsageStatus,
} from '../types';
import { auth } from '../lib/firebase';
import { getNextLaptopCode, parseDiagnosticText, type ParsedReportResult } from '../lib/diagnostics';
import {
  clearFolderHandleFromIdb,
  createDefaultLocations,
  ensureFolderPermission,
  loadFolderHandleFromIdb,
  pickSyncFolder,
  readSyncActivity,
  readSyncFolder,
  readSyncScreens,
  removeCommandsFromFolder,
  saveDbSnapshotToFolder,
  saveFolderHandleToIdb,
  saveLauncherConfigToFolder,
  supportsDirectoryPicker,
  writeCommandToFolder,
  type FolderHandleLike,
  type PersistedState,
  type SyncActivityEntry,
} from '../lib/storage';
import {
  createCommandDoc,
  createReportDoc,
  updateCommandStatusDoc,
  updateLaptopHeartbeatDoc,
  upsertLaptopDoc,
} from '../lib/firestoreSync';
import {
  loadLastSyncAt,
  makeId,
  mergeIncomingActivity,
  reconcileLaptopDiagnostics,
  saveIgnoredReportIds,
  saveLastSyncAt,
  type NavSection,
} from '../lib/syncHelpers';

export interface CloudHydratedState {
  locations: boolean;
  laptops: boolean;
  commands: boolean;
  activityLogs: boolean;
  settings: boolean;
}

export interface UseFolderSyncParams {
  section: NavSection;
  autoRefreshScreens: boolean;
  currentPersistedState: PersistedState;
  currentStateRef: MutableRefObject<PersistedState>;
  ignoredReportIdsRef: MutableRefObject<string[]>;
  setIgnoredReportIds: Dispatch<SetStateAction<string[]>>;
  cloudHydratedRef: MutableRefObject<CloudHydratedState>;
  cloudLaptopIdsRef: MutableRefObject<Set<string>>;
  commands: AgentCommandRecord[];
  setDeletedLaptopIds: Dispatch<SetStateAction<string[]>>;
  setLocations: Dispatch<SetStateAction<SchoolLocation[]>>;
  setLaptops: Dispatch<SetStateAction<LaptopRecord[]>>;
  setCommands: Dispatch<SetStateAction<AgentCommandRecord[]>>;
  setActivityLogs: Dispatch<SetStateAction<ActivityLogRecord[]>>;
  setSnapshots: Dispatch<SetStateAction<Record<string, DiagnosticSnapshot[]>>>;
  setSettings: Dispatch<SetStateAction<SchoolSettings>>;
  setSyncFolderPath: Dispatch<SetStateAction<string>>;
  setUpdatedAtIso: Dispatch<SetStateAction<string>>;
  setRevision: Dispatch<SetStateAction<number>>;
  touchUpdatedAt: () => void;
  buildRecordFromParsed: (params: {
    parsed: ParsedReportResult;
    locationKey: LocationKey;
    usageStatus: UsageStatus;
    code: string;
    existing?: LaptopRecord;
    identifyingMarks: string;
    source: 'upload' | 'agent';
    reportAtIso?: string;
    settingsOverride?: SchoolSettings;
  }) => { nextRecord: LaptopRecord; snapshot: DiagnosticSnapshot; autoCmdTypes: CommandType[] };
  pushLinkedActivityLogs: (records: ActivityLogRecord[], laptopsList: LaptopRecord[], maxCount?: number) => void;
  notify: (message: string, tone?: 'info' | 'success' | 'error') => void;
  notifyThrottled: (key: string, message: string, tone?: 'info' | 'success' | 'error', cooldownMs?: number) => void;
}

export function useFolderSync(params: UseFolderSyncParams) {
  const {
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
  } = params;

  const [syncingAgent, setSyncingAgent] = useState(false);
  const syncInFlightRef = useRef(false);

  const folderHandleRef = useRef<FolderHandleLike | null>(null);
  const [connectedFolderName, setConnectedFolderName] = useState('');
  const [folderPermissionNeeded, setFolderPermissionNeeded] = useState(false);
  const [lastSyncAtIso, setLastSyncAtIso] = useState(() => loadLastSyncAt());
  const skipNextFolderSaveRef = useRef(false);
  const relayedCommandIdsRef = useRef<Set<string>>(new Set());

  const [liveScreens, setLiveScreens] = useState<Record<string, LiveScreenFrame>>({});
  const liveScreensRef = useRef<Record<string, LiveScreenFrame>>({});
  liveScreensRef.current = liveScreens;
  const [syncingScreens, setSyncingScreens] = useState(false);
  const [lastScreenPollAtIso, setLastScreenPollAtIso] = useState('');
  const lastHeartbeatPushRef = useRef<Record<string, { atMs: number; sig: string }>>({});
  const [syncingActivity, setSyncingActivity] = useState(false);

  const markSkipNextFolderSave = useCallback(() => {
    skipNextFolderSaveRef.current = true;
  }, []);

  const markCommandRelayed = useCallback((commandId: string) => {
    relayedCommandIdsRef.current.add(commandId);
  }, []);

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
        notifyThrottled(
          'drive_save',
          'Не удалось сохранить базу kiberone_db.json — проверьте доступ к папке KIBERone_Sync.',
          'error',
        );
      });
    }, 600);
    return () => clearTimeout(timer);
  }, [currentPersistedState, folderPermissionNeeded, notifyThrottled]);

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

        const rdb = result.remoteDb;
        const isSignedInVerified = Boolean(auth.currentUser?.uid && auth.currentUser.emailVerified);
        const cloudIsPrimary = isSignedInVerified && cloudHydratedRef.current.laptops;

        const localDeleted = localState.deletedLaptopIds || [];
        const remoteDeleted = Array.isArray(rdb?.deletedLaptopIds)
          ? rdb.deletedLaptopIds.map(String).filter(Boolean)
          : [];
        const mergedDeletedList = Array.from(new Set([...localDeleted, ...remoteDeleted])).slice(-500);
        const deletedSet = new Set(mergedDeletedList);
        if (remoteDeleted.some((id) => !localDeleted.includes(id))) {
          setDeletedLaptopIds(mergedDeletedList);
        }
        // If remote tombstone list marks a local-only laptop as permanently deleted, drop it locally too
        if (remoteDeleted.length > 0) {
          const filteredLocal = workingLaptops.filter(
            (l) => !deletedSet.has(l.id) || (cloudIsPrimary && cloudLaptopIdsRef.current.has(l.id)),
          );
          if (filteredLocal.length !== workingLaptops.length) {
            skipNextFolderSaveRef.current = true;
            workingLaptops = filteredLocal;
            setLaptops(filteredLocal);
            mergedAny = true;
          }
        }

        if (rdb && (rdb.laptops.length > 0 || localState.laptops.length === 0)) {
          if (cloudIsPrimary) {
            const localIds = new Set(workingLaptops.map((l) => l.id));
            const missingLaptops = rdb.laptops
              .filter((l) => !localIds.has(l.id) && !cloudLaptopIdsRef.current.has(l.id) && !deletedSet.has(l.id))
              .map((l) => reconcileLaptopDiagnostics(l, workingSettings));
            if (missingLaptops.length > 0) {
              skipNextFolderSaveRef.current = true;
              workingLaptops = [...workingLaptops, ...missingLaptops].sort((a, b) =>
                a.code.localeCompare(b.code, 'ru', { numeric: true }),
              );
              setLaptops(workingLaptops);
              mergedAny = true;
              const uid = auth.currentUser!.uid;
              for (const lap of missingLaptops) {
                cloudLaptopIdsRef.current.add(lap.id);
                upsertLaptopDoc(lap, uid, false).catch(() => {
                  cloudLaptopIdsRef.current.delete(lap.id);
                  notifyThrottled(
                    'cloud_push_lap',
                    'Не удалось отправить часть карточек ноутбуков в аккаунт — проверьте интернет.',
                    'error',
                  );
                });
              }
            }
          } else {
            const remoteRev = typeof rdb.revision === 'number' && Number.isFinite(rdb.revision) ? rdb.revision : 0;
            const localRev = typeof localState.revision === 'number' && Number.isFinite(localState.revision) ? localState.revision : 0;
            const hasRevisions = remoteRev > 0 || localRev > 0;
            const isRemoteNewer = hasRevisions
              ? remoteRev > localRev || (remoteRev === localRev && rdb.updatedAtIso > localState.updatedAtIso)
              : rdb.updatedAtIso > localState.updatedAtIso;

            if (isRemoteNewer) {
              skipNextFolderSaveRef.current = true;
              setLocations(
                Array.isArray(rdb.locations) && rdb.locations.length === 2 ? rdb.locations : createDefaultLocations(),
              );
              workingSettings = rdb.settings || localState.settings;
              workingLaptops = [...rdb.laptops]
                .filter((l) => !deletedSet.has(l.id))
                .map((l) => reconcileLaptopDiagnostics(l, workingSettings))
                .sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true }));
              setLaptops(workingLaptops);
              if (Array.isArray(rdb.commands)) {
                workingCommands = rdb.commands.filter((c) => !deletedSet.has(c.laptopId));
                setCommands(workingCommands);
              }
              if (Array.isArray(rdb.activityLogs)) {
                workingActivity = rdb.activityLogs.filter((a) => !deletedSet.has(a.laptopId));
                setActivityLogs(workingActivity);
              }
              if (rdb.snapshots && typeof rdb.snapshots === 'object') {
                const nextSnaps: Record<string, DiagnosticSnapshot[]> = {};
                for (const [k, v] of Object.entries(rdb.snapshots)) {
                  if (!deletedSet.has(k)) nextSnaps[k] = v;
                }
                workingSnapshots = nextSnaps;
                setSnapshots(workingSnapshots);
              }
              if (rdb.settings) setSettings(rdb.settings);
              if (rdb.syncFolderPath) setSyncFolderPath(rdb.syncFolderPath);
              setUpdatedAtIso(rdb.updatedAtIso);
              setRevision(Math.max(localRev, remoteRev));
              mergedAny = true;

              if (isSignedInVerified) {
                const uid = auth.currentUser!.uid;
                for (const lap of workingLaptops) {
                  if (!cloudLaptopIdsRef.current.has(lap.id)) {
                    cloudLaptopIdsRef.current.add(lap.id);
                    upsertLaptopDoc(lap, uid, false).catch(() => {
                      cloudLaptopIdsRef.current.delete(lap.id);
                      notifyThrottled(
                        'cloud_push_lap',
                        'Не удалось отправить часть карточек ноутбуков в аккаунт — проверьте интернет.',
                        'error',
                      );
                    });
                  }
                }
              }
            }
          }
        } else if (!rdb && localState.laptops.length > 0) {
          await saveDbSnapshotToFolder(handle, localState).catch(() => {
            notifyThrottled(
              'drive_save',
              'Не удалось создать базу kiberone_db.json — проверьте доступ к папке KIBERone_Sync.',
              'error',
            );
          });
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
                updateCommandStatusDoc(r.commandId, r.status, r.resultMessage.slice(0, 950)).catch(() => {
                  notifyThrottled(
                    'cloud_cmd_status',
                    'Не удалось обновить статус команды в аккаунте — проверьте интернет.',
                    'error',
                  );
                });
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
            const reportLoc: LocationKey = rep.locationKey === 'mongora' ? 'mongora' : 'pobeda';
            const targetLoc: LocationKey = existing ? existing.locationKey : reportLoc;
            const targetPrefix = rep.locationKey ? (reportLoc === 'mongora' ? 'M' : 'P') : 'NB';
            const targetCode = existing ? existing.code : getNextLaptopCode(activeCodes, targetPrefix);
            const { nextRecord, snapshot, autoCmdTypes } = buildRecordFromParsed({
              parsed,
              locationKey: targetLoc,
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
            for (const autoCmd of queuedAutoCommands) {
              relayedCommandIdsRef.current.add(autoCmd.id);
            }
            for (const autoCmd of queuedAutoCommands) {
              const lap = workingLaptops.find((l) => l.id === autoCmd.laptopId);
              try {
                await writeCommandToFolder(handle, autoCmd, lap ? LOCATION_LABELS[lap.locationKey] : undefined);
                autoCmd.status = 'sent';
                autoCmd.resultMessage = 'Передано в папку KIBERone_Sync';
              } catch {
                relayedCommandIdsRef.current.delete(autoCmd.id);
                notifyThrottled(
                  'cmd_write',
                  'Не удалось записать авто-команду в папку KIBERone_Sync.',
                  'error',
                );
              }
            }
            workingCommands = [...queuedAutoCommands, ...workingCommands].slice(0, 80);
            setCommands(workingCommands);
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
                upsertLaptopDoc(lap, uid).catch(() => {
                  notifyThrottled(
                    'cloud_report_sync',
                    'Не удалось отправить свежий отчёт в аккаунт — проверьте интернет.',
                    'error',
                  );
                });
                const latestSnap = workingSnapshots[lap.id]?.[0];
                if (latestSnap) {
                  createReportDoc(lap.id, latestSnap, uid).catch(() => {
                    notifyThrottled(
                      'cloud_report_sync',
                      'Не удалось отправить свежий отчёт в аккаунт — проверьте интернет.',
                      'error',
                    );
                  });
                }
              }
            }
            for (const autoCmd of queuedAutoCommands) {
              createCommandDoc(autoCmd, uid).catch(() => {
                notifyThrottled(
                  'cloud_cmd_status',
                  'Не удалось сохранить авто-команду в аккаунте — проверьте интернет.',
                  'error',
                );
              });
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
    [
      buildRecordFromParsed,
      cloudHydratedRef,
      cloudLaptopIdsRef,
      currentStateRef,
      ignoredReportIdsRef,
      notify,
      notifyThrottled,
      pushLinkedActivityLogs,
      setActivityLogs,
      setCommands,
      setDeletedLaptopIds,
      setIgnoredReportIds,
      setLaptops,
      setLocations,
      setRevision,
      setSettings,
      setSnapshots,
      setSyncFolderPath,
      setUpdatedAtIso,
      touchUpdatedAt,
    ],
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
    [currentStateRef, notify, pushLinkedActivityLogs, setActivityLogs],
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

  // Relay queued cloud commands (e.g. sent from a phone) into KIBERone_Sync/commands/
  useEffect(() => {
    const handle = folderHandleRef.current;
    if (!handle || !connectedFolderName || folderPermissionNeeded) return;
    const pending = commands.filter(
      (cmd) => cmd.status === 'queued' && !relayedCommandIdsRef.current.has(cmd.id),
    );
    if (pending.length === 0) return;

    let cancelled = false;
    (async () => {
      const perm = await ensureFolderPermission(handle, false);
      if (cancelled) return;
      if (perm !== 'granted') {
        setFolderPermissionNeeded(true);
        return;
      }

      const relayedIds: string[] = [];
      const currLaptops = currentStateRef.current.laptops;
      const isSignedInVerified = Boolean(auth.currentUser?.uid && auth.currentUser.emailVerified);

      for (const cmd of pending) {
        if (cancelled) break;
        const lap = currLaptops.find((l) => l.id === cmd.laptopId);
        if (lap?.deletedAtIso) continue;
        relayedCommandIdsRef.current.add(cmd.id);
        try {
          await writeCommandToFolder(handle, cmd, lap ? LOCATION_LABELS[lap.locationKey] : undefined);
          relayedIds.push(cmd.id);
          if (isSignedInVerified) {
            updateCommandStatusDoc(cmd.id, 'sent', 'Передано в папку KIBERone_Sync').catch(() => {
              notifyThrottled(
                'cloud_cmd_status',
                'Не удалось обновить статус команды в аккаунте — проверьте интернет.',
                'error',
              );
            });
          }
        } catch {
          relayedCommandIdsRef.current.delete(cmd.id);
        }
      }

      if (relayedIds.length > 0 && !cancelled) {
        const relayedSet = new Set(relayedIds);
        skipNextFolderSaveRef.current = true;
        setCommands((prev) =>
          prev.map((c) =>
            relayedSet.has(c.id) && c.status === 'queued'
              ? { ...c, status: 'sent', resultMessage: c.resultMessage || 'Передано в папку KIBERone_Sync' }
              : c,
          ),
        );
        notifyThrottled(
          'cmd_relay',
          relayedIds.length === 1
            ? 'Команда с телефона передана в папку KIBERone_Sync'
            : `Команд с телефона передано в папку: ${relayedIds.length}`,
          'info',
          10000,
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [commands, connectedFolderName, currentStateRef, folderPermissionNeeded, notifyThrottled, setCommands]);

  const handleConnectFolder = useCallback(async () => {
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
  }, [notify, syncFolder]);

  const handleDisconnectFolder = useCallback(async () => {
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
  }, [notify]);

  const handleSaveDbToFolder = useCallback(async () => {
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
  }, [currentPersistedState, notify]);

  const handleSaveLauncherConfigToFolder = useCallback(
    async (payload: Record<string, unknown>, hostname?: string) => {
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
    },
    [notify],
  );

  const removeHostFilesFromFolder = useCallback(
    async (hostname: string): Promise<{ removedActivity: boolean; removedReports: number }> => {
      const cleanHost = hostname.trim();
      const upper = cleanHost.toUpperCase();
      if (!cleanHost || !folderHandleRef.current) return { removedActivity: false, removedReports: 0 };
      let removedActivity = false;
      let removedReports = 0;
      try {
        const perm = await ensureFolderPermission(folderHandleRef.current, false);
        if (perm !== 'granted') return { removedActivity, removedReports };
        try {
          const actDir = await folderHandleRef.current.getDirectoryHandle('activity', { create: false });
          await actDir.removeEntry(`${cleanHost}.json`);
          removedActivity = true;
        } catch {
          // File may already be absent or named differently
        }
        try {
          const repDir = await folderHandleRef.current.getDirectoryHandle('reports', { create: false });
          const toRemove: string[] = [];
          for await (const entry of repDir.values()) {
            if (entry.kind !== 'file' || !entry.name.toLowerCase().endsWith('.json')) continue;
            const baseUpper = entry.name.slice(0, -5).toUpperCase();
            if (baseUpper === upper) {
              toRemove.push(entry.name);
              continue;
            }
            if (entry.getFile) {
              try {
                const data = JSON.parse(await (await entry.getFile()).text());
                if (String(data?.hostname || '').trim().toUpperCase() === upper) {
                  toRemove.push(entry.name);
                }
              } catch {
                // Skip unreadable file
              }
            }
          }
          for (const name of toRemove) {
            try {
              await repDir.removeEntry(name);
              removedReports += 1;
            } catch {
              // Skip locked file
            }
          }
        } catch {
          // reports folder may be absent
        }
      } catch {
        // Folder inaccessible
      }
      return { removedActivity, removedReports };
    },
    [],
  );

  const removeCommandsFromSyncFolder = useCallback(async (commandIds: string[]): Promise<number> => {
    for (const id of commandIds) {
      relayedCommandIdsRef.current.delete(id);
    }
    const handle = folderHandleRef.current;
    if (!handle || commandIds.length === 0) return 0;
    try {
      const perm = await ensureFolderPermission(handle, false);
      if (perm !== 'granted') return 0;
      return await removeCommandsFromFolder(handle, commandIds);
    } catch {
      return 0;
    }
  }, []);

  const writeQueuedCommandToFolder = useCallback(
    async (newCmd: AgentCommandRecord, locationLabel?: string, silent = false): Promise<boolean> => {
      const handle = folderHandleRef.current;
      if (handle) {
        try {
          const perm = await ensureFolderPermission(handle, !silent);
          if (perm !== 'granted') {
            setFolderPermissionNeeded(true);
            if (!silent) {
              notify('Нажмите «Разрешить» для папки синхронизации, чтобы отправить команду.', 'info');
            }
            return false;
          }
          setFolderPermissionNeeded(false);
          await writeCommandToFolder(handle, newCmd, locationLabel);
          if (!silent) {
            notify(`Команда записана в папку для ${newCmd.laptopCode}`, 'success');
          }
          return true;
        } catch {
          if (!silent) {
            notify('Не удалось записать команду в папку синхронизации.', 'error');
          }
          return false;
        }
      } else {
        if (!silent) {
          notify(
            'Команда отправлена в облачную очередь — основной ПК с папкой KIBERone_Sync передаст её ноутбуку.',
            'info',
          );
        }
        return false;
      }
    },
    [notify],
  );

  return {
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
  };
}
