import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FolderOpen,
  Maximize2,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  Search,
  Smartphone,
  X,
} from 'lucide-react';
import {
  LOCATION_LABELS,
  USAGE_STATUS_LABELS,
  type LaptopRecord,
  type LiveScreenFrame,
  type LocationKey,
} from '../types';

interface MonitoringViewProps {
  laptops: LaptopRecord[];
  screens: Record<string, LiveScreenFrame>;
  connectedFolderName: string;
  folderPermissionNeeded: boolean;
  syncingScreens: boolean;
  autoRefresh: boolean;
  lastScreenPollAtIso: string;
  onToggleAutoRefresh: (next: boolean) => void;
  onRefreshScreens: () => Promise<void>;
  onConnectFolder: () => Promise<void>;
  onOpenLaptop: (laptopId: string) => void;
  onGoToAgent: () => void;
  canConnectFolder?: boolean;
  isSignedIn?: boolean;
  onSignIn?: () => Promise<void>;
}

function formatFreshness(iso: string, nowMs: number): { label: string; tone: 'live' | 'warm' | 'stale' } {
  if (!iso) return { label: 'нет снимка', tone: 'stale' };
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (diffSec < 90) return { label: diffSec < 20 ? 'только что' : `${diffSec} сек назад`, tone: 'live' };
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 10) return { label: `${diffMin} мин назад`, tone: 'live' };
  if (diffMin < 45) return { label: `${diffMin} мин назад`, tone: 'warm' };
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return { label: `${diffHours} ч назад`, tone: 'stale' };
  return { label: new Date(iso).toLocaleDateString('ru-RU'), tone: 'stale' };
}

const FRIENDLY_APP_NAMES: Record<string, string> = {
  flclashx: 'Учебный VPN (FlClashX)',
  'koala-clash': 'Учебный VPN (Koala-Clash)',
  chrome: 'Браузер Chrome',
  msedge: 'Браузер Edge',
  yandex: 'Яндекс Браузер',
  browser: 'Яндекс Браузер',
  firefox: 'Браузер Firefox',
  opera: 'Браузер Opera',
  brave: 'Браузер Brave',
  code: 'VS Code',
  robloxstudio: 'Roblox Studio',
  robloxstudiobeta: 'Roblox Studio',
  robloxplayer: 'Игра Roblox',
  robloxplayerbeta: 'Игра Roblox',
  steam: 'Steam (игры)',
  epicgameslauncher: 'Epic Games',
  blender: 'Blender 3D',
  unity: 'Unity',
  figma: 'Figma',
  scratch: 'Scratch',
  'scratch 3': 'Scratch 3',
  pycharm64: 'PyCharm',
  discord: 'Discord',
  telegram: 'Telegram',
  explorer: 'Рабочий стол / Проводник',
  powershell: 'Консоль PowerShell',
  pwsh: 'Консоль PowerShell',
  cmd: 'Командная строка',
  taskmgr: 'Диспетчер задач',
  notepad: 'Блокнот',
};

function describeActiveWindow(appName?: string, windowTitle?: string): {
  primary: string;
  secondary: string;
} {
  const rawApp = (appName || '').trim();
  const rawTitle = (windowTitle || '').trim();
  const appKey = rawApp.toLowerCase();
  const friendlyApp = FRIENDLY_APP_NAMES[appKey] || rawApp;

  if (rawTitle && rawTitle.toLowerCase() !== appKey && rawTitle.toLowerCase() !== friendlyApp.toLowerCase()) {
    return {
      primary: rawTitle,
      secondary: friendlyApp ? `Активная программа: ${friendlyApp}` : '',
    };
  }
  if (friendlyApp) {
    return {
      primary: friendlyApp,
      secondary: 'Открытое окно сейчас (процесс Windows)',
    };
  }
  return { primary: '', secondary: '' };
}

export function MonitoringView({
  laptops,
  screens,
  connectedFolderName,
  folderPermissionNeeded,
  syncingScreens,
  autoRefresh,
  lastScreenPollAtIso,
  onToggleAutoRefresh,
  onRefreshScreens,
  onConnectFolder,
  onOpenLaptop,
  onGoToAgent,
  canConnectFolder,
  isSignedIn = true,
  onSignIn,
}: MonitoringViewProps) {
  const supportsFolderPicker =
    canConnectFolder ?? (typeof window !== 'undefined' && 'showDirectoryPicker' in window);
  const [locFilter, setLocFilter] = useState<'all' | LocationKey>('all');
  const [onlyWithScreens, setOnlyWithScreens] = useState(false);
  const [onlyOnlineNow, setOnlyOnlineNow] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [cols, setCols] = useState<2 | 3 | 4>(3);
  const [expandedLaptopId, setExpandedLaptopId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  const getFrameForLaptop = (lap: LaptopRecord): LiveScreenFrame | undefined => {
    if (lap.hostname) {
      const byHost = screens[lap.hostname.toUpperCase()];
      if (byHost) return byHost;
    }
    return screens[lap.code.toUpperCase()];
  };

  const getEffectiveFrame = (lap: LaptopRecord): LiveScreenFrame | undefined => {
    const local = getFrameForLaptop(lap);
    if (local) return local;
    if (lap.activeApp || lap.activeWindowTitle || (lap.agentConnected && lap.lastSeenAtIso)) {
      return {
        hostname: lap.hostname || lap.code,
        capturedAtIso: lap.lastSeenAtIso || '',
        imageUrl: '',
        activeApp: lap.activeApp || '',
        activeWindowTitle: lap.activeWindowTitle || '',
      };
    }
    return undefined;
  };

  // Include laptops plus any unmatched hostnames found in screens/
  const items = useMemo(() => {
    const matchedHosts = new Set<string>();
    const list: Array<{ laptop: LaptopRecord; frame?: LiveScreenFrame; isUnregistered?: boolean }> = [];

    for (const lap of laptops) {
      if (locFilter !== 'all' && lap.locationKey !== locFilter) continue;
      const localFrame = getFrameForLaptop(lap);
      if (localFrame) matchedHosts.add(localFrame.hostname.toUpperCase());
      const frame = getEffectiveFrame(lap);
      if (onlyWithScreens && !frame) continue;
      list.push({ laptop: lap, frame });
    }

    if (locFilter === 'all') {
      for (const frame of Object.values(screens)) {
        if (matchedHosts.has(frame.hostname.toUpperCase())) continue;
        list.push({
          isUnregistered: true,
          frame,
          laptop: {
            id: `unreg_${frame.hostname}`,
            ownerId: 'local',
            code: frame.hostname,
            locationKey: 'pobeda',
            usageStatus: 'active',
            hostname: frame.hostname,
            chassisType: 'dark_office',
            identifyingMarks: '',
            model: 'Новый ПК (ожидает первого отчёта)',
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
            summaryShort: '',
            summaryMaster: '',
            upgradeAdvice: '',
            defenderStatus: '',
            unsecuredAccount: false,
            smartWarning: false,
            criticalErrorsCount: 0,
            flags: [],
            actionsForCoord: [],
            actionsForMaster: [],
            installedGames: [],
            startupItems: [],
            compatibility: {},
            manualCheck: {
              usbOk: true,
              portsOk: true,
              keyboardOk: true,
              mouseOk: true,
              chargerOk: true,
              screenOk: true,
              soundOk: true,
              notes: '',
            },
            rawReportSnippet: '',
            agentConnected: true,
            lastSeenAtIso: frame.capturedAtIso,
            lastReportAtIso: frame.capturedAtIso,
          },
        });
      }
    }

    const q = searchQuery.trim().toLowerCase();
    const filtered = list.filter(({ laptop, frame }) => {
      if (onlyOnlineNow && (!frame || formatFreshness(frame.capturedAtIso, nowMs).tone !== 'live')) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        laptop.code,
        laptop.hostname,
        laptop.model,
        frame?.activeApp || '',
        frame?.activeWindowTitle || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    return filtered.sort((a, b) => {
      const aHas = a.frame ? 1 : 0;
      const bHas = b.frame ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      return a.laptop.code.localeCompare(b.laptop.code, 'ru', { numeric: true });
    });
  }, [laptops, screens, locFilter, onlyWithScreens, onlyOnlineNow, searchQuery, nowMs]);

  const liveCount = useMemo(
    () => items.filter((item) => item.frame && formatFreshness(item.frame.capturedAtIso, nowMs).tone === 'live').length,
    [items, nowMs],
  );

  const locationOnlineCounts = useMemo(() => {
    let pobeda = 0;
    let mongora = 0;
    for (const lap of laptops) {
      const local = getFrameForLaptop(lap);
      const ts = local?.capturedAtIso || lap.lastSeenAtIso || '';
      if (ts && formatFreshness(ts, nowMs).tone === 'live') {
        if (lap.locationKey === 'mongora') mongora += 1;
        else pobeda += 1;
      }
    }
    return { pobeda, mongora };
  }, [laptops, screens, nowMs]);

  const expandedIndex = useMemo(
    () => items.findIndex((i) => i.laptop.id === expandedLaptopId),
    [items, expandedLaptopId],
  );
  const expandedItem = expandedIndex >= 0 ? items[expandedIndex] : null;

  useEffect(() => {
    if (!expandedItem) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpandedLaptopId(null);
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        const next = items[(expandedIndex + 1) % items.length];
        setExpandedLaptopId(next.laptop.id);
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        const prev = items[(expandedIndex - 1 + items.length) % items.length];
        setExpandedLaptopId(prev.laptop.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [expandedItem, expandedIndex, items]);

  const gridClass =
    cols === 2
      ? 'grid-cols-1 lg:grid-cols-2'
      : cols === 4
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
        : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3';

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Control Toolbar */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#111827] flex items-center gap-2">
              <Monitor className="w-5 h-5 text-[#2563EB]" />
              Стена экранов (мониторинг)
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
              Сейчас в сети: {liveCount} из {items.length} · Победа: {locationOnlineCounts.pobeda} в сети · Монгора: {locationOnlineCounts.mongora} в сети
              {lastScreenPollAtIso ? ` · Проверено ${new Date(lastScreenPollAtIso).toLocaleTimeString('ru-RU')}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {supportsFolderPicker && (
              <>
                <button
                  type="button"
                  onClick={() => onToggleAutoRefresh(!autoRefresh)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                    autoRefresh
                      ? 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
                      : 'bg-white border-[#E5E7EB] text-[#475569] hover:bg-[#F8FAFC]'
                  }`}
                >
                  {autoRefresh ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {autoRefresh ? 'Авто (10 сек) вкл.' : 'Авто выкл.'}
                </button>

                <button
                  type="button"
                  onClick={connectedFolderName ? onRefreshScreens : onConnectFolder}
                  disabled={syncingScreens}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#111827] text-white rounded-xl hover:bg-[#1E293B] disabled:opacity-60 whitespace-nowrap"
                >
                  {connectedFolderName ? (
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingScreens ? 'animate-spin' : ''}`} />
                  ) : (
                    <FolderOpen className="w-3.5 h-3.5" />
                  )}
                  {connectedFolderName
                    ? folderPermissionNeeded
                      ? 'Подтвердить доступ'
                      : 'Обновить сейчас'
                    : 'Подключить папку'}
                </button>
              </>
            )}

            <a
              href="https://remotedesktop.google.com/access"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-xl hover:bg-[#F8FAFC] whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#2563EB]" />
              Экраны Google
            </a>
          </div>
        </div>

        {/* Search, Filters & grid density */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#F1F5F9]">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[180px] sm:max-w-[260px]">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск по номеру, ПК, программе…"
                aria-label="Поиск ноутбуков в мониторинге"
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-[#F8FAFC] border border-[#E5E7EB] rounded-xl text-[#111827] focus:outline-none focus:border-[#2563EB] focus:bg-white"
              />
            </div>

            <select
              aria-label="Локация мониторинга"
              value={locFilter}
              onChange={(e) => setLocFilter(e.target.value as 'all' | LocationKey)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] rounded-xl text-[#111827]"
            >
              <option value="all">Обе локации</option>
              <option value="pobeda">Победа</option>
              <option value="mongora">Монгора</option>
            </select>

            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#111827] bg-[#F8FAFC] border border-[#E5E7EB] rounded-xl cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={onlyOnlineNow}
                onChange={(e) => setOnlyOnlineNow(e.target.checked)}
                className="accent-[#16A34A]"
              />
              Только в сети
            </label>

            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#475569] bg-[#F8FAFC] border border-[#E5E7EB] rounded-xl cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={onlyWithScreens}
                onChange={(e) => setOnlyWithScreens(e.target.checked)}
                className="accent-[#2563EB]"
              />
              Только с данными
            </label>
          </div>

          <div className="hidden md:inline-flex items-center p-0.5 bg-[#F3F4F6] rounded-xl text-xs">
            {([2, 3, 4] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setCols(n)}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors whitespace-nowrap ${
                  cols === n ? 'bg-white text-[#111827] shadow-xs' : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                {n} в ряд
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Phone guide OR Desktop folder banner */}
      {!supportsFolderPicker ? (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-2.5">
              <Smartphone className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-xs font-semibold text-blue-950">
                  Как включить мониторинг на телефоне
                </div>
                <ol className="text-xs text-blue-900 space-y-1 list-decimal list-inside leading-relaxed">
                  <li>
                    {isSignedIn
                      ? 'Вы вошли в аккаунт — статусы «в сети» (Победа и Монгора) и открытые программы обновляются здесь сами.'
                      : 'Нажмите «Войти» через Google — появятся живые статусы (Победа и Монгора) и открытые программы.'}
                  </li>
                  <li>
                    Чтобы посмотреть живой экран, нажмите <strong>«Управлять»</strong> на нужной карточке (откроется Удалённый рабочий стол Chrome).
                  </li>
                </ol>
              </div>
            </div>
            {!isSignedIn && onSignIn && (
              <button
                type="button"
                onClick={() => {
                  void onSignIn();
                }}
                className="px-4 py-2 text-xs font-medium bg-[#2563EB] text-white rounded-xl hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
              >
                Войти через Google
              </button>
            )}
          </div>
        </div>
      ) : (
        (!connectedFolderName || folderPermissionNeeded) && (
          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-blue-900">
              {!connectedFolderName
                ? 'Живые онлайн-статусы и активные программы видны прямо здесь (в том числе с телефона) после входа в аккаунт. Чтобы видеть также превью-снимки экранов, подключите папку Google Диска (KIBERone_Sync) в Chrome или Edge на компьютере.'
                : `Папка «${connectedFolderName}» запомнена. Нажмите кнопку справа один раз после обновления страницы, чтобы включить автообновление экранов.`}
            </div>
            <button
              type="button"
              onClick={connectedFolderName ? onRefreshScreens : onConnectFolder}
              className="px-4 py-2 text-xs font-medium bg-[#2563EB] text-white rounded-xl hover:bg-[#1D4ED8] whitespace-nowrap"
            >
              {connectedFolderName ? 'Разрешить доступ' : 'Подключить папку'}
            </button>
          </div>
        )
      )}

      {/* Screens Grid */}
      {items.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center space-y-3">
          <Monitor className="w-8 h-8 text-[#94A3B8] mx-auto" />
          <div className="text-sm font-semibold text-[#111827]">
            {laptops.length > 0 && (onlyOnlineNow || onlyWithScreens || searchQuery.trim() || locFilter !== 'all')
              ? 'По выбранным фильтрам ничего не найдено'
              : 'Пока нет ноутбуков для отображения'}
          </div>
          <p className="text-xs text-[#64748B] max-w-md mx-auto">
            {laptops.length > 0 && (onlyOnlineNow || onlyWithScreens || searchQuery.trim() || locFilter !== 'all')
              ? 'Попробуйте сбросить поиск или отключить фильтр «Только в сети».'
              : 'Добавьте ноутбуки или скачайте обновлённого агента (с галочкой снимков экрана) в разделе «Агент и отчёты».'}
          </p>
          {laptops.length > 0 && (onlyOnlineNow || onlyWithScreens || searchQuery.trim() || locFilter !== 'all') ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setOnlyOnlineNow(false);
                setOnlyWithScreens(false);
                setLocFilter('all');
              }}
              className="px-4 py-2 text-xs font-medium bg-[#F3F4F6] text-[#111827] rounded-xl hover:bg-[#E5E7EB]"
            >
              Сбросить фильтры
            </button>
          ) : (
            <button
              type="button"
              onClick={onGoToAgent}
              className="px-4 py-2 text-xs font-medium bg-[#2563EB] text-white rounded-xl hover:bg-[#1D4ED8]"
            >
              Перейти к настройке агента
            </button>
          )}
        </div>
      ) : (
        <div className={`grid ${gridClass} gap-4 items-stretch`}>
          {items.map(({ laptop, frame, isUnregistered }) => {
            const fresh = formatFreshness(frame?.capturedAtIso || '', nowMs);
            const dotCls =
              fresh.tone === 'live'
                ? 'bg-[#16A34A]'
                : fresh.tone === 'warm'
                  ? 'bg-[#D97706]'
                  : 'bg-[#94A3B8]';
            const googleUrl =
              laptop.googleRemoteUrl && /^https?:\/\//i.test(laptop.googleRemoteUrl)
                ? laptop.googleRemoteUrl
                : 'https://remotedesktop.google.com/access';

            const activeDesc = describeActiveWindow(frame?.activeApp, frame?.activeWindowTitle);
            return (
              <div
                key={laptop.id}
                className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden flex flex-col justify-between"
              >
                {/* Header strip */}
                <div className="px-4 py-3 border-b border-[#F1F5F9] flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${dotCls}`} />
                    <span className="font-mono text-sm font-bold text-[#111827] truncate">{laptop.code}</span>
                    {!isUnregistered && (
                      <span className="text-xs text-[#64748B] truncate">
                        · {LOCATION_LABELS[laptop.locationKey]}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-[#64748B] tabular-nums whitespace-nowrap shrink-0">
                    {fresh.label}
                  </span>
                </div>

                {/* Live 16:9 Screen */}
                <button
                  type="button"
                  onClick={() => setExpandedLaptopId(laptop.id)}
                  className="relative aspect-video w-full bg-[#0F172A] overflow-hidden group text-left"
                  title="Открыть снимок на весь экран"
                  aria-label={`Открыть экран ${laptop.code} на весь экран`}
                >
                  {frame?.imageUrl ? (
                    <>
                      <img
                        src={frame.imageUrl}
                        alt={`Экран ${laptop.code}`}
                        className="w-full h-full object-contain bg-[#0F172A]"
                      />
                      <span className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-slate-950/75 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                        <Maximize2 className="w-3.5 h-3.5" />
                      </span>
                    </>
                  ) : frame ? (
                    <div className="w-full h-full flex flex-col items-center justify-center p-5 text-center bg-gradient-to-b from-slate-900 to-slate-950 space-y-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                        <span className={`w-2 h-2 rounded-full ${dotCls}`} />
                        {fresh.tone === 'live' ? 'В сети · активное окно' : 'Последнее активное окно'}
                      </span>
                      <div className="text-sm font-semibold text-white line-clamp-2 max-w-[90%]">
                        {activeDesc.primary || 'Рабочий стол Windows'}
                      </div>
                      {activeDesc.secondary && (
                        <div className="text-[11px] text-slate-400">{activeDesc.secondary}</div>
                      )}
                      <div className="text-[11px] text-slate-400 pt-1">
                        Нажмите «Управлять», чтобы открыть живой экран Google
                      </div>
                    </div>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-slate-400 space-y-1.5">
                      <Monitor className="w-7 h-7 opacity-50" />
                      <div className="text-xs font-medium text-slate-300">Данные ещё не поступили</div>
                      <div className="text-[11px] text-slate-400 max-w-[230px] leading-snug">
                        {laptop.hostname
                          ? 'Обновите агент на этом ноутбуке (30 сек на уроке / 1 мин в простое) и дождитесь синхронизации'
                          : 'Имя ПК ещё не привязано к карточке'}
                      </div>
                    </div>
                  )}
                </button>

                {/* Active Window + Quick Actions */}
                <div className="px-4 py-3 space-y-2.5 bg-[#FAFAFB] border-t border-[#F1F5F9]">
                  <div className="min-w-0">
                    <div
                      className="text-xs font-medium text-[#111827] truncate"
                      title={activeDesc.primary || laptop.model || ''}
                    >
                      {activeDesc.primary || laptop.model || USAGE_STATUS_LABELS[laptop.usageStatus]}
                    </div>
                    <div className="text-[11px] text-[#64748B] truncate">
                      {activeDesc.secondary || laptop.hostname || 'Ожидает отчёта'}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setExpandedLaptopId(laptop.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-lg hover:bg-[#F3F4F6] whitespace-nowrap"
                      >
                        <Maximize2 className="w-3 h-3" />
                        Развернуть
                      </button>
                      {!isUnregistered && (
                        <button
                          type="button"
                          onClick={() => onOpenLaptop(laptop.id)}
                          className="px-2.5 py-1.5 text-xs text-[#475569] hover:text-[#111827] hover:bg-white rounded-lg whitespace-nowrap"
                        >
                          Карточка
                        </button>
                      )}
                    </div>

                    <a
                      href={googleUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#2563EB] text-white rounded-lg hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Управлять
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Hint when folder is connected but screens folder is still empty */}
      {connectedFolderName && !folderPermissionNeeded && Object.keys(screens).length === 0 && items.length > 0 && (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 text-xs text-[#475569] flex flex-wrap items-center justify-between gap-3">
          <span>
            Чтобы в этих окнах появились живые снимки, скачайте обновлённого агента в разделе <strong>«Агент и отчёты»</strong> и один раз запустите его на школьном ноутбуке — во время урока статус и кадр будут обновляться каждые 30 секунд.
          </span>
          <button
            type="button"
            onClick={onGoToAgent}
            className="px-3.5 py-1.5 text-xs font-medium bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] rounded-lg whitespace-nowrap"
          >
            Скачать обновлённого агента
          </button>
        </div>
      )}

      {/* Full-Viewport Expanded Screen Modal (Portal escapes animate-fade-up transform) */}
      {expandedItem &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex flex-col bg-[#020617] text-white">
            {/* Compact Top Bar (single row on phone) */}
            <div className="px-3 sm:px-6 py-2.5 sm:py-3 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0 flex-1 flex items-center gap-2 sm:gap-2.5">
                <span className="font-mono text-sm sm:text-base font-bold shrink-0">{expandedItem.laptop.code}</span>
                {!expandedItem.isUnregistered && (
                  <span className="hidden sm:inline text-xs text-slate-400 shrink-0">
                    {LOCATION_LABELS[expandedItem.laptop.locationKey]}
                  </span>
                )}
                <span className="text-[11px] sm:text-xs font-mono text-slate-400 tabular-nums truncate">
                  · {formatFreshness(expandedItem.frame?.capturedAtIso || '', nowMs).label}
                </span>
                {expandedItem.frame && (() => {
                  const desc = describeActiveWindow(
                    expandedItem.frame.activeApp,
                    expandedItem.frame.activeWindowTitle,
                  );
                  return desc.primary ? (
                    <span className="hidden lg:inline text-xs text-slate-200 truncate max-w-md">
                      · Открыто: <span className="font-medium text-white">{desc.primary}</span>
                    </span>
                  ) : null;
                })()}
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Desktop inline controls */}
                <div className="hidden sm:flex items-center gap-2">
                  {items.length > 1 && (
                    <div className="inline-flex items-center gap-1 mr-1">
                      <button
                        type="button"
                        onClick={() => {
                          const prev = items[(expandedIndex - 1 + items.length) % items.length];
                          setExpandedLaptopId(prev.laptop.id);
                        }}
                        className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                        title="Предыдущий ноутбук (←)"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="text-xs font-mono text-slate-400 px-1 tabular-nums">
                        {expandedIndex + 1}/{items.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = items[(expandedIndex + 1) % items.length];
                          setExpandedLaptopId(next.laptop.id);
                        }}
                        className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                        title="Следующий ноутбук (→)"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {connectedFolderName && (
                    <button
                      type="button"
                      onClick={onRefreshScreens}
                      disabled={syncingScreens}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncingScreens ? 'animate-spin' : ''}`} />
                      Обновить
                    </button>
                  )}

                  <a
                    href={
                      expandedItem.laptop.googleRemoteUrl && /^https?:\/\//i.test(expandedItem.laptop.googleRemoteUrl)
                        ? expandedItem.laptop.googleRemoteUrl
                        : 'https://remotedesktop.google.com/access'
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Управлять (Google)
                  </a>

                  {!expandedItem.isUnregistered && (
                    <button
                      type="button"
                      onClick={() => {
                        const id = expandedItem.laptop.id;
                        setExpandedLaptopId(null);
                        onOpenLaptop(id);
                      }}
                      className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg"
                    >
                      Карточка
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setExpandedLaptopId(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
                  title="Закрыть (Esc)"
                  aria-label="Закрыть"
                >
                  <X className="w-4 h-4" />
                  <span className="hidden sm:inline">Закрыть</span>
                </button>
              </div>
            </div>

            {/* Full Screen Viewer */}
            <div
              className="flex-1 min-h-0 flex items-center justify-center p-2 sm:p-4"
              onClick={(e) => {
                if (e.target === e.currentTarget) setExpandedLaptopId(null);
              }}
            >
              {expandedItem.frame?.imageUrl ? (
                <img
                  src={expandedItem.frame.imageUrl}
                  alt={`Экран ${expandedItem.laptop.code}`}
                  className="max-h-full max-w-full w-auto h-auto object-contain rounded-md select-none"
                />
              ) : expandedItem.frame ? (
                (() => {
                  const desc = describeActiveWindow(
                    expandedItem.frame.activeApp,
                    expandedItem.frame.activeWindowTitle,
                  );
                  return (
                    <div className="py-12 px-6 text-center text-slate-300 space-y-2.5">
                      <Monitor className="w-10 h-10 mx-auto text-emerald-400 opacity-80" />
                      <div className="text-lg font-semibold text-white">
                        {desc.primary || 'Рабочий стол Windows'}
                      </div>
                      {desc.secondary && (
                        <div className="text-xs text-slate-400">{desc.secondary}</div>
                      )}
                      <div className="text-xs text-slate-400 max-w-md mx-auto pt-1">
                        Снимки экрана для этого ноутбука сейчас не приходят. Нажмите «Управлять», чтобы открыть живой экран.
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="py-12 px-6 text-center text-slate-400 space-y-2">
                  <Monitor className="w-10 h-10 mx-auto opacity-40" />
                  <div className="text-sm font-medium text-slate-200">
                    Для {expandedItem.laptop.code} ещё нет данных мониторинга
                  </div>
                  <div className="text-xs text-slate-400">
                    Но вы можете сразу открыть экран через кнопку «Управлять».
                  </div>
                </div>
              )}
            </div>

            {/* Mobile thumb-friendly bottom bar */}
            <div className="sm:hidden px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] bg-slate-900/95 border-t border-slate-800 flex items-center justify-between gap-2 shrink-0">
              {items.length > 1 ? (
                <div className="inline-flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const prev = items[(expandedIndex - 1 + items.length) % items.length];
                      setExpandedLaptopId(prev.laptop.id);
                    }}
                    className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                    aria-label="Предыдущий ноутбук"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-[11px] font-mono text-slate-400 px-1 tabular-nums">
                    {expandedIndex + 1}/{items.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = items[(expandedIndex + 1) % items.length];
                      setExpandedLaptopId(next.laptop.id);
                    }}
                    className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                    aria-label="Следующий ноутбук"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-1.5 shrink-0">
                {!expandedItem.isUnregistered && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = expandedItem.laptop.id;
                      setExpandedLaptopId(null);
                      onOpenLaptop(id);
                    }}
                    className="px-3 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg whitespace-nowrap"
                  >
                    Карточка
                  </button>
                )}
                <a
                  href={
                    expandedItem.laptop.googleRemoteUrl && /^https?:\/\//i.test(expandedItem.laptop.googleRemoteUrl)
                      ? expandedItem.laptop.googleRemoteUrl
                      : 'https://remotedesktop.google.com/access'
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Управлять
                </a>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
