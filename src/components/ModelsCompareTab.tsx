import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Cpu,
  HardDrive,
  Layers,
  Scale,
  X,
} from 'lucide-react';
import {
  HEALTH_LABELS,
  LOCATION_LABELS,
  POWER_TIER_LABELS,
  USAGE_STATUS_LABELS,
  type LaptopRecord,
} from '../types';
import {
  DEFAULT_SOFTWARE_PROFILES,
  describeLaptopPlainly,
  evaluateLaptopForSoftware,
  getLaptopPowerScore,
  getPowerScoreTone,
  getSoftwareFitMeta,
  groupLaptopsByModel,
} from '../lib/powerAndSoftware';
import { LaptopImage } from './LaptopImage';

interface ModelsCompareTabProps {
  laptops: LaptopRecord[];
  onOpenLaptop: (id: string) => void;
  onFilterByModel: (modelQuery: string) => void;
}

const COMPARE_SOFTWARE_IDS = [
  'builtin_scratch',
  'builtin_figma',
  'builtin_roblox',
  'builtin_photoshop',
  'builtin_blender',
  'builtin_unity',
];

export function ModelsCompareTab({
  laptops,
  onOpenLaptop,
  onFilterByModel,
}: ModelsCompareTabProps) {
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [sortModelsBy, setSortModelsBy] = useState<'score_desc' | 'count_desc' | 'ram_desc'>('score_desc');
  const [modelSearch, setModelSearch] = useState('');

  const scoredLaptops = useMemo(
    () =>
      laptops
        .map((lap) => ({ lap, power: getLaptopPowerScore(lap) }))
        .sort((a, b) => b.power.total - a.power.total || a.lap.code.localeCompare(b.lap.code, 'ru', { numeric: true })),
    [laptops],
  );

  const modelGroups = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    const base = groupLaptopsByModel(laptops).filter((g) => {
      if (!q) return true;
      return `${g.modelName} ${g.representativeCpu} ${g.representativeGpu}`.toLowerCase().includes(q);
    });
    if (sortModelsBy === 'count_desc') return [...base].sort((a, b) => b.count - a.count || b.avgScore - a.avgScore);
    if (sortModelsBy === 'ram_desc') return [...base].sort((a, b) => b.avgRamGb - a.avgRamGb || b.avgScore - a.avgScore);
    return base;
  }, [laptops, modelSearch, sortModelsBy]);

  const compareSoftware = useMemo(
    () => DEFAULT_SOFTWARE_PROFILES.filter((p) => COMPARE_SOFTWARE_IDS.includes(p.id)),
    [],
  );

  const summary = useMemo(() => {
    if (scoredLaptops.length === 0) return null;
    const avgScore = Math.round(scoredLaptops.reduce((s, x) => s + x.power.total, 0) / scoredLaptops.length);
    return {
      modelsCount: modelGroups.length,
      avgScore,
      strongest: scoredLaptops[0],
      weakest: scoredLaptops[scoredLaptops.length - 1],
    };
  }, [scoredLaptops, modelGroups.length]);

  const comparedItems = useMemo(
    () =>
      compareIds
        .map((id) => scoredLaptops.find((x) => x.lap.id === id))
        .filter((x): x is { lap: LaptopRecord; power: ReturnType<typeof getLaptopPowerScore> } => Boolean(x))
        .map((x) => ({ ...x, plain: describeLaptopPlainly(x.lap) })),
    [compareIds, scoredLaptops],
  );

  const plainWinnerSummary = useMemo(() => {
    if (comparedItems.length < 2) return '';
    const sorted = [...comparedItems].sort((a, b) => b.power.total - a.power.total);
    const best = sorted[0];
    const weakest = sorted[sorted.length - 1];
    const diff = best.power.total - weakest.power.total;
    if (diff <= 5) {
      return `По мощности выбранные ноутбуки почти одинаковы (${weakest.power.total}–${best.power.total} из 100) — можно выбирать любой, где лучше батарея и больше свободного места.`;
    }
    const reasons: string[] = [];
    if (best.power.gpuScore - weakest.power.gpuScore >= 5) reasons.push('сильнее видеокарта');
    if (best.power.cpuScore - weakest.power.cpuScore >= 5) reasons.push('быстрее процессор');
    if ((best.lap.ramGb || 0) > (weakest.lap.ramGb || 0)) reasons.push(`больше памяти (${best.lap.ramGb} ГБ против ${weakest.lap.ramGb} ГБ)`);
    const reasonText = reasons.length > 0 ? `: ${reasons.join(', ')}` : '';
    return `Самый сильный для тяжёлых уроков — ${best.lap.code} (${best.power.total}/100). Он заметно мощнее ${weakest.lap.code} (${weakest.power.total}/100)${reasonText}.`;
  }, [comparedItems]);

  const maxComparedScore = comparedItems.length ? Math.max(...comparedItems.map((x) => x.power.total)) : 0;
  const maxComparedRam = comparedItems.length ? Math.max(...comparedItems.map((x) => x.lap.ramGb || 0)) : 0;
  const maxComparedSsd = comparedItems.length ? Math.max(...comparedItems.map((x) => x.lap.ssdFreeGb || 0)) : 0;
  const minComparedWear = comparedItems.length ? Math.min(...comparedItems.map((x) => x.lap.batteryWearPct)) : 0;

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  if (laptops.length === 0) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center text-sm text-[#64748B]">
        Добавьте хотя бы один ноутбук, чтобы увидеть группировку по моделям, рейтинг мощности и сравнение.
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Top KPI summary */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4">
            <div className="text-xs text-[#64748B] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#2563EB]" />
              Уникальных моделей
            </div>
            <div className="text-2xl font-mono font-semibold text-[#111827] tabular-nums mt-1.5">
              {summary.modelsCount}
            </div>
            <div className="text-[11px] text-[#64748B] mt-0.5">Всего ноутбуков: {laptops.length}</div>
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4">
            <div className="text-xs text-[#64748B] flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[#2563EB]" />
              Средний индекс мощности
            </div>
            <div className="text-2xl font-mono font-semibold text-[#111827] tabular-nums mt-1.5">
              {summary.avgScore}
              <span className="text-sm font-normal text-[#64748B]"> / 100</span>
            </div>
            <div className="mt-2 h-1.5 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${getPowerScoreTone(summary.avgScore).bar}`}
                style={{ width: `${summary.avgScore}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenLaptop(summary.strongest.lap.id)}
            className="text-left bg-white border border-[#E5E7EB] hover:border-[#2563EB]/60 rounded-2xl p-4 transition-colors"
          >
            <div className="text-xs text-[#64748B]">Самый мощный</div>
            <div className="flex items-baseline justify-between gap-2 mt-1.5">
              <span className="text-lg font-mono font-bold text-[#111827]">{summary.strongest.lap.code}</span>
              <span className="text-sm font-mono font-semibold text-[#15803D] tabular-nums">
                {summary.strongest.power.total}/100
              </span>
            </div>
            <div className="text-[11px] text-[#64748B] truncate mt-0.5">
              {summary.strongest.lap.model || '—'} · {LOCATION_LABELS[summary.strongest.lap.locationKey]}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenLaptop(summary.weakest.lap.id)}
            className="text-left bg-white border border-[#E5E7EB] hover:border-[#2563EB]/60 rounded-2xl p-4 transition-colors"
          >
            <div className="text-xs text-[#64748B]">Самый базовый</div>
            <div className="flex items-baseline justify-between gap-2 mt-1.5">
              <span className="text-lg font-mono font-bold text-[#111827]">{summary.weakest.lap.code}</span>
              <span className={`text-sm font-mono font-semibold tabular-nums ${getPowerScoreTone(summary.weakest.power.total).text}`}>
                {summary.weakest.power.total}/100
              </span>
            </div>
            <div className="text-[11px] text-[#64748B] truncate mt-0.5">
              {summary.weakest.lap.model || '—'} · {LOCATION_LABELS[summary.weakest.lap.locationKey]}
            </div>
          </button>
        </div>
      )}

      {/* Side-by-side comparison picker & matrix */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#111827] flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#2563EB]" />
              Сравнение ноутбуков бок о бок (2–4 шт.)
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Индекс считается из процессора (до 40), видеокарты (до 35) и ОЗУ (до 25). Современная встроенная графика вроде Iris Xe и Radeon 680M оценивается выше старых GT/MX.
            </p>
          </div>
          {compareIds.length > 0 && (
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#475569] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-xl transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              Очистить выбор ({compareIds.length}/4)
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {scoredLaptops.map(({ lap, power }) => {
            const active = compareIds.includes(lap.id);
            const tone = getPowerScoreTone(power.total);
            return (
              <button
                key={lap.id}
                type="button"
                onClick={() => toggleCompare(lap.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-xl border transition-colors ${
                  active
                    ? 'bg-[#2563EB] border-[#2563EB] text-white'
                    : 'bg-[#F8FAFC] border-[#E5E7EB] text-[#111827] hover:border-[#2563EB]/60'
                }`}
              >
                {active && <Check className="w-3 h-3 shrink-0" />}
                <span className="font-mono font-semibold">{lap.code}</span>
                <span className={`font-mono tabular-nums text-[11px] ${active ? 'text-blue-100' : tone.text}`}>
                  {power.total}
                </span>
              </button>
            );
          })}
        </div>

        {comparedItems.length >= 2 ? (
          <div className="space-y-3">
            {plainWinnerSummary && (
              <div className="bg-blue-50/80 border border-blue-200 rounded-xl px-4 py-3 text-xs text-[#1E3A8A] leading-relaxed">
                <span className="font-semibold">Короткий вывод простыми словами: </span>
                {plainWinnerSummary}
              </div>
            )}
            <div className="overflow-x-auto border border-[#E5E7EB] rounded-xl">
              <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#FAFAFB] border-b border-[#E5E7EB]">
                  <th className="py-3 px-3 text-left font-medium text-[#64748B] w-40">Параметр</th>
                  {comparedItems.map(({ lap }) => (
                    <th key={lap.id} className="py-3 px-3 text-left min-w-[180px] align-top">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenLaptop(lap.id)}
                          className="font-mono text-sm font-bold text-[#111827] hover:text-[#2563EB]"
                        >
                          {lap.code}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCompare(lap.id)}
                          className="text-[#94A3B8] hover:text-[#111827]"
                          aria-label={`Убрать ${lap.code}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="font-normal text-[#64748B] truncate mt-0.5 max-w-[190px]">
                        {lap.model || 'Модель не указана'}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                <tr className="bg-[#F8FAFC]/70">
                  <td className="py-3 px-3 font-semibold text-[#111827] align-top">Для чего годится</td>
                  {comparedItems.map(({ lap, plain }) => (
                    <td key={lap.id} className="py-3 px-3 align-top">
                      <div className="font-semibold text-[#111827]">{plain.levelTitle}</div>
                      <p className="text-[11px] text-[#475569] mt-1 leading-relaxed">{plain.bestFor}</p>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-medium text-[#475569] align-top">Пойдёт отлично</td>
                  {comparedItems.map(({ lap, plain }) => (
                    <td key={lap.id} className="py-2.5 px-3 align-top">
                      <div className="flex flex-wrap gap-1">
                        {plain.runsWell.length > 0 ? (
                          plain.runsWell.map((name) => (
                            <span
                              key={name}
                              className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-emerald-50 border border-emerald-200 text-[#15803D]"
                            >
                              {name}
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-[#64748B]">Базовые задачи</span>
                        )}
                      </div>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-medium text-[#475569] align-top">Будет тяжело / тормозить</td>
                  {comparedItems.map(({ lap, plain }) => (
                    <td key={lap.id} className="py-2.5 px-3 align-top">
                      <div className="flex flex-wrap gap-1">
                        {plain.runsHard.length > 0 ? (
                          plain.runsHard.map((name) => (
                            <span
                              key={name}
                              className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-red-50 border border-red-200 text-[#DC2626]"
                            >
                              {name}
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-[#15803D]">Тянет всё без проблем</span>
                        )}
                      </div>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-medium text-[#475569]">Индекс мощности</td>
                  {comparedItems.map(({ lap, power }) => {
                    const isBest = power.total === maxComparedScore && comparedItems.length > 1;
                    const tone = getPowerScoreTone(power.total);
                    return (
                      <td key={lap.id} className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <span className={`font-mono text-base font-bold tabular-nums ${isBest ? 'text-[#15803D]' : tone.text}`}>
                            {power.total}/100
                          </span>
                          <span className="text-[11px] text-[#64748B]">{POWER_TIER_LABELS[power.tier]}</span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${power.total}%` }} />
                        </div>
                        <div className="mt-1 text-[10px] text-[#64748B] font-mono tabular-nums">
                          CPU {power.cpuScore}/40 · GPU {power.gpuScore}/35 · ОЗУ {power.ramScore}/25
                        </div>
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-medium text-[#475569]">Филиал / статус</td>
                  {comparedItems.map(({ lap }) => (
                    <td key={lap.id} className="py-2.5 px-3 text-[#111827]">
                      {LOCATION_LABELS[lap.locationKey]} · {USAGE_STATUS_LABELS[lap.usageStatus]}
                      <div
                        className={`text-[11px] font-medium mt-0.5 ${
                          lap.healthStatus === 'green'
                            ? 'text-[#16A34A]'
                            : lap.healthStatus === 'yellow'
                              ? 'text-[#D97706]'
                              : 'text-[#DC2626]'
                        }`}
                      >
                        {HEALTH_LABELS[lap.healthStatus]}
                      </div>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-medium text-[#475569] align-top">Процессор</td>
                  {comparedItems.map(({ lap, plain }) => (
                    <td key={lap.id} className="py-2.5 px-3 align-top">
                      <div className="text-[#111827] font-medium">{plain.cpuPlain}</div>
                      <div className="text-[10px] text-[#64748B] mt-0.5">{lap.cpu || '—'}</div>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-medium text-[#475569] align-top">Видеокарта</td>
                  {comparedItems.map(({ lap, plain }) => (
                    <td key={lap.id} className="py-2.5 px-3 align-top">
                      <div className="text-[#111827] font-medium">{plain.gpuPlain}</div>
                      <div className="text-[10px] text-[#64748B] mt-0.5">{lap.gpu || '—'}</div>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-medium text-[#475569] align-top">Оперативная память</td>
                  {comparedItems.map(({ lap, plain }) => {
                    const isBest = lap.ramGb === maxComparedRam && maxComparedRam > 0;
                    return (
                      <td key={lap.id} className="py-2.5 px-3 align-top">
                        <div className={`font-mono tabular-nums font-semibold ${isBest ? 'text-[#15803D]' : 'text-[#111827]'}`}>
                          {lap.ramGb ? `${lap.ramGb} ГБ` : '—'}
                        </div>
                        <div className="text-[10px] text-[#64748B] mt-0.5 leading-snug">{plain.ramPlain}</div>
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-medium text-[#475569] align-top">Свободное место (SSD)</td>
                  {comparedItems.map(({ lap, plain }) => {
                    const isBest = lap.ssdFreeGb === maxComparedSsd && maxComparedSsd > 0;
                    return (
                      <td key={lap.id} className="py-2.5 px-3 align-top">
                        <div className="font-mono tabular-nums">
                          <span className={isBest ? 'text-[#15803D] font-semibold' : lap.ssdFreeGb < 20 && lap.ssdFreeGb > 0 ? 'text-[#DC2626] font-semibold' : 'text-[#111827]'}>
                            {lap.ssdFreeGb ? `${lap.ssdFreeGb} ГБ` : '—'}
                          </span>
                          {lap.diskTotalGb ? <span className="text-[#64748B]"> из {lap.diskTotalGb}</span> : null}
                        </div>
                        <div className="text-[10px] text-[#64748B] mt-0.5 leading-snug">{plain.ssdPlain}</div>
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-medium text-[#475569] align-top">Батарея</td>
                  {comparedItems.map(({ lap, plain }) => {
                    const isBest = lap.batteryWearPct === minComparedWear;
                    return (
                      <td key={lap.id} className="py-2.5 px-3 align-top">
                        <div className={`font-mono tabular-nums ${isBest ? 'text-[#15803D] font-semibold' : lap.batteryWearPct >= 40 ? 'text-[#DC2626]' : 'text-[#111827]'}`}>
                          износ {lap.batteryWearPct}%
                        </div>
                        <div className="text-[10px] text-[#64748B] mt-0.5 leading-snug">{plain.batteryPlain}</div>
                      </td>
                    );
                  })}
                </tr>
                {compareSoftware.map((sw) => (
                  <tr key={sw.id}>
                    <td className="py-2 px-3 font-medium text-[#475569]">{sw.name}</td>
                    {comparedItems.map(({ lap }) => {
                      const ev = evaluateLaptopForSoftware(lap, sw);
                      const meta = getSoftwareFitMeta(ev.effectiveFit);
                      return (
                        <td key={lap.id} className="py-2 px-3">
                          <span className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-medium ${meta.bgClass} ${meta.textClass}`}>
                            {meta.label}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        ) : (
          <div className="bg-[#F8FAFC] border border-dashed border-[#CBD5E1] rounded-xl py-6 px-4 text-center text-xs text-[#64748B]">
            Отметьте выше от 2 до 4 ноутбуков, чтобы сравнить их мощность, железо, батарею и совместимость с программами.
          </div>
        )}
      </div>

      {/* Grouping by normalized model name */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#111827]">Группировка по моделям</h3>
            <p className="text-xs text-[#64748B]">Одинаковые модели объединяются автоматически со средней статистикой по парку.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={modelSearch}
              onChange={(e) => setModelSearch(e.target.value)}
              placeholder="Фильтр по модели, CPU, GPU..."
              className="px-3 py-1.5 text-xs bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:border-[#2563EB]"
            />
            <select
              aria-label="Сортировка моделей"
              value={sortModelsBy}
              onChange={(e) => setSortModelsBy(e.target.value as 'score_desc' | 'count_desc' | 'ram_desc')}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] rounded-xl text-[#111827]"
            >
              <option value="score_desc">Сначала мощнее</option>
              <option value="count_desc">Сначала больше шт.</option>
              <option value="ram_desc">Сначала больше ОЗУ</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {modelGroups.map((group) => {
            const tone = getPowerScoreTone(group.avgScore);
            const repPlain = group.laptops[0] ? describeLaptopPlainly(group.laptops[0]) : null;
            return (
              <div
                key={group.key}
                className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-20 h-16 rounded-xl bg-[#F8FAFC] border border-[#F1F5F9] overflow-hidden shrink-0">
                    <LaptopImage
                      chassisType={group.representativeChassis}
                      code={group.laptops[0]?.code || 'NB'}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold text-[#111827] leading-snug">{group.modelName}</h4>
                        {repPlain && (
                          <div className="text-[11px] font-medium text-[#2563EB] mt-0.5">{repPlain.levelTitle}</div>
                        )}
                      </div>
                      <span className={`font-mono text-xs font-bold px-2 py-0.5 rounded-lg border shrink-0 tabular-nums ${tone.bg} ${tone.text}`}>
                        {group.avgScore}/100
                      </span>
                    </div>
                    <div className="text-xs text-[#64748B] mt-1">
                      <strong className="text-[#111827]">{group.count} шт.</strong>
                      <span className="mx-1.5">·</span>
                      Победа {group.pobedaCount} / Монгора {group.mongoraCount}
                      <span className="mx-1.5">·</span>
                      <span className="text-[#16A34A] inline-flex items-center gap-0.5">
                        <CheckCircle2 className="w-3 h-3" /> {group.readyCount} готовы
                      </span>
                      {group.repairCount > 0 && (
                        <>
                          <span className="mx-1.5">·</span>
                          <span className="text-[#DC2626]">{group.repairCount} ремонт</span>
                        </>
                      )}
                    </div>
                    <div className="mt-2 h-1.5 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${group.avgScore}%` }} />
                    </div>
                  </div>
                </div>

                {repPlain && (
                  <p className="text-[11px] text-[#475569] bg-[#F8FAFC] border border-[#F1F5F9] rounded-xl px-3 py-2 leading-relaxed">
                    {repPlain.bestFor}
                  </p>
                )}

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#F1F5F9] text-xs">
                  <div>
                    <div className="text-[#64748B] text-[11px]">ОЗУ (сред.)</div>
                    <div className="font-mono font-semibold text-[#111827] tabular-nums mt-0.5">
                      {group.avgRamGb ? `${group.avgRamGb} ГБ` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#64748B] text-[11px] flex items-center gap-1">
                      <HardDrive className="w-3 h-3" /> SSD своб.
                    </div>
                    <div className="font-mono font-semibold text-[#111827] tabular-nums mt-0.5">
                      {group.avgSsdFreeGb ? `${group.avgSsdFreeGb} ГБ` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#64748B] text-[11px]">Разброс</div>
                    <div className="font-mono font-semibold text-[#111827] tabular-nums mt-0.5">
                      {group.minScore === group.maxScore ? group.avgScore : `${group.minScore}–${group.maxScore}`}
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-[#475569] space-y-0.5">
                  <div className="truncate"><span className="text-[#64748B]">CPU:</span> {group.representativeCpu}</div>
                  <div className="truncate"><span className="text-[#64748B]">GPU:</span> {group.representativeGpu}</div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9]">
                  <div className="flex flex-wrap gap-1.5">
                    {group.laptops.map((lap) => (
                      <button
                        key={lap.id}
                        type="button"
                        onClick={() => onOpenLaptop(lap.id)}
                        className="px-2 py-0.5 text-[11px] font-mono font-medium bg-[#F8FAFC] hover:bg-blue-50 hover:text-[#2563EB] border border-[#E5E7EB] rounded-md transition-colors"
                      >
                        {lap.code}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const ids = group.laptops.slice(0, 4).map((l) => l.id);
                      if (ids.length >= 2) setCompareIds(ids);
                      else onFilterByModel(group.modelName === 'Модель не указана' ? '' : group.modelName);
                    }}
                    className="text-[11px] font-medium text-[#2563EB] hover:underline whitespace-nowrap"
                  >
                    {group.laptops.length >= 2 ? 'Сравнить эту модель' : 'Показать в каталоге'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
