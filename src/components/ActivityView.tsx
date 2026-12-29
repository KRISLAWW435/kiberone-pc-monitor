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
import { Activity, AlertTriangle, Clock } from 'lucide-react';
import { LOCATION_LABELS, type ActivityLogRecord, type LocationKey } from '../types';

interface ActivityViewProps {
  logs: ActivityLogRecord[];
  onOpenLaptopById: (id: string) => void;
  onGoToAgent: () => void;
}

const CAT_LABELS: Record<ActivityLogRecord['category'], string> = {
  study: 'Учёба',
  browser: 'Браузер',
  game: 'Игры',
  system: 'Система',
};

export function ActivityView({ logs, onOpenLaptopById, onGoToAgent }: ActivityViewProps) {
  const [locFilter, setLocFilter] = useState<'all' | LocationKey>('all');

  const filtered = useMemo(() => {
    if (locFilter === 'all') return logs;
    return logs.filter((l) => l.locationKey === locFilter);
  }, [logs, locFilter]);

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
      const prev = map.get(row.appName);
      if (prev) prev.minutes += row.minutes;
      else map.set(row.appName, { app: row.appName, minutes: row.minutes, category: CAT_LABELS[row.category] });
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

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#111827]">Аналитика активности</h2>
          <p className="text-sm text-[#64748B] mt-1">
            Сводка времени в программах, собранная фоновым PowerShell-агентом (без скриншотов и записи клавиш).
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#E5E7EB]/60 rounded-xl self-start">
          {(['all', 'pobeda', 'mongora'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setLocFilter(k)}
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
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center">
          <div className="w-12 h-12 rounded-xl bg-[#F3F4F6] text-[#64748B] flex items-center justify-center mx-auto mb-3">
            <Activity className="w-6 h-6" />
          </div>
          <h3 className="text-base font-semibold text-[#111827]">Данных активности пока нет</h3>
          <p className="text-sm text-[#64748B] max-w-md mx-auto mt-1.5 mb-5">
            Установите фоновый агент на ноутбуки в разделе «Агент и отчёты» — или загрузите демо-парк, чтобы посмотреть пример графиков.
          </p>
          <button
            type="button"
            onClick={onGoToAgent}
            className="px-4 py-2 bg-[#2563EB] text-white text-sm font-medium rounded-xl hover:bg-[#1D4ED8] transition-colors"
          >
            Перейти к настройке агента
          </button>
        </div>
      ) : (
        <>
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
              <div className="text-xs text-[#64748B]">Браузер / Figma</div>
              <div className="text-2xl font-semibold text-[#2563EB] font-mono tabular-nums mt-1">
                {fmtHours(totals.browser)}
              </div>
            </div>
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
              <div className="text-xs text-[#64748B]">Посторонние игры</div>
              <div className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${totals.game > 0 ? 'text-[#D97706]' : 'text-[#111827]'}`}>
                {fmtHours(totals.game)}
              </div>
            </div>
          </div>

          {gameLogs.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl px-5 py-3.5 flex items-start gap-3 text-sm text-amber-900">
              <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <div>
                Зафиксирован запуск игр на {new Set(gameLogs.map((g) => g.laptopCode)).size} ноутбук(ах):{' '}
                <span className="font-medium">
                  {Array.from(new Set(gameLogs.map((g) => `${g.laptopCode} (${g.appName})`))).join(', ')}
                </span>
                . Вы можете проверить их в карточках и ускорить автозагрузку удалённо.
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
            <div className="xl:col-span-3 bg-white border border-[#E5E7EB] rounded-2xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-semibold text-[#111827]">Топ программ по времени (мин)</h3>
                <span className="text-xs text-[#64748B] flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  Суммарно
                </span>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} layout="vertical" margin={{ left: 10, right: 20, top: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 12, fill: '#64748B' }} />
                    <YAxis
                      type="category"
                      dataKey="app"
                      width={130}
                      tick={{ fontSize: 12, fill: '#111827' }}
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
            </div>

            <div className="xl:col-span-2 bg-white border border-[#E5E7EB] rounded-2xl p-6 overflow-hidden">
              <h3 className="text-base font-semibold text-[#111827] mb-4">Журнал по ноутбукам</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-[#64748B] border-b border-[#E5E7EB]">
                      <th className="pb-2.5 font-medium">Код</th>
                      <th className="pb-2.5 font-medium">Программа</th>
                      <th className="pb-2.5 font-medium">Категория</th>
                      <th className="pb-2.5 font-medium text-right">Время</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filtered.slice(0, 12).map((row) => (
                      <tr key={row.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="py-2.5 pr-2">
                          <button
                            type="button"
                            onClick={() => onOpenLaptopById(row.laptopId)}
                            className="font-mono font-medium text-[#2563EB] hover:underline"
                          >
                            {row.laptopCode}
                          </button>
                        </td>
                        <td className="py-2.5 pr-2 text-[#111827] truncate max-w-[140px]">{row.appName}</td>
                        <td className="py-2.5 pr-2 text-xs text-[#64748B]">{CAT_LABELS[row.category]}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-[#111827]">
                          {row.minutes} м
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
