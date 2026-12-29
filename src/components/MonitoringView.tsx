import { useEffect, useMemo, useState } from 'react';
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
}: MonitoringViewProps) {
  const [locFilter, setLocFilter] = useState<'all' | LocationKey>('all');
  const [onlyWithScreens, setOnlyWithScreens] = useState(false);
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

  // Include laptops plus any unmatched hostnames found in screens/
  const items = useMemo(() => {
    const matchedHosts = new Set<string>();
    const list: Array<{ laptop: LaptopRecord; frame?: LiveScreenFrame; isUnregistered?: boolean }> = [];

    for (const lap of laptops) {
      if (locFilter !== 'all' && lap.locationKey !== locFilter) continue;
      const frame = getFrameForLaptop(lap);
      if (frame) matchedHosts.add(frame.hostname.toUpperCase());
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
            rustdeskId: '',
            chassisType: 'dark_office',
            identifyingMarks: '',
            model: 'Новый ПК (ещё не принят в базу)',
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

    return list.sort((a, b) => {
      const aHas = a.frame ? 1 : 0;
      const bHas = b.frame ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      return a.laptop.code.localeCompare(b.laptop.code, 'ru', { numeric: true });
    });
  }, [laptops, screens, locFilter, onlyWithScreens]);

  const liveCount = useMemo(
    () => items.filter((item) => item.frame && formatFreshness(item.frame.capturedAtIso, nowMs).tone === 'live').length,
    [items, nowMs],
  );

  const expandedIndex = useMemo(
    () => items.findIndex((i) => i.laptop.id === expandedLaptopId),
    [items, expandedLaptopId],
  );
  const expandedItem = expandedIndex >= 0 ? items[expandedIndex] : null;

  useEffect(() => {
    if (!expandedItem) return;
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
    return () => window.removeEventListener('keydown', onKeyDown);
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
              Показывает свежие снимки экранов из папки Google Диска · Сейчас активно: {liveCount} из {items.length}
              {lastScreenPollAtIso ? ` · Проверено ${new Date(lastScreenPollAtIso).toLocaleTimeString('ru-RU')}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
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

        {/* Filters & grid density */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#F1F5F9]">
          <div className="flex flex-wrap items-center gap-2">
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

            <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs text-[#475569] bg-[#F8FAFC] border border-[#E5E7EB] rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={onlyWithScreens}
                onChange={(e) => setOnlyWithScreens(e.target.checked)}
                className="accent-[#2563EB]"
              />
              Только с данными
            </label>
          </div>

          <div className="inline-flex items-center p-0.5 bg-[#F3F4F6] rounded-xl text-xs">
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

      {/* Folder Not Connected or Permission Needed Banner */}
      {(!connectedFolderName || folderPermissionNeeded) && (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-blue-900">
            {!connectedFolderName
              ? 'Чтобы видеть снимки экранов в реальном времени, подключите вашу общую папку Google Диска (KIBERone_Sync).'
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
      )}

      {/* Screens Grid */}
      {items.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center space-y-3">
          <Monitor className="w-8 h-8 text-[#94A3B8] mx-auto" />
          <div className="text-sm font-semibold text-[#111827]">Пока нет ноутбуков для отображения</div>
          <p className="text-xs text-[#64748B] max-w-md mx-auto">
            Добавьте ноутбуки или скачайте обновлённого агента (с галочкой снимков экрана) в разделе «Агент и отчёты».
          </p>
          <button
            type="button"
            onClick={onGoToAgent}
            className="px-4 py-2 text-xs font-medium bg-[#2563EB] text-white rounded-xl hover:bg-[#1D4ED8]"
          >
            Перейти к настройке агента
          </button>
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
                  title="Нажмите, чтобы развернуть экран"
                >
                  {frame?.imageUrl ? (
                    <>
                      <img
                        src={frame.imageUrl}
                        alt={`Экран ${laptop.code}`}
                        className="w-full h-full object-contain bg-[#0F172A]"
                      />
                      <span className="absolute bottom-2 right-2 px-2 py-1 rounded-lg bg-slate-950/75 text-white text-[11px] font-medium inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Maximize2 className="w-3 h-3" />
                        Развернуть
                      </span>
                    </>
                  ) : frame ? (
                    <div className="w-full h-full flex flex-col items-center justify-center p-5 text-center bg-gradient-to-b from-slate-900 to-slate-950 space-y-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                        <span className={`w-2 h-2 rounded-full ${dotCls}`} />
                        {fresh.tone === 'live' ? 'В сети · активное окно' : 'Последнее активное окно'}
                      </span>
                      <div className="text-sm font-semibold text-white line-clamp-2 max-w-[90%]">
                        {frame.activeWindowTitle || frame.activeApp || 'Рабочий стол Windows'}
                      </div>
                      {frame.activeApp && (
                        <div className="text-[11px] font-mono text-slate-400">{frame.activeApp}</div>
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
                          ? 'Обновите агент на этом ноутбуке (раз в 1 мин) и дождитесь синхронизации'
                          : 'Имя ПК ещё не привязано — примите отчёт агента'}
                      </div>
                    </div>
                  )}
                </button>

                {/* Active Window + Quick Actions */}
                <div className="px-4 py-3 space-y-2.5 bg-[#FAFAFB] border-t border-[#F1F5F9]">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#111827] truncate">
                      {frame?.activeWindowTitle || frame?.activeApp || laptop.model || USAGE_STATUS_LABELS[laptop.usageStatus]}
                    </div>
                    <div className="text-[11px] text-[#64748B] truncate">
                      {frame?.activeApp ? `Программа: ${frame.activeApp}` : laptop.hostname || 'Ожидает отчёта'}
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
            Чтобы в этих окнах появились живые снимки, скачайте обновлённого агента в разделе <strong>«Агент и отчёты»</strong> и один раз запустите его на школьном ноутбуке — после этого экран начнёт обновляться каждую минуту.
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

      {/* Expanded Screen Modal */}
      {expandedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-[2px]" onClick={() => setExpandedLaptopId(null)} />
          <div className="relative z-10 w-full max-w-6xl bg-[#0F172A] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
            {/* Modal Top Bar */}
            <div className="px-4 sm:px-6 py-3.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-white">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-base font-bold">{expandedItem.laptop.code}</span>
                  {!expandedItem.isUnregistered && (
                    <span className="text-xs text-slate-400">
                      {LOCATION_LABELS[expandedItem.laptop.locationKey]}
                    </span>
                  )}
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    · {formatFreshness(expandedItem.frame?.capturedAtIso || '', nowMs).label}
                  </span>
                </div>
                {(expandedItem.frame?.activeWindowTitle || expandedItem.frame?.activeApp) && (
                  <div className="text-xs text-slate-300 truncate mt-0.5">
                    {expandedItem.frame.activeWindowTitle || expandedItem.frame.activeApp}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {items.length > 1 && (
                  <div className="inline-flex items-center gap-1 mr-1">
                    <button
                      type="button"
                      onClick={() => {
                        const prev = items[(expandedIndex - 1 + items.length) % items.length];
                        setExpandedLaptopId(prev.laptop.id);
                      }}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                      title="Предыдущий ноутбук"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = items[(expandedIndex + 1) % items.length];
                        setExpandedLaptopId(next.laptop.id);
                      }}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                      title="Следующий ноутбук"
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

                <button
                  type="button"
                  onClick={() => setExpandedLaptopId(null)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                  title="Свернуть (Esc)"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Full Screen Viewer */}
            <div className="flex-1 bg-[#020617] flex items-center justify-center p-2 sm:p-4 overflow-auto">
              {expandedItem.frame?.imageUrl ? (
                <img
                  src={expandedItem.frame.imageUrl}
                  alt={`Экран ${expandedItem.laptop.code}`}
                  className="max-h-[78vh] w-auto max-w-full object-contain rounded-lg"
                />
              ) : expandedItem.frame ? (
                <div className="py-20 text-center text-slate-300 space-y-2.5">
                  <Monitor className="w-10 h-10 mx-auto text-emerald-400 opacity-80" />
                  <div className="text-base font-semibold text-white">
                    {expandedItem.frame.activeWindowTitle || expandedItem.frame.activeApp || 'Рабочий стол Windows'}
                  </div>
                  {expandedItem.frame.activeApp && (
                    <div className="text-xs font-mono text-slate-400">Программа: {expandedItem.frame.activeApp}</div>
                  )}
                  <div className="text-xs text-slate-400 max-w-md mx-auto">
                    Скриншоты сейчас выключены (чтобы не срабатывал антивирус Windows). Нажмите «Управлять (Google)» сверху, чтобы открыть живой экран.
                  </div>
                </div>
              ) : (
                <div className="py-20 text-center text-slate-400 space-y-2">
                  <Monitor className="w-10 h-10 mx-auto opacity-40" />
                  <div className="text-sm font-medium text-slate-200">
                    Для {expandedItem.laptop.code} ещё нет данных мониторинга
                  </div>
                  <div className="text-xs text-slate-400">
                    Но вы можете сразу открыть экран через кнопку «Управлять (Google)» справа сверху.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
