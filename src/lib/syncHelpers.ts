import {
  DEFAULT_MANUAL_CHECK,
  type ActivityLogRecord,
  type HealthStatus,
  type LaptopRecord,
  type LocationKey,
  type PowerTier,
  type SchoolSettings,
} from '../types';
import { evaluateHealthAndAdvice } from './diagnostics';
import { RETENTION_DAYS } from './firestoreSync';
import type { SyncActivityEntry } from './storage';

export type NavSection =
  | 'laptops'
  | 'monitoring'
  | 'launcher'
  | 'locations'
  | 'agent'
  | 'activity'
  | 'trash';

export type SortOption =
  | 'code_asc'
  | 'power_desc'
  | 'power_asc'
  | 'health_worst'
  | 'health_best'
  | 'ssd_asc'
  | 'battery_desc';

export interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

export interface LocationStatItem {
  key: LocationKey;
  name: string;
  total: number;
  ready: number;
  attention: number;
  broken: number;
  active: number;
  reserve: number;
  repair: number;
  strong: number;
  medium: number;
  weak: number;
}

export const IGNORED_REPORTS_KEY = 'kiberone_ignored_reports_v1';
export const LAST_SYNC_KEY = 'kiberone_last_sync_v1';
export const OVERRIDE_MIGRATION_KEY = 'kiberone_override_cleanup_v1';
export const LAST_CLEANUP_KEY = 'kiberone_last_cleanup_date_v1';

export const POWER_WEIGHT: Record<PowerTier, number> = { strong: 3, medium: 2, weak: 1 };
export const HEALTH_WEIGHT: Record<HealthStatus, number> = { red: 3, yellow: 2, green: 1 };

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function loadIgnoredReportIds(): string[] {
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

export function saveIgnoredReportIds(ids: string[]): void {
  try {
    localStorage.setItem(IGNORED_REPORTS_KEY, JSON.stringify(ids.slice(-300)));
  } catch {
    // Ignore quota issues
  }
}

export function loadLastSyncAt(): string {
  try {
    return localStorage.getItem(LAST_SYNC_KEY) || '';
  } catch {
    return '';
  }
}

export function saveLastSyncAt(iso: string): void {
  try {
    if (iso) localStorage.setItem(LAST_SYNC_KEY, iso);
    else localStorage.removeItem(LAST_SYNC_KEY);
  } catch {
    // Ignore
  }
}

export function readHashLaptopId(): string | null {
  if (typeof window === 'undefined') return null;
  const match = window.location.hash.match(/^#laptop=([^&]+)$/);
  return match ? decodeURIComponent(match[1]) : null;
}

export function toLocalDateKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function mergeIncomingActivity(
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

  const cutoffDate = toLocalDateKey(new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000));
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

export function reconcileLaptopDiagnostics(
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
