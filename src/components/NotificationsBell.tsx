import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCheck,
  Gamepad2,
  MapPin,
  ShieldAlert,
  Wifi,
  X,
} from 'lucide-react';
import { LOCATION_LABELS, type LaptopRecord, type LiveScreenFrame, type SchoolSettings } from '../types';

export interface AppNotificationItem {
  id: string;
  tone: 'info' | 'warn' | 'critical';
  kind: 'game' | 'lesson' | 'health' | 'battery' | 'disk' | 'security';
  title: string;
  subtitle: string;
  timestampIso: string;
  laptopId?: string;
}

const READ_IDS_KEY = 'kiberone_read_notifications_v1';
const BROWSER_NOTIF_KEY = 'kiberone_browser_notif_enabled_v1';
const ONLINE_THRESHOLD_MS = 3 * 60 * 1000;
const GAME_APP_RE = /^(robloxplayer|robloxplayerbeta|steam|epicgameslauncher|minecraft|tlauncher|cs2|dota2|valorant|genshin)/i;

function loadReadIds(): string[] {
  try {
    const raw = localStorage.getItem(READ_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String).slice(-200) : [];
  } catch {
    return [];
  }
}

function saveReadIds(ids: string[]): void {
  try {
    localStorage.setItem(READ_IDS_KEY, JSON.stringify(ids.slice(-200)));
  } catch {
    // Ignore storage quota issues
  }
}

function loadBrowserNotifPref(): boolean {
  try {
    return localStorage.getItem(BROWSER_NOTIF_KEY) === '1';
  } catch {
    return false;
  }
}

function saveBrowserNotifPref(enabled: boolean): void {
  try {
    localStorage.setItem(BROWSER_NOTIF_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore
  }
}

function getLocalDateBucket(isoOrMs: string | number): string {
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return String(isoOrMs).slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getLocalHourBucket(isoOrMs: string | number): string {
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return String(isoOrMs).slice(0, 13);
  return `${getLocalDateBucket(isoOrMs)}T${String(d.getHours()).padStart(2, '0')}`;
}

function formatShortTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

interface NotificationsBellProps {
  laptops: LaptopRecord[];
  screens: Record<string, LiveScreenFrame>;
  settings: SchoolSettings;
  onOpenLaptop: (laptopId: string) => void;
  onOpenMonitoring: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function NotificationsBell({
  laptops,
  screens,
  settings,
  onOpenLaptop,
  onOpenMonitoring,
  onNotify,
}: NotificationsBellProps) {
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState<string[]>(() => loadReadIds());
  const [browserNotifEnabled, setBrowserNotifEnabled] = useState<boolean>(() => loadBrowserNotifPref());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const containerRef = useRef<HTMLDivElement>(null);
  const lastPushedRef = useRef<Set<string>>(new Set());

  const notificationsSupported = typeof window !== 'undefined' && 'Notification' in window;

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const items = useMemo<AppNotificationItem[]>(() => {
    const list: AppNotificationItem[] = [];
    const onlineByLoc: Record<'pobeda' | 'mongora', string[]> = { pobeda: [], mongora: [] };

    for (const lap of laptops) {
      if (lap.deletedAtIso) continue;
      const frame =
        (lap.hostname && screens[lap.hostname.toUpperCase()]) || screens[lap.code.toUpperCase()];
      const lastSeen =
        frame?.capturedAtIso && (!lap.lastSeenAtIso || frame.capturedAtIso > lap.lastSeenAtIso)
          ? frame.capturedAtIso
          : lap.lastSeenAtIso || '';
      const activeApp = (frame?.activeApp || lap.activeApp || '').trim();
      const activeTitle = (frame?.activeWindowTitle || lap.activeWindowTitle || '').trim();
      const isOnline =
        Boolean(lastSeen) && nowMs - new Date(lastSeen).getTime() <= ONLINE_THRESHOLD_MS;

      if (isOnline) {
        onlineByLoc[lap.locationKey].push(lap.code);
      }

      // Game launched on an online laptop
      if (isOnline && activeApp && GAME_APP_RE.test(activeApp)) {
        const dayHourBucket = getLocalHourBucket(lastSeen);
        list.push({
          id: `game_${lap.id}_${activeApp.toLowerCase()}_${dayHourBucket}`,
          tone: 'warn',
          kind: 'game',
          title: `${lap.code}: запущена игра`,
          subtitle: `${LOCATION_LABELS[lap.locationKey]} · ${activeTitle || activeApp}`,
          timestampIso: lastSeen,
          laptopId: lap.id,
        });
      }

      // Critical repair state
      if (lap.healthStatus === 'red' && lap.usageStatus !== 'repair') {
        list.push({
          id: `health_${lap.id}_${lap.lastReportAtIso ? getLocalDateBucket(lap.lastReportAtIso) : 'red'}`,
          tone: 'critical',
          kind: 'health',
          title: `${lap.code}: требуется ремонт`,
          subtitle: `${LOCATION_LABELS[lap.locationKey]} · ${lap.summaryShort.slice(0, 72)}`,
          timestampIso: lap.lastReportAtIso || lastSeen,
          laptopId: lap.id,
        });
      }

      // Low free disk space
      if (lap.ssdFreeGb > 0 && lap.ssdFreeGb < (settings.diskWarnGb || 25)) {
        list.push({
          id: `disk_${lap.id}_${Math.round(lap.ssdFreeGb)}_${lap.lastReportAtIso ? getLocalDateBucket(lap.lastReportAtIso) : 'low'}`,
          tone: 'warn',
          kind: 'disk',
          title: `${lap.code}: мало места на диске`,
          subtitle: `${LOCATION_LABELS[lap.locationKey]} · свободно ${lap.ssdFreeGb} ГБ`,
          timestampIso: lap.lastReportAtIso || lastSeen,
          laptopId: lap.id,
        });
      }

      // Low battery while unplugged
      if (
        typeof lap.batteryChargePct === 'number' &&
        !lap.powerOnline &&
        lap.batteryChargePct <= (settings.batteryWarnPct || 25) &&
        isOnline
      ) {
        list.push({
          id: `bat_${lap.id}_${Math.floor(lap.batteryChargePct / 5)}_${getLocalHourBucket(lastSeen)}`,
          tone: 'warn',
          kind: 'battery',
          title: `${lap.code}: низкий заряд (${lap.batteryChargePct}%)`,
          subtitle: `${LOCATION_LABELS[lap.locationKey]} · подключите зарядку`,
          timestampIso: lastSeen,
          laptopId: lap.id,
        });
      }

      // Disabled antivirus
      if (lap.defenderStatus === 'Defender выключен') {
        list.push({
          id: `sec_${lap.id}_${lap.lastReportAtIso ? getLocalDateBucket(lap.lastReportAtIso) : 'off'}`,
          tone: 'critical',
          kind: 'security',
          title: `${lap.code}: выключен антивирус`,
          subtitle: `${LOCATION_LABELS[lap.locationKey]} · Windows Defender отключён`,
          timestampIso: lap.lastReportAtIso || lastSeen,
          laptopId: lap.id,
        });
      }
    }

    // Active lesson summary notification per location when >= 2 laptops are online
    (['pobeda', 'mongora'] as const).forEach((locKey) => {
      const codes = onlineByLoc[locKey];
      if (codes.length >= 2) {
        const hourBucket = getLocalHourBucket(nowMs);
        list.push({
          id: `lesson_${locKey}_${hourBucket}`,
          tone: 'info',
          kind: 'lesson',
          title: `${LOCATION_LABELS[locKey]}: в сети ${codes.length} ноутбуков`,
          subtitle: `Сейчас активны: ${codes.slice(0, 6).join(', ')}${codes.length > 6 ? '…' : ''}`,
          timestampIso: new Date(nowMs).toISOString(),
        });
      }
    });

    const toneRank = { critical: 3, warn: 2, info: 1 };
    return list
      .sort((a, b) => {
        const tDiff = toneRank[b.tone] - toneRank[a.tone];
        if (tDiff !== 0) return tDiff;
        return (b.timestampIso || '').localeCompare(a.timestampIso || '');
      })
      .slice(0, 20);
  }, [laptops, screens, settings.batteryWarnPct, settings.diskWarnGb, nowMs]);

  const readSet = useMemo(() => new Set(readIds), [readIds]);
  const unreadItems = useMemo(() => items.filter((it) => !readSet.has(it.id)), [items, readSet]);
  const unreadCount = unreadItems.length;
  const hasCriticalUnread = unreadItems.some((it) => it.tone === 'critical');

  // Optional gentle browser notification when tab is in background
  useEffect(() => {
    if (!notificationsSupported || !browserNotifEnabled) return;
    if (Notification.permission !== 'granted') return;
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') return;

    const fresh = unreadItems.filter(
      (it) => it.tone !== 'info' && !lastPushedRef.current.has(it.id),
    );
    if (fresh.length === 0) return;

    const top = fresh[0];
    lastPushedRef.current.add(top.id);
    try {
      new Notification(`KIBERone · ${top.title}`, {
        body: top.subtitle,
        icon: './favicon.svg?v=2',
        tag: top.id,
      });
    } catch {
      // Mobile browsers may restrict direct Notification constructor
    }
  }, [browserNotifEnabled, notificationsSupported, unreadItems]);

  const markAllRead = () => {
    const merged = Array.from(new Set([...readIds, ...items.map((it) => it.id)])).slice(-200);
    setReadIds(merged);
    saveReadIds(merged);
  };

  const markOneRead = (id: string) => {
    if (readSet.has(id)) return;
    const next = [...readIds, id].slice(-200);
    setReadIds(next);
    saveReadIds(next);
  };

  const toggleBrowserNotif = async () => {
    if (!notificationsSupported) {
      onNotify('Этот браузер не поддерживает уведомления на рабочем столе.', 'info');
      return;
    }
    if (browserNotifEnabled) {
      setBrowserNotifEnabled(false);
      saveBrowserNotifPref(false);
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        setBrowserNotifEnabled(true);
        saveBrowserNotifPref(true);
        onNotify('Уведомления браузера включены', 'success');
      } else {
        onNotify('Разрешите уведомления в настройках браузера.', 'info');
      }
    } catch {
      onNotify('Не удалось включить уведомления браузера.', 'info');
    }
  };

  const renderIcon = (item: AppNotificationItem) => {
    if (item.kind === 'game') return <Gamepad2 className="w-4 h-4 text-[#D97706] shrink-0" />;
    if (item.kind === 'lesson') return <Wifi className="w-4 h-4 text-[#2563EB] shrink-0" />;
    if (item.kind === 'security') return <ShieldAlert className="w-4 h-4 text-[#DC2626] shrink-0" />;
    if (item.tone === 'critical') return <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0" />;
    return <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />;
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="relative p-2 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F8FAFC] text-[#475569] hover:text-[#111827] transition-colors"
        aria-label={`Оповещения${unreadCount > 0 ? `: ${unreadCount}` : ''}`}
        title="Оповещения"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span
            className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-semibold leading-none flex items-center justify-center ring-2 ring-white tabular-nums ${
              hasCriticalUnread
                ? 'bg-[#FEF2F2] text-[#DC2626]'
                : 'bg-[#EFF6FF] text-[#2563EB]'
            }`}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute left-4 right-4 sm:left-auto sm:right-0 top-16 sm:top-auto sm:mt-2 sm:w-80 bg-white border border-[#E5E7EB] rounded-2xl shadow-lg z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#F1F5F9] flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[#111827]">
              Оповещения{unreadCount > 0 ? ` (${unreadCount})` : ''}
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#2563EB] hover:bg-blue-50 rounded-lg"
                >
                  <CheckCheck className="w-3 h-3" />
                  Всё прочитано
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 text-[#64748B] hover:text-[#111827] rounded-lg sm:hidden"
                aria-label="Закрыть"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-[#F1F5F9]">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#64748B]">
                Сейчас всё спокойно — важных событий нет.
              </div>
            ) : (
              items.map((item) => {
                const isUnread = !readSet.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      markOneRead(item.id);
                      setOpen(false);
                      if (item.laptopId) onOpenLaptop(item.laptopId);
                      else onOpenMonitoring();
                    }}
                    className={`w-full text-left px-4 py-3 flex items-start gap-2.5 transition-colors hover:bg-[#F8FAFC] ${
                      isUnread ? 'bg-blue-50/35' : ''
                    }`}
                  >
                    <span className="mt-0.5">{renderIcon(item)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className={`text-xs truncate ${isUnread ? 'font-semibold text-[#111827]' : 'font-medium text-[#475569]'}`}>
                          {item.title}
                        </span>
                        {item.timestampIso && (
                          <span className="text-[10px] font-mono text-[#94A3B8] shrink-0 tabular-nums">
                            {formatShortTime(item.timestampIso)}
                          </span>
                        )}
                      </span>
                      <span className="block text-[11px] text-[#64748B] mt-0.5 leading-snug line-clamp-2">
                        {item.subtitle}
                      </span>
                    </span>
                    {isUnread && (
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#2563EB] shrink-0" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="px-4 py-2.5 bg-[#FAFAFB] border-t border-[#F1F5F9]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[#475569]">
                <MapPin className="w-3 h-3 text-[#64748B]" />
                Уведомления браузера
              </span>
              <button
                type="button"
                onClick={toggleBrowserNotif}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg transition-colors ${
                  browserNotifEnabled
                    ? 'bg-blue-50 text-[#1D4ED8]'
                    : 'bg-[#F3F4F6] text-[#475569] hover:bg-[#E5E7EB]'
                }`}
              >
                {browserNotifEnabled ? <Bell className="w-3 h-3" /> : <BellOff className="w-3 h-3" />}
                {browserNotifEnabled ? 'Вкл.' : 'Включить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
