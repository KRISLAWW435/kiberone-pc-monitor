import type {
  ActivityLogRecord,
  AgentCommandRecord,
  DiagnosticSnapshot,
  LaptopRecord,
  PendingAgentReport,
  SchoolLocation,
  SchoolSettings,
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
  };
}

export function saveLocalState(state: PersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

// Minimal TypeScript surface for Chrome/Edge File System Access API
export interface FolderHandleLike {
  name: string;
  getDirectoryHandle: (name: string, opts?: { create?: boolean }) => Promise<FolderHandleLike>;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<{
    getFile: () => Promise<File>;
    createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
  }>;
  removeEntry: (name: string) => Promise<void>;
  values: () => AsyncIterable<{ kind: 'file' | 'directory'; name: string; getFile?: () => Promise<File> }>;
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export async function pickSyncFolder(): Promise<FolderHandleLike> {
  const picker = (window as unknown as { showDirectoryPicker: (o: { mode: string }) => Promise<FolderHandleLike> })
    .showDirectoryPicker;
  return picker({ mode: 'readwrite' });
}

export async function writeCommandToFolder(
  root: FolderHandleLike,
  command: AgentCommandRecord,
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
      commandType: command.commandType,
      createdAtIso: new Date().toISOString(),
    }),
  );
  await w.close();
}

export async function saveDbSnapshotToFolder(root: FolderHandleLike, state: PersistedState): Promise<void> {
  const fh = await root.getFileHandle('kiberone_db.json', { create: true });
  const w = await fh.createWritable();
  await w.write(JSON.stringify(state, null, 2));
  await w.close();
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
            incomingReports.push({
              id: String(data.id || `rep_${entry.name}`),
              hostname: String(data.hostname),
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
