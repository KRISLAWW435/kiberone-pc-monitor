import type {
  ActivityLogRecord,
  AgentCommandRecord,
  DiagnosticSnapshot,
  LaptopRecord,
  LiveScreenFrame,
  PendingAgentReport,
  PersonalDeviceRecord,
  SchoolLocation,
  SchoolSettings,
  SoftwareProfile,
} from '../types';
import { generateAgentToken } from './diagnostics';

const STORAGE_KEY = 'kiberone_laptops_state_v2';

export interface PersistedState {
  locations: SchoolLocation[];
  laptops: LaptopRecord[];
  commands: AgentCommandRecord[];
  activityLogs: ActivityLogRecord[];
  snapshots: Record<string, DiagnosticSnapshot[]>;
  settings: SchoolSettings;
  syncFolderPath: string;
  updatedAtIso: string;
  revision?: number;
  deletedLaptopIds?: string[];
  customSoftwareProfiles?: SoftwareProfile[];
  personalDevices?: PersonalDeviceRecord[];
}

export function createDefaultLocations(): SchoolLocation[] {
  return [
    {
      id: 'loc_pobeda',
      ownerId: 'local',
      locationKey: 'pobeda',
      name: 'Победа',
      address: 'Филиал Победа',
      description: 'Основной учебный класс школы KIBERone',
      sortOrder: 1,
    },
    {
      id: 'loc_mongora',
      ownerId: 'local',
      locationKey: 'mongora',
      name: 'Монгора',
      address: 'Филиал Монгора',
      description: 'Второй учебный класс школы KIBERone',
      sortOrder: 2,
    },
  ];
}

export function createDefaultSettings(): SchoolSettings {
  return {
    id: 'settings_local',
    ownerId: 'local',
    agentToken: generateAgentToken(),
    autoCleanTemp: false,
    autoDefenderScan: false,
    autoRefreshOnConnect: true,
    batteryWarnPct: 25,
    diskWarnGb: 25,
    whitelistApps: ['FlClashX', 'Koala-Clash'],
  };
}

export function loadLocalState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const locations = Array.isArray(parsed.locations) && parsed.locations.length === 2
        ? parsed.locations
        : createDefaultLocations();
      return {
        locations,
        laptops: Array.isArray(parsed.laptops) ? parsed.laptops : [],
        commands: Array.isArray(parsed.commands) ? parsed.commands : [],
        activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [],
        snapshots: parsed.snapshots && typeof parsed.snapshots === 'object' ? parsed.snapshots : {},
        settings: parsed.settings && parsed.settings.agentToken ? parsed.settings : createDefaultSettings(),
        syncFolderPath: typeof parsed.syncFolderPath === 'string' && parsed.syncFolderPath
          ? parsed.syncFolderPath
          : 'G:\\Мой диск\\KIBERone_Sync',
        updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : new Date().toISOString(),
        revision: typeof parsed.revision === 'number' && Number.isFinite(parsed.revision) ? parsed.revision : 0,
        deletedLaptopIds: Array.isArray(parsed.deletedLaptopIds)
          ? Array.from(new Set(parsed.deletedLaptopIds.map(String).filter(Boolean))).slice(-500)
          : [],
        customSoftwareProfiles: Array.isArray(parsed.customSoftwareProfiles)
          ? parsed.customSoftwareProfiles.slice(0, 40)
          : [],
        personalDevices: Array.isArray(parsed.personalDevices)
          ? parsed.personalDevices
              .filter((d) => Boolean(d) && d.id !== 'personal_my_desktop')
              .slice(0, 20)
          : undefined,
      };
    }
  } catch {
    // Fallback to empty default state
  }
  return {
    locations: createDefaultLocations(),
    laptops: [],
    commands: [],
    activityLogs: [],
    snapshots: {},
    settings: createDefaultSettings(),
    syncFolderPath: 'G:\\Мой диск\\KIBERone_Sync',
    updatedAtIso: new Date().toISOString(),
    revision: 0,
    deletedLaptopIds: [],
    customSoftwareProfiles: [],
  };
}

export function saveLocalState(state: PersistedState): { ok: boolean; quotaExceeded?: boolean } {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch (err) {
    const quotaExceeded =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    return { ok: false, quotaExceeded };
  }
}

// Minimal TypeScript surface for Chrome/Edge File System Access API
export interface FolderHandleLike {
  name: string;
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  getDirectoryHandle: (name: string, opts?: { create?: boolean }) => Promise<FolderHandleLike>;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<{
    getFile: () => Promise<File>;
    createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
  }>;
  removeEntry: (name: string) => Promise<void>;
  values: () => AsyncIterable<{ kind: 'file' | 'directory'; name: string; getFile?: () => Promise<File> }>;
}

const IDB_NAME = 'kiberone_sync_db_v1';
const IDB_STORE = 'handles';
const IDB_FOLDER_KEY = 'sync_folder';

function openHandlesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveFolderHandleToIdb(handle: FolderHandleLike): Promise<void> {
  try {
    if (typeof indexedDB === 'undefined') return;
    const db = await openHandlesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, IDB_FOLDER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB unavailability
  }
}

export async function loadFolderHandleFromIdb(): Promise<FolderHandleLike | null> {
  try {
    if (typeof indexedDB === 'undefined') return null;
    const db = await openHandlesDb();
    const res = await new Promise<FolderHandleLike | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_FOLDER_KEY);
      req.onsuccess = () => resolve((req.result as FolderHandleLike) || null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}

export async function clearFolderHandleFromIdb(): Promise<void> {
  try {
    if (typeof indexedDB === 'undefined') return;
    const db = await openHandlesDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_FOLDER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function ensureFolderPermission(
  handle: FolderHandleLike,
  askUser: boolean,
): Promise<'granted' | 'prompt' | 'denied'> {
  try {
    if (handle.queryPermission) {
      const current = await handle.queryPermission({ mode: 'readwrite' });
      if (current === 'granted') return 'granted';
      if (askUser && handle.requestPermission) {
        return await handle.requestPermission({ mode: 'readwrite' });
      }
      return current;
    }
    return 'granted';
  } catch {
    return 'denied';
  }
}

export function isMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
    return true;
  }
  return window.matchMedia?.('(max-width: 767px) and (pointer: coarse)').matches ?? false;
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window && !isMobileDevice();
}

export async function pickSyncFolder(): Promise<FolderHandleLike> {
  const picker = (window as unknown as { showDirectoryPicker: (o: { mode: string }) => Promise<FolderHandleLike> })
    .showDirectoryPicker;
  return picker({ mode: 'readwrite' });
}

export async function writeCommandToFolder(
  root: FolderHandleLike,
  command: AgentCommandRecord,
  locationLabel?: string,
): Promise<void> {
  const cmdDir = await root.getDirectoryHandle('commands', { create: true });
  const fileName = `${(command.hostname || 'PC').replace(/[^a-zA-Z0-9_\-]/g, '_')}_${command.id}.json`;
  const fh = await cmdDir.getFileHandle(fileName, { create: true });
  const w = await fh.createWritable();
  await w.write(
    JSON.stringify({
      commandId: command.id,
      hostname: command.hostname,
      laptopCode: command.laptopCode,
      locationLabel: locationLabel || '',
      commandType: command.commandType,
      createdAtIso: new Date().toISOString(),
    }),
  );
  await w.close();
}

export async function removeCommandsFromFolder(
  root: FolderHandleLike,
  commandIds: string[],
): Promise<number> {
  if (commandIds.length === 0) return 0;
  const targetIds = new Set(commandIds);
  let removed = 0;
  try {
    const cmdDir = await root.getDirectoryHandle('commands', { create: false });
    const toDelete: string[] = [];
    for await (const entry of cmdDir.values()) {
      if (entry.kind !== 'file' || !entry.name.toLowerCase().endsWith('.json')) continue;
      let matched = false;
      for (const id of targetIds) {
        if (entry.name.endsWith(`_${id}.json`)) {
          matched = true;
          break;
        }
      }
      if (!matched && entry.getFile) {
        try {
          const data = JSON.parse(await (await entry.getFile()).text());
          if (data?.commandId && targetIds.has(String(data.commandId))) {
            matched = true;
          }
        } catch {
          // Ignore malformed or locked file
        }
      }
      if (matched) toDelete.push(entry.name);
    }
    for (const name of toDelete) {
      try {
        await cmdDir.removeEntry(name);
        removed += 1;
      } catch {
        // Ignore locked file
      }
    }
  } catch {
    // commands folder may be absent
  }
  return removed;
}

export async function saveDbSnapshotToFolder(root: FolderHandleLike, state: PersistedState): Promise<void> {
  const fh = await root.getFileHandle('kiberone_db.json', { create: true });
  const w = await fh.createWritable();
  await w.write(JSON.stringify(state, null, 2));
  await w.close();
}

export async function saveLauncherConfigToFolder(
  root: FolderHandleLike,
  payload: Record<string, unknown>,
  hostname?: string,
): Promise<string> {
  const safeHost = (hostname || '').trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
  const fileName = safeHost ? `launcher_config_${safeHost}.json` : 'launcher_config.json';
  const fh = await root.getFileHandle(fileName, { create: true });
  const w = await fh.createWritable();
  await w.write(JSON.stringify(payload, null, 2));
  await w.close();
  return fileName;
}

export interface FolderSyncOutput {
  remoteDb: PersistedState | null;
  incomingReports: Array<PendingAgentReport & { sourceFileName: string }>;
  commandResults: Array<{
    commandId: string;
    hostname: string;
    status: 'done' | 'error';
    resultMessage: string;
    sourceFileName: string;
  }>;
}

export async function readSyncFolder(root: FolderHandleLike): Promise<FolderSyncOutput> {
  let remoteDb: PersistedState | null = null;
  const incomingReports: Array<PendingAgentReport & { sourceFileName: string }> = [];
  const commandResults: FolderSyncOutput['commandResults'] = [];

  // Read shared database file if present
  try {
    const dbFile = await (await root.getFileHandle('kiberone_db.json')).getFile();
    const parsed = JSON.parse(await dbFile.text()) as PersistedState;
    if (Array.isArray(parsed.laptops)) {
      remoteDb = parsed;
    }
  } catch {
    // Not created yet
  }

  // Read incoming reports from laptops
  try {
    const repDir = await root.getDirectoryHandle('reports', { create: true });
    for await (const entry of repDir.values()) {
      if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.json') && entry.getFile) {
        try {
          const text = await (await entry.getFile()).text();
          const data = JSON.parse(text);
          if (data?.hostname && data?.reportText) {
            const loc =
              data.locationKey === 'mongora' ? 'mongora' : data.locationKey === 'pobeda' ? 'pobeda' : undefined;
            incomingReports.push({
              id: String(data.id || `rep_${entry.name}`),
              hostname: String(data.hostname),
              locationKey: loc,
              rustdeskId: String(data.rustdeskId || ''),
              powerOnline: Boolean(data.powerOnline ?? true),
              reportText: String(data.reportText || ''),
              batteryHtml: String(data.batteryHtml || ''),
              activity: Array.isArray(data.activity) ? data.activity : [],
              receivedAtIso: String(data.receivedAtIso || new Date().toISOString()),
              sourceFileName: entry.name,
            });
          }
        } catch {
          // Skip malformed file
        }
      }
    }
  } catch {
    // Folder missing/locked
  }

  // Read executed command results
  try {
    const resDir = await root.getDirectoryHandle('command_results', { create: true });
    for await (const entry of resDir.values()) {
      if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.json') && entry.getFile) {
        try {
          const data = JSON.parse(await (await entry.getFile()).text());
          if (data?.commandId) {
            commandResults.push({
              commandId: String(data.commandId),
              hostname: String(data.hostname || ''),
              status: data.status === 'error' ? 'error' : 'done',
              resultMessage: String(data.resultMessage || ''),
              sourceFileName: entry.name,
            });
          }
        } catch {
          // Skip malformed file
        }
      }
    }
  } catch {
    // Ignore
  }

  return { remoteDb, incomingReports, commandResults };
}

export async function readSyncScreens(
  root: FolderHandleLike,
  previous: Record<string, LiveScreenFrame> = {},
): Promise<Record<string, LiveScreenFrame>> {
  const result: Record<string, LiveScreenFrame> = {};
  try {
    const scrDir = await root.getDirectoryHandle('screens', { create: true });
    const metaByStem: Record<
      string,
      { hostname: string; capturedAtIso: string; activeApp: string; activeWindowTitle: string }
    > = {};
    const imageEntryByStem: Record<string, { name: string; getFile: () => Promise<File> }> = {};

    for await (const entry of scrDir.values()) {
      if (entry.kind !== 'file' || !entry.getFile) continue;
      const lower = entry.name.toLowerCase();
      if (lower.endsWith('.json')) {
        const stem = entry.name.slice(0, -5).toUpperCase();
        try {
          const text = await (await entry.getFile()).text();
          const data = JSON.parse(text);
          metaByStem[stem] = {
            hostname: String(data?.hostname || stem).toUpperCase(),
            capturedAtIso: String(data?.capturedAtIso || ''),
            activeApp: String(data?.activeApp || ''),
            activeWindowTitle: String(data?.activeWindowTitle || ''),
          };
        } catch {
          // Skip malformed screen metadata
        }
      } else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png')) {
        const dotIdx = entry.name.lastIndexOf('.');
        const stem = entry.name.slice(0, dotIdx).toUpperCase();
        imageEntryByStem[stem] = { name: entry.name, getFile: entry.getFile.bind(entry) };
      }
    }

    for (const [stem, imgEntry] of Object.entries(imageEntryByStem)) {
      try {
        const meta = metaByStem[stem];
        const hostKey = (meta?.hostname || stem).toUpperCase();
        const prev = previous[hostKey];
        if (prev && meta?.capturedAtIso && prev.capturedAtIso === meta.capturedAtIso && prev.imageUrl) {
          result[hostKey] = prev;
          continue;
        }
        const file = await imgEntry.getFile();
        if (file.size === 0) continue;
        const capturedIso = meta?.capturedAtIso || new Date(file.lastModified || Date.now()).toISOString();
        if (prev && prev.capturedAtIso === capturedIso && prev.imageUrl && !meta?.capturedAtIso) {
          result[hostKey] = prev;
          continue;
        }
        const imageUrl = URL.createObjectURL(file);
        result[hostKey] = {
          hostname: hostKey,
          capturedAtIso: capturedIso,
          activeApp: meta?.activeApp || '',
          activeWindowTitle: meta?.activeWindowTitle || '',
          imageUrl,
        };
      } catch {
        // Ignore single file read failure (e.g. file currently being written by Google Drive)
      }
    }

    // Also include active-window / online heartbeat metadata even if screenshots are off
    for (const [stem, meta] of Object.entries(metaByStem)) {
      const hostKey = (meta.hostname || stem).toUpperCase();
      if (result[hostKey]) continue;
      result[hostKey] = {
        hostname: hostKey,
        capturedAtIso: meta.capturedAtIso || '',
        activeApp: meta.activeApp || '',
        activeWindowTitle: meta.activeWindowTitle || '',
        imageUrl: '',
      };
    }
  } catch {
    // Folder missing or inaccessible
  }
  return result;
}

export interface SyncActivityEntry {
  hostname: string;
  appName: string;
  windowTitle: string;
  category: 'study' | 'browser' | 'game' | 'system';
  minutes: number;
  date: string;
  startedAtIso: string;
  lastSeenAtIso: string;
}

export async function readSyncActivity(root: FolderHandleLike): Promise<SyncActivityEntry[]> {
  const entries: SyncActivityEntry[] = [];
  try {
    const actDir = await root.getDirectoryHandle('activity', { create: true });
    for await (const entry of actDir.values()) {
      if (entry.kind !== 'file' || !entry.name.toLowerCase().endsWith('.json') || !entry.getFile) continue;
      try {
        const text = await (await entry.getFile()).text();
        if (!text.trim()) continue;
        const data = JSON.parse(text);
        const fallbackHost = entry.name.slice(0, -5);
        const host = String(data?.hostname || fallbackHost || '').trim();
        if (!host) continue;
        const list = Array.isArray(data?.entries) ? data.entries : [];
        for (const item of list) {
          const appName = String(item?.appName || '').trim().slice(0, 100);
          if (!appName) continue;
          const catRaw = String(item?.category || 'system');
          const category = (['study', 'browser', 'game', 'system'].includes(catRaw)
            ? catRaw
            : 'system') as SyncActivityEntry['category'];
          const startedAtIso = String(item?.startedAtIso || '').slice(0, 40);
          const lastSeenAtIso = String(item?.lastSeenAtIso || startedAtIso).slice(0, 40);
          const date =
            String(item?.date || '').slice(0, 10) ||
            (startedAtIso ? startedAtIso.slice(0, 10) : new Date().toISOString().slice(0, 10));
          entries.push({
            hostname: host,
            appName,
            windowTitle: String(item?.windowTitle || '').trim().slice(0, 160),
            category,
            minutes: Math.max(1, Math.min(1440, Math.round(Number(item?.minutes) || 1))),
            date,
            startedAtIso,
            lastSeenAtIso,
          });
        }
      } catch {
        // Skip malformed or currently-syncing activity file
      }
    }
  } catch {
    // Folder missing or inaccessible
  }
  return entries;
}

export async function compressImageFileToDataUrl(
  file: File,
  maxWidth = 960,
  maxHeight = 720,
  quality = 0.82,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        const ratio = Math.min(1, maxWidth / width, maxHeight / height);
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Не удалось обработать изображение.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        URL.revokeObjectURL(url);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Файл не является корректным изображением.'));
    };
    img.src = url;
  });
}
