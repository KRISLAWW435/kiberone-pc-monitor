import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, AlertTriangle, Clock, Globe, RefreshCw } from 'lucide-react';
import {
  LOCATION_LABELS,
  type ActivityLogRecord,
  type LaptopRecord,
  type LocationKey,
} from '../types';

interface ActivityViewProps {
  logs: ActivityLogRecord[];
  laptops: LaptopRecord[];
  selectedLaptopId: string;
  onSelectLaptopId: (id: string) => void;
  connectedFolderName: string;
  syncingActivity: boolean;
  onRefreshActivity: () => void;
  onOpenLaptopById: (id: string) => void;
  onGoToAgent: () => void;
}

const CAT_LABELS: Record<ActivityLogRecord['category'], string> = {
  study: 'Учёба',
  browser: 'Браузер / сайт',
  game: 'Игра / досуг',
  system: 'Система',
};

const CAT_TEXT_CLASS: Record<ActivityLogRecord['category'], string> = {
  study: 'text-[#16A34A]',
  browser: 'text-[#2563EB]',
  game: 'text-[#D97706]',
  system: 'text-[#64748B]',
};

const BROWSER_PROCS = /^(chrome|msedge|firefox|opera|yandex|browser|brave|vivaldi)$/i;

function cleanTabTitle(title?: string, appName?: string): string {
  const raw = (title || '').trim();
  if (!raw) return '';
  let cleaned = raw
    .replace(/\s[-—–]\s*(Google Chrome|Microsoft\u200B?\s*Edge|Яндекс\.?\s*Браузер|Yandex Browser|Mozilla Firefox|Opera|Brave|Vivaldi)$/i, '')
    .replace(/\s[-—–]\s*(Visual Studio Code|Личный|Personal|Work)$/i, '')
    .trim();
  if (cleaned.length > 90) cleaned = cleaned.slice(0, 89).trimEnd() + '…';
  if (appName && cleaned.toLowerCase() === appName.toLowerCase()) return '';
  return cleaned;
}

function formatBrowserLabel(appName: string): string {
  const lower = appName.toLowerCase();
  if (lower === 'chrome') return 'Chrome';
  if (lower === 'msedge') return 'Edge';
  if (lower === 'yandex' || lower === 'browser') return 'Яндекс Браузер';
  if (lower === 'firefox') return 'Firefox';
  if (lower === 'opera') return 'Opera';
  if (lower === 'brave') return 'Brave';
  return appName;
}

function formatHm(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    const m = iso.match(/T(\d{2}:\d{2})/);
    return m ? m[1] : '';
  }
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function formatTimeSpan(row: ActivityLogRecord): string {
  const start = formatHm(row.startedAtIso);
  const end = formatHm(row.lastSeenAtIso);
  if (start && end && end !== start) return `${start}–${end}`;
  if (start) return start;
  return '—';
}

function formatDateRu(dateStr: string): string {
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateStr;
  return `${m[3]}.${m[2]}`;
}

export function ActivityView({
  logs,
  laptops,
  selectedLaptopId,
  onSelectLaptopId,
  connectedFolderName,
  syncingActivity,
  onRefreshActivity,
  onOpenLaptopById,
  onGoToAgent,
}: ActivityViewProps) {
  const [locFilter, setLocFilter] = useState<'all' | LocationKey>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [catFilter, setCatFilter] = useState<'all' | ActivityLogRecord['category']>('all');

  const availableLaptops = useMemo(() => {
    const map = new Map<string, { id: string; code: string; label: string; locationKey: LocationKey }>();
    for (const lap of laptops) {
      map.set(lap.id, {
        id: lap.id,
        code: lap.code,
        label: lap.model ? `${lap.code} — ${lap.model}` : lap.code,
        locationKey: lap.locationKey,
      });
    }
    for (const row of logs) {
      if (!map.has(row.laptopId)) {
        map.set(row.laptopId, {
          id: row.laptopId,
          code: row.laptopCode,
          label: row.laptopCode,
          locationKey: row.locationKey,
        });
      }
    }
    return Array.from(map.values())
      .filter((x) => locFilter === 'all' || x.locationKey === locFilter)
      .sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true }));
  }, [laptops, logs, locFilter]);

  const availableDates = useMemo(() => {
    const set = new Set<string>();
    for (const row of logs) {
      if (row.date) set.add(row.date);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [logs]);

  const filtered = useMemo(() => {
    const rows = logs.filter((row) => {
      if (locFilter !== 'all' && row.locationKey !== locFilter) return false;
      if (selectedLaptopId !== 'all' && row.laptopId !== selectedLaptopId) return false;
      if (dateFilter !== 'all' && row.date !== dateFilter) return false;
      if (catFilter !== 'all' && row.category !== catFilter) return false;
      return true;
    });
    return [...rows].sort((a, b) => {
      const aKey = a.startedAtIso || `${a.date}T00:00:00`;
      const bKey = b.startedAtIso || `${b.date}T00:00:00`;
      return bKey.localeCompare(aKey);
    });
  }, [logs, locFilter, selectedLaptopId, dateFilter, catFilter]);

  const totals = useMemo(() => {
    let study = 0;
    let browser = 0;
    let game = 0;
    let system = 0;
    for (const row of filtered) {
      if (row.category === 'study') study += row.minutes;
      else if (row.category === 'browser') browser += row.minutes;
      else if (row.category === 'game') game += row.minutes;
      else system += row.minutes;
    }
    return { study, browser, game, system, all: study + browser + game + system };
  }, [filtered]);

  const chartData = useMemo(() => {
    const map = new Map<string, { app: string; minutes: number; category: string }>();
    for (const row of filtered) {
      const isBrowser = BROWSER_PROCS.test(row.appName);
      const tabTitle = cleanTabTitle(row.windowTitle, row.appName);
      const key = isBrowser && tabTitle ? tabTitle : row.appName;
      const shortKey = key.length > 26 ? key.slice(0, 25).trimEnd() + '…' : key;
      const prev = map.get(shortKey);
      if (prev) prev.minutes += row.minutes;
      else map.set(shortKey, { app: shortKey, minutes: row.minutes, category: CAT_LABELS[row.category] });
    }
    return Array.from(map.values())
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 8);
  }, [filtered]);

  const gameLogs = useMemo(() => filtered.filter((l) => l.category === 'game'), [filtered]);

  const fmtHours = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m} мин`;
    return m > 0 ? `${h} ч ${m} мин` : `${h} ч`;
  };

  const todayStr = new Date().toISOString().slice(0, 10);
  const activeLaptopLabel =
    selectedLaptopId !== 'all'
      ? availableLaptops.find((l) => l.id === selectedLaptopId)?.code || ''
      : '';

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#111827]">
            {activeLaptopLabel ? `Активность: ${activeLaptopLabel}` : 'Аналитика активности'}
          </h2>
          <p className="text-sm text-[#64748B] mt-1">
            Точное время запуска программ, игр и открытых вкладок браузера по каждому ноутбуку.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 p-1 bg-[#E5E7EB]/60 rounded-xl">
            {(['all', 'pobeda', 'mongora'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setLocFilter(k);
                  if (k !== 'all' && selectedLaptopId !== 'all') {
                    const lap = laptops.find((l) => l.id === selectedLaptopId);
                    if (lap && lap.locationKey !== k) onSelectLaptopId('all');
                  }
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  locFilter === k
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                {k === 'all' ? 'Обе локации' : LOCATION_LABELS[k]}
              </button>
            ))}
          </div>

          {connectedFolderName && (
            <button
              type="button"
              onClick={onRefreshActivity}
              disabled={syncingActivity}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-xl hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingActivity ? 'animate-spin' : ''}`} />
              Обновить журнал
            </button>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 flex flex-col md:flex-row md:items-center gap-3">
        <label className="flex-1 min-w-[200px] text-xs text-[#64748B] flex flex-col gap-1">
          <span>Ноутбук</span>
          <select
            value={selectedLaptopId}
            onChange={(e) => onSelectLaptopId(e.target.value)}
            className="px-3 py-2 text-sm text-[#111827] bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:border-[#2563EB]"
          >
            <option value="all">Все ноутбуки</option>
            {availableLaptops.map((lap) => (
              <option key={lap.id} value={lap.id}>
                {lap.label}
              </option>
            ))}
          </select>
        </label>

        <label className="min-w-[160px] text-xs text-[#64748B] flex flex-col gap-1">
          <span>Дата</span>
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-2 text-sm text-[#111827] bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:border-[#2563EB]"
          >
            <option value="all">Все даты</option>
            {availableDates.map((d) => (
              <option key={d} value={d}>
                {d === todayStr ? `Сегодня (${formatDateRu(d)})` : formatDateRu(d)}
              </option>
            ))}
          </select>
        </label>

        <div className="text-xs text-[#64748B] flex flex-col gap-1">
          <span>Категория</span>
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F3F4F6] rounded-xl">
            {(
              [
                ['all', 'Все'],
                ['game', 'Игры'],
                ['browser', 'Сайты'],
                ['study', 'Учёба'],
                ['system', 'Система'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setCatFilter(k)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  catFilter === k
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center">
          <div className="w-12 h-12 rounded-xl bg-[#F3F4F6] text-[#64748B] flex items-center justify-center mx-auto mb-3">
            <Activity className="w-6 h-6" />
          </div>
          <h3 className="text-base font-semibold text-[#111827]">
            {logs.length === 0 ? 'Данных активности пока нет' : 'По выбранным фильтрам записей нет'}
          </h3>
          <p className="text-sm text-[#64748B] max-w-md mx-auto mt-1.5 mb-5">
            {logs.length === 0
              ? 'Обновите фоновый агент на ноутбуках в разделе «Агент и отчёты» — он будет записывать время запуска программ, игр и открытых сайтов.'
              : 'Попробуйте сбросить фильтр ноутбука, даты или категории.'}
          </p>
          {logs.length === 0 ? (
            <button
              type="button"
              onClick={onGoToAgent}
              className="px-4 py-2 bg-[#2563EB] text-white text-sm font-medium rounded-xl hover:bg-[#1D4ED8] transition-colors"
            >
              Перейти к настройке агента
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onSelectLaptopId('all');
                setDateFilter('all');
                setCatFilter('all');
                setLocFilter('all');
              }}
              className="px-4 py-2 bg-[#F3F4F6] text-[#111827] text-sm font-medium rounded-xl hover:bg-[#E5E7EB] transition-colors"
            >
              Сбросить фильтры
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Summary KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
              <div className="text-xs text-[#64748B]">Всего учтено</div>
              <div className="text-2xl font-semibold text-[#111827] font-mono tabular-nums mt-1">
                {fmtHours(totals.all)}
              </div>
            </div>
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
              <div className="text-xs text-[#64748B]">Учебные среды</div>
              <div className="text-2xl font-semibold text-[#16A34A] font-mono tabular-nums mt-1">
                {fmtHours(totals.study)}
              </div>
            </div>
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
              <div className="text-xs text-[#64748B]">Сайты и браузер</div>
              <div className="text-2xl font-semibold text-[#2563EB] font-mono tabular-nums mt-1">
                {fmtHours(totals.browser)}
              </div>
            </div>
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
              <div className="text-xs text-[#64748B]">Игры и развлечения</div>
              <div className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${totals.game > 0 ? 'text-[#D97706]' : 'text-[#111827]'}`}>
                {fmtHours(totals.game)}
              </div>
            </div>
          </div>

          {gameLogs.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl px-5 py-3.5 flex items-start gap-3 text-sm text-amber-900">
              <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <div>
                Зафиксированы игры или развлекательные сайты ({gameLogs.length}):{' '}
                <span className="font-medium">
                  {Array.from(
                    new Set(
                      gameLogs.slice(0, 6).map((g) => {
                        const label = cleanTabTitle(g.windowTitle, g.appName) || g.appName;
                        const hm = formatHm(g.startedAtIso);
                        return `${g.laptopCode}: ${label}${hm ? ` (${hm})` : ''}`;
                      }),
                    ),
                  ).join(', ')}
                </span>
                .
              </div>
            </div>
          )}

          {/* Main Grid: Timeline Table + Top Chart */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-7 bg-white border border-[#E5E7EB] rounded-2xl p-6 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="text-base font-semibold text-[#111827]">
                  Журнал активности по времени
                </h3>
                <span className="text-xs text-[#64748B] font-mono tabular-nums">
                  Записей: {filtered.length}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-[#64748B] border-b border-[#E5E7EB]">
                      <th className="pb-2.5 pr-3 font-medium whitespace-nowrap">Время</th>
                      <th className="pb-2.5 pr-3 font-medium whitespace-nowrap">Ноутбук</th>
                      <th className="pb-2.5 pr-3 font-medium">Программа или сайт</th>
                      <th className="pb-2.5 pr-3 font-medium whitespace-nowrap">Тип</th>
                      <th className="pb-2.5 font-medium text-right whitespace-nowrap">Длительность</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filtered.slice(0, 120).map((row) => {
                      const isBrowser = BROWSER_PROCS.test(row.appName);
                      const tabTitle = cleanTabTitle(row.windowTitle, row.appName);
                      const primaryTitle = isBrowser && tabTitle ? tabTitle : row.appName;
                      const secondaryLine = isBrowser
                        ? `${formatBrowserLabel(row.appName)}`
                        : tabTitle || '';

                      return (
                        <tr key={row.id} className="hover:bg-[#F8FAFC] transition-colors align-top">
                          <td className="py-3 pr-3 whitespace-nowrap">
                            <div className="font-mono text-xs font-medium text-[#111827] tabular-nums">
                              {formatTimeSpan(row)}
                            </div>
                            {dateFilter === 'all' && row.date && (
                              <div className="text-[11px] text-[#64748B] tabular-nums mt-0.5">
                                {formatDateRu(row.date)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenLaptopById(row.laptopId)}
                              className="font-mono text-xs font-semibold text-[#2563EB] hover:underline"
                            >
                              {row.laptopCode}
                            </button>
                          </td>
                          <td className="py-3 pr-3 min-w-[200px] max-w-[340px]">
                            <div className="flex items-start gap-1.5 text-[#111827] font-medium leading-snug break-words">
                              {isBrowser && (
                                <Globe className="w-3.5 h-3.5 text-[#2563EB] shrink-0 mt-0.5" />
                              )}
                              <span>{primaryTitle}</span>
                            </div>
                            {secondaryLine && (
                              <div className="text-xs text-[#64748B] truncate mt-0.5">
                                {secondaryLine}
                              </div>
                            )}
                          </td>
                          <td className={`py-3 pr-3 text-xs font-medium whitespace-nowrap ${CAT_TEXT_CLASS[row.category]}`}>
                            {CAT_LABELS[row.category]}
                          </td>
                          <td className="py-3 text-right font-mono text-xs tabular-nums text-[#111827] whitespace-nowrap">
                            {row.minutes} мин
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {filtered.length > 120 && (
                <div className="text-xs text-[#64748B] pt-3 border-t border-[#F1F5F9] mt-3">
                  Показаны последние 120 записей. Выберите конкретный ноутбук или дату, чтобы увидеть точнее.
                </div>
              )}
            </div>

            <div className="xl:col-span-5 bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#111827]">Топ программ и сайтов</h3>
                <span className="text-xs text-[#64748B] flex items-center gap-1 whitespace-nowrap">
                  <Clock className="w-3.5 h-3.5" />
                  В минутах
                </span>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} layout="vertical" margin={{ left: 6, right: 16, top: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 12, fill: '#64748B' }} />
                    <YAxis
                      type="category"
                      dataKey="app"
                      width={135}
                      tick={{ fontSize: 11, fill: '#111827' }}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [`${String(val)} мин`, 'Время']}
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #E5E7EB',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
                        fontSize: '13px',
                      }}
                    />
                    <Bar dataKey="minutes" fill="#2563EB" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="text-xs text-[#64748B] leading-relaxed pt-2 border-t border-[#F1F5F9]">
                Как это работает: агент раз в минуту записывает заголовки открытых окон и активных вкладок браузера (например, «Google Картинки» или «YouTube»), не читая историю браузера и не вызывая срабатываний антивируса. Закрытые за пару секунд вкладки и режим инкогнито сюда не попадают.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
